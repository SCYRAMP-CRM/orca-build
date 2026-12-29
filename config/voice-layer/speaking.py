"""Item 357, part 4: the gate every spoken sound passes just before it goes out. It lets sound through at speaking pace, a moment ahead, so the
voice can wait, pause and go on. No words are kept or logged.

- Nothing starts while the owner speaks, or before the turn end says it is safe (turn_end.SOUND). A finished job's report waits the same way.
- When the owner makes a sound over the voice it pauses at once. Real words end it (services.py decides); after a cough or "mm" it goes on.
"""

import asyncio
import time
from collections import deque

import numpy as np

from pipecat.frames.frames import (
    CancelFrame,
    EndFrame,
    InterruptionFrame,
    SystemFrame,
    TTSAudioRawFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    TTSTextFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor

AHEAD_SECS = 0.2    # sound given to the call before it is due: covers a short stall, and is all that still plays after a pause
SLICE_SECS = 0.04
PAUSE_LIMIT = 3.0   # a pause nobody decided about ends by itself, this long after the sound that made it
VOICE = (TTSStartedFrame, TTSAudioRawFrame, TTSStoppedFrame, TTSTextFrame)


class SoundGate(FrameProcessor):
    def __init__(self, flags, log=lambda event, **numbers: None, **kwargs):
        super().__init__(**kwargs)
        self.flags, self.log = flags, log
        self.waiting: deque = deque()
        self.owner_speaks = False
        self.paused_at: float | None = None
        self.quiet_at = 0.0           # when the owner's microphone last fell quiet: a sound's words come after it
        self.sounding = False         # part of what is queued has been heard already
        self.due = 0.0                # when the sound given out so far will have been played
        self.fade_in = False
        self.wake = asyncio.Event()
        self.task: asyncio.Task | None = None

    # ---------------------------------------------------------------- what others ask of it
    def busy(self) -> bool:
        """The voice is speaking, paused, or has sound ready."""
        return bool(self.waiting) or time.monotonic() < self.due

    def pause(self):
        if self.paused_at is None:
            self.paused_at = time.monotonic()
            self.log("voice_paused", sounding=self.sounding)

    def resume(self):
        if self.paused_at is not None:
            self.log("voice_goes_on", afterMs=round((time.monotonic() - self.paused_at) * 1000))
            self.paused_at, self.fade_in = None, True
        self.wake.set()

    def may_sound(self) -> bool:
        now = time.monotonic()
        if self.paused_at is not None:
            if now - max(self.paused_at, self.quiet_at) < PAUSE_LIMIT or self.owner_speaks:
                return False
            self.resume()
        if self.sounding:
            return True
        if self.flags.active:
            return not self.flags.button_open()   # the owner's press is the turn: people talking nearby hold nothing up
        return now >= self.flags.sound_from and not (self.owner_speaks and self.flags.interrupt_mode() == "on")

    # ---------------------------------------------------------------- frames
    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if direction != FrameDirection.DOWNSTREAM:
            return await self.push_frame(frame, direction)
        if isinstance(frame, VADUserStartedSpeakingFrame):
            self.owner_speaks = True
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            self.owner_speaks = False
            self.quiet_at = time.monotonic()
            self.wake.set()
        elif isinstance(frame, InterruptionFrame):
            kept = [f for f in self.waiting if not isinstance(f, VOICE)]
            if len(kept) != len(self.waiting):
                self.log("voice_dropped", unheard=not self.sounding)
            self.waiting = deque(kept)
            self.paused_at, self.sounding, self.fade_in, self.due = None, False, False, 0.0
        elif isinstance(frame, (EndFrame, CancelFrame)):
            await self.stop()
            if isinstance(frame, EndFrame):
                while self.waiting:
                    await self.push_frame(self.waiting.popleft())
        elif isinstance(frame, VOICE) or (self.waiting and not isinstance(frame, SystemFrame)):
            self.waiting.append(frame)     # everything that belongs behind the sound stays behind it
            self.wake.set()
            if self.task is None:
                self.task = asyncio.create_task(self.release())
            return
        await self.push_frame(frame, direction)

    async def stop(self):
        task, self.task = self.task, None
        if task and task is not asyncio.current_task():
            task.cancel()
            await asyncio.wait({task}, timeout=1)

    async def cleanup(self):
        await super().cleanup()
        await self.stop()

    async def release(self):
        while True:
            if not self.waiting:
                self.wake.clear()
                await self.wake.wait()
                continue
            frame = self.waiting[0]
            if isinstance(frame, VOICE) and not self.may_sound():
                await asyncio.sleep(0.02)
                continue
            if not isinstance(frame, TTSAudioRawFrame):
                self.waiting.popleft()
                if isinstance(frame, TTSStoppedFrame):
                    self.sounding = False
                await self.push_frame(frame)
                continue
            now = time.monotonic()
            if self.due - now > AHEAD_SECS:
                await asyncio.sleep(min(0.02, self.due - now - AHEAD_SECS))
                continue                       # looked at again: the owner may have spoken meanwhile
            size = int(frame.sample_rate * SLICE_SECS) * 2 * frame.num_channels
            piece, rest = frame.audio[:size], frame.audio[size:]
            if rest:
                left = TTSAudioRawFrame(audio=rest, sample_rate=frame.sample_rate, num_channels=frame.num_channels, context_id=frame.context_id)
                left.transport_destination, left.interruptible = frame.transport_destination, frame.interruptible
                self.waiting[0] = left
            else:
                self.waiting.popleft()
            if not self.sounding:
                self.sounding = True
                self.flags.sound_began()
                self.log("sound_begins", afterSpeechMs=self.flags.since_speech())
            elif self.due and now - self.due > 0.06 and self.paused_at is None and not self.fade_in:
                self.log("sound_gap", ms=round((now - self.due) * 1000))
            if self.fade_in:
                self.fade_in = False
                wave = np.frombuffer(piece, np.int16).astype(np.float32)
                piece = (wave * np.minimum(1, np.arange(len(wave)) / (0.02 * frame.sample_rate))).astype(np.int16).tobytes()
            out = TTSAudioRawFrame(audio=piece, sample_rate=frame.sample_rate, num_channels=frame.num_channels, context_id=frame.context_id)
            out.transport_destination, out.interruptible = frame.transport_destination, frame.interruptible
            self.due = max(self.due, now) + len(piece) / 2 / frame.num_channels / frame.sample_rate
            await self.push_frame(out)
