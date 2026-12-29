"""OURS (modified pipecat). Pipecat has no Parakeet or Nemotron service; this wrapper sends each finished speech
segment to our stt_router.mjs and returns the words. Same idea as the item 167 wrapper."""
import asyncio
import json

from pipecat.frames.frames import TranscriptionFrame
from pipecat.services.settings import STTSettings
from pipecat.services.stt_service import SegmentedSTTService
from pipecat.transcriptions.language import Language
from pipecat.utils.time import time_now_iso8601
from websockets.asyncio.client import connect

import own_words
from parakeet_client import COMMIT, ParakeetClient, _append  # copy of the item 167 client


class RouterClient(ParakeetClient):
    def __init__(self, url, model):
        super().__init__(url)
        self.model = model

    async def _open(self):
        self._ws = await connect(self.url, max_size=None, open_timeout=10)
        await self._ws.recv()  # session.created
        await self._ws.send(json.dumps({"type": "session.update", "session": {"model": self.model}}))
        while json.loads(await asyncio.wait_for(self._ws.recv(), 120))["type"] != "session.updated":
            pass

    async def close(self):
        if self._ws is not None:
            await self._ws.close()


class SidecarSTTService(SegmentedSTTService):
    def __init__(self, *, url, model, **kwargs):
        super().__init__(ttfs_p99_latency=0.5, settings=STTSettings(model=model, language=Language.EN), **kwargs)
        self._client = RouterClient(url, model)
        # Button mode (item 350): words count only while the owner's press is open, and "cancel" drops what is in hand.
        self.gate = None
        self._transcribing = False
        self._skip = False
        self.emitted = 0  # words handed on; the turn strategy counts the ones that arrived
        # Only the owner's words (item 355): the cleaning of a manual turn, when the call has it, and whether that turn is still open.
        self.own = None
        self._own_live = False
        self._telling = None
        self._deaf = False  # between Done and the end of the turn: what is said now is no part of it
        self.on_nothing = None  # told when the last sound held no words

    @property
    def wants_wav_segments(self) -> bool:
        return False

    @property
    def segment_sample_rate(self) -> int:
        return 16000

    def can_generate_metrics(self) -> bool:
        return True

    async def start(self, frame):
        await super().start(frame)
        await self._client._open()  # loads the chosen model now, not at the first sentence

    async def stop(self, frame):
        await self._client.close()
        await super().stop(frame)

    async def cancel(self, frame):
        await self._client.close()
        await super().cancel(frame)

    def busy(self) -> bool:
        """Whether words are still being recognised or waiting to be."""
        return self._transcribing or not self._segment_queue.empty()

    def drop(self):
        """What was said is not wanted: the pieces waiting, the one being recognised, and the one still being said."""
        while not self._segment_queue.empty():
            self._segment_queue.get_nowait()
        self._speech_buffer.stop()
        self._skip = self._transcribing
        self._own_live = self._deaf = False
        if self.own is not None:
            self.own.close()

    def own_off(self):
        """Only the owner's words was switched off: from here everything is read as it was heard."""
        if self.own is not None:
            self.own.close()
        self.own, self._own_live = None, False

    async def end(self):
        """The turn is over: the piece being said ends here, without waiting for a pause that may never come."""
        buffer = self._speech_buffer
        if buffer.speaking and len(buffer._buffer) >= int(0.1 * self.sample_rate) * 2:
            await self._handle_user_stopped_speaking(None)
        self._deaf = True

    def hear(self):
        """The turn has ended: what is said from now on counts again, and the page hears how the turn went. That does not wait for more
        sound: a page that closes its microphone at Done sends none."""
        self._deaf = False
        if self._own_live:
            self._own_live = False
            self.own.close()  # nothing more is cleaned
            self._telling = asyncio.ensure_future(self._tell(self.own))

    async def _tell(self, own):
        while self.busy():  # a turn may end before its last words are read
            await asyncio.sleep(0.03)
        if own.turn is None:  # else the next turn is open already, and counts anew
            await own.report()

    async def _handle_user_stopped_speaking(self, frame):
        if self._deaf:
            self._speech_buffer.stop()
            return
        await super()._handle_user_stopped_speaking(frame)

    def turn_opened(self, speaking: bool = False):
        """The owner pressed Listen: from here the sound is also cleaned, starting with what was kept from just before. When voice
        detection hears people nearby without a pause (`speaking`) no new start will come, so the piece starts here."""
        self._deaf = False
        if speaking and not self._speech_buffer.speaking:
            self._speech_buffer.start()
            self._segment_count += 1
        if self.own is None or self.sample_rate != own_words.SR:
            return
        self.own.open(bytes(self._speech_buffer._buffer))
        self._own_live = True

    async def process_audio_frame(self, frame, direction):
        await super().process_audio_frame(frame, direction)
        if self._own_live and not self._muted:
            self.own.feed(frame.audio)

    async def _words(self, audio: bytes) -> str:
        """The words of one piece of speech: of the owner only, when it belongs to a turn that is being cleaned."""
        own = self.own  # it may be switched off while this piece is read
        part = own.find(audio, len(self._trailing_silence())) if own is not None else None
        if part is None:
            return await self._client.transcribe(audio)
        sound, kind, _ = await own.take(*part)
        if sound is None:
            own.left_out += 1  # someone else spoke, not the owner: the page says so at the end of the turn
            return ""
        own.heard += 1
        if kind != "clean":
            return await self._client.transcribe(audio)
        # Now and then the recogniser writes nothing for speech that is plainly there. Then it is read again, slightly changed, and the
        # untouched sound last: the owner's words are not lost to that.
        best, counts = "", []
        for attempt in own_words.readings(sound, *part):
            text = await self._client.transcribe(own_words.as_pcm(attempt) + self._trailing_silence())
            counts.append(len(text.split()))
            if own_words.understood(text, sound):
                best = text
                break
            best = max(best, text, key=lambda t: len(t.split()))
        if len(counts) > 1:
            own.log("own_words_reread", tries=len(counts), first=counts[0], used=len(best.split()))
        if not best and own_words.active_seconds(sound) >= 1:
            own.unread += 1  # the owner spoke and no words came: the page says so
        return best

    async def run_stt(self, audio: bytes):
        if self.gate is not None and not self.gate():
            return
        self._transcribing = True
        try:
            text = await self._words(audio)
        finally:
            self._transcribing = False
        skipped, self._skip = self._skip, False
        if skipped or (self.gate is not None and not self.gate()):
            return
        if text:
            self.emitted += 1
            yield TranscriptionFrame(text, self._user_id, time_now_iso8601(), Language.EN)
        elif self.on_nothing is not None and self._transcribing_segment == self._segment_count:
            await self.on_nothing()  # a cough, a door: nobody waits for words that do not come (item 357)
