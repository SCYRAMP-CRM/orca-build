"""One timing line per stage of a call, so a stall shows where it is. Times, counts and levels only, never words."""

import asyncio
import ipaddress
import time

import numpy as np

from pipecat.frames.frames import (
    InputAudioRawFrame,
    InterruptionFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    UserStartedSpeakingFrame,
    UserStoppedSpeakingFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.processors.frame_processor import FrameProcessor

EVERY = 5.0  # seconds between sound summaries
TAILNET = (ipaddress.ip_network("100.64.0.0/10"), ipaddress.ip_network("fd7a:115c:a1e0::/48"))


def over_tailnet(pc) -> bool:
    """Whether the call's sound arrives over the private network from another computer (never the address itself)."""
    try:
        host = pc.sctp.transport.transport._connection._nominated[1].remote_candidate.host
        return any(ipaddress.ip_address(host) in net for net in TAILNET)
    except (AttributeError, KeyError, ValueError):
        return False


async def watch(clock, pc):
    """Runs beside a call: notes when this program itself stalled, and how many sound packets have arrived."""
    last, due = time.monotonic(), 0.0
    while True:
        await asyncio.sleep(0.25)
        now = time.monotonic()
        late, last = now - last - 0.25, now
        if late > 0.5:
            clock.log("server_stalled", ms=round(late * 1000))
        if now < due:
            continue
        due = now + 3
        try:
            for stat in (await pc.getStats()).values():
                if stat.type == "inbound-rtp" and stat.kind == "audio":
                    clock.log("received", packets=stat.packetsReceived, lost=stat.packetsLost,
                              jitterMs=round(stat.jitter * 1000), tailnet=over_tailnet(pc))
        except Exception as error:
            clock.log("watch_failed", kind=type(error).__name__)


class Clock:
    """Shared by the taps of one call."""

    def __init__(self, log):
        self.log = log
        self.vad_stop: float | None = None
        self.said: float | None = None  # when words were last handed to the voice

    def since(self, mark: float | None) -> int:
        return -1 if mark is None else round((time.monotonic() - mark) * 1000)


class Tap(FrameProcessor):
    """Looks at what passes one point of the pipeline and lets everything through unchanged."""

    def __init__(self, where: str, clock: Clock, **kwargs):
        super().__init__(**kwargs)
        self.where, self.clock = where, clock
        self.frames, self.seconds, self.peak, self.since, self.waiting_audio = 0, 0.0, 0.0, 0.0, False

    def sound(self, frame, event: str):
        now = time.monotonic()
        if not self.since:
            self.since = now
            self.clock.log(f"{event}_first")
        self.frames += 1
        self.seconds += len(frame.audio) / 2 / max(1, frame.sample_rate * frame.num_channels)
        if len(frame.audio) >= 2:
            self.peak = max(self.peak, float(np.abs(np.frombuffer(frame.audio, np.int16)).max()) / 32768)
        if now - self.since >= EVERY:
            self.flush(event)
            self.since = now

    def flush(self, event: str):
        if self.frames:
            self.clock.log(event, frames=self.frames, seconds=round(self.seconds, 2), peak=round(self.peak, 3))
        self.frames, self.seconds, self.peak = 0, 0.0, 0.0

    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        clock, where = self.clock, self.where
        if where == "mic":
            if isinstance(frame, InputAudioRawFrame):
                self.sound(frame, "mic")  # sound reaching the server, after the noise filter
        elif where == "stt":
            if isinstance(frame, TranscriptionFrame):
                clock.log("stt", words=len(frame.text.split()), afterVadStopMs=clock.since(clock.vad_stop))
        elif where == "turns":
            if isinstance(frame, VADUserStartedSpeakingFrame):
                clock.log("vad_start")
            elif isinstance(frame, VADUserStoppedSpeakingFrame):
                clock.vad_stop = time.monotonic()
                clock.log("vad_stop")
            elif isinstance(frame, UserStartedSpeakingFrame):
                clock.log("turn_start")
            elif isinstance(frame, UserStoppedSpeakingFrame):
                clock.log("turn_end", afterVadStopMs=clock.since(clock.vad_stop))
            elif isinstance(frame, InterruptionFrame):
                clock.log("interruption")
        elif where == "tts":
            if isinstance(frame, TTSStartedFrame):
                self.waiting_audio = True
                clock.log("tts_start", afterSayMs=clock.since(clock.said))
            elif isinstance(frame, TTSAudioRawFrame) and self.waiting_audio:
                self.waiting_audio = False
                clock.log("tts_first_audio", afterSayMs=clock.since(clock.said))
            elif isinstance(frame, TTSStoppedFrame):
                clock.log("tts_stop")
        elif where == "out":
            if isinstance(frame, TTSAudioRawFrame):
                self.sound(frame, "sent")  # sound actually written to the call
            elif isinstance(frame, (TTSStoppedFrame, InterruptionFrame)):
                self.flush("sent")
        await self.push_frame(frame, direction)
