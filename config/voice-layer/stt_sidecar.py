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

    async def run_stt(self, audio: bytes):
        text = await self._client.transcribe(audio)
        if text:
            yield TranscriptionFrame(text, self._user_id, time_now_iso8601(), Language.EN)
