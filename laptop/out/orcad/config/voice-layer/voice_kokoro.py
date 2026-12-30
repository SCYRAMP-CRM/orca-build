"""Item 357, part 4: Pipecat's Kokoro voice, made in short pieces so the first sound comes soon, on the graphics card where there is one (card.py)."""

import asyncio
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import card
import say_words
import turn_end
from pipecat.frames.frames import ErrorFrame, TTSAudioRawFrame
from pipecat.services.kokoro.tts import KokoroTTSService
from pipecat.utils.text.base_text_aggregator import Aggregation, TextType
from pipecat.utils.text.simple_text_aggregator import SimpleTextAggregator

RATE = 24000
SECOND_HEAD_MIN = 24   # the second text of an answer, when long, is cut at a comma only if its first part is at least this long
EARLY_MIN = 12   # the first piece of an answer may go to the voice once it has this many characters and ends where a phrase can stand alone
_ACK = {"sure", "okay", "right", "yes", "yeah", "alright", "certainly", "absolutely", "great", "good", "no", "thanks", "thank", "well", "hmm"}
_GLUE = set(turn_end._OPEN_END) | {"mr", "mrs", "ms", "dr", "st", "no", "vs", "prof", "sir"}
# Sentences the voice says again and again. They are made once, in the call's own voice, while nothing else is being said, and then start at
# once. They sound the same as when made on the spot, because they are made by the same voice.
READY_MADE = (
    "Let me check.", "I'm on it.", "Got it, I'll take that in.", "I'll look at that next.", "I'll do that next.", "Okay, never mind.",
    "Sure,", "Okay,", "Right,", "Yes,", "Got it,", "I'm listening.", "Sorry, I didn't catch that.", "Got it.", "Sure.", "One moment.", "Let me think.", "Okay.", "Paused", "Normal mode.", "Listen and Done mode.",
    "I can't find that chat any more.", "I couldn't get to that chat.", "Ready. Press Listen to talk.", "Sorry, I didn't get that. Could you say it again?",
)
LEAD_KEEP = 0.010  # of the quiet Kokoro puts before the first piece of an answer (30 to 130 ms) this much stays
_MADE: dict = {}      # (voice, speed, language, text, first) -> [(sound, quiet)], kept between calls
_MAKING = threading.Lock()


def trim_lead(sound: np.ndarray) -> np.ndarray:
    """The first piece starts sooner when the quiet Kokoro makes before it is cut short."""
    if not len(sound):
        return sound
    loud = np.flatnonzero(np.abs(sound) > 0.01 * np.abs(sound).max())
    return sound[max(0, int(loud[0]) - int(LEAD_KEEP * RATE)):] if len(loud) else sound


def _splits(text: str) -> list[str]:
    """The texts the voice is asked for: the whole sentence, and its first clause with the rest when it is cut at a comma."""
    out = [text]
    head = re.match(r"^(.{9,}?[,;:]) (.+)$", text)
    if head and len(head.group(1).split()) >= 2:
        out += [head.group(1), head.group(2)]
    return out


def can_stand_alone(head: str) -> bool:
    """The words so far could be said by themselves: long enough, no sentence end inside, and not ending on a word that needs the next one."""
    words = head.split()
    last = words[-1].strip(".,;:'\"").lower() if words else ""
    return len(head) >= EARLY_MIN and len(words) >= 2 and not re.search(r"[.!?]\s", head) and last not in _GLUE and not last.isdigit() and not last.endswith("-")


class FirstPieceSooner(SimpleTextAggregator):
    """Sentences as before, but the first piece of an answer goes to the voice as soon as it can stand alone (a comma, or EARLY_MIN
    characters ending a phrase), not at the end of its sentence."""

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self._begun = False

    async def aggregate(self, text: str):
        for char in text:
            async for piece in super().aggregate(char):
                self._begun = True
                yield piece
            if not self._begun and char == " ":
                head = self._text.strip()
                comma = bool(re.search(r"[,;:] $", self._text)) and ((len(head.split()) >= 2 and len(head) >= 9) or head[:-1].lower() in _ACK)
                if comma or can_stand_alone(head):
                    self._begun, self._text = True, ""
                    yield Aggregation(text=head, type=TextType.SENTENCE)
        # A made-ready sentence that comes by itself ("Okay." for an order, "One moment." for a slow answer) is said now, not held back until the
        # next words show where its sentence ends: that would be exactly when the model has none.
        whole = text.strip()
        if whole in READY_MADE and self._text.strip() == whole and whole[-1:] in ".!?":
            self._text = ""
            yield Aggregation(text=whole, type=TextType.SENTENCE)

    async def flush(self):
        self._begun = False
        return await super().flush()

    async def handle_interruption(self):
        self._begun = False
        await super().handle_interruption()

    async def reset(self):
        self._begun = False
        await super().reset()


class Voice(KokoroTTSService):
    def __init__(self, *, folder: str, log=lambda event, **numbers: None, **kwargs):
        super().__init__(**kwargs)
        self._folder, self._log = folder, log
        self._makers = ThreadPoolExecutor(max_workers=2, thread_name_prefix="voice")
        self._text_aggregator = FirstPieceSooner(aggregation_type=self._text_aggregation_mode, language=self._text_aggregator.language)
        self._context, self._quiet, self._asked, self._steps = None, 0.0, 0, (0, 0)   # the quiet the last piece asks for before the next one

    async def start(self, frame):
        await super().start(frame)
        threading.Thread(target=self._make_ready, daemon=True, name="voice-ready-made").start()

    def _key(self, text: str, first: bool):
        s = self._settings
        return (s.voice, s.speed, str(s.language), text, first)

    def _make_ready(self):
        """Makes the ready-made sentences once the card is warm (or has been given up), one at a time, behind live speech."""
        if not _MAKING.acquire(blocking=False) or os.environ.get("VOICE_READY_MADE") == "0":
            return
        try:
            waited = 0.0
            while card.state() == "loading" and waited < 90:
                time.sleep(0.5)
                waited += 0.5
            began = time.monotonic()
            for phrase in READY_MADE:
                for text in _splits(phrase):
                    for first in (True, False):
                        key = self._key(text, first)
                        if key in _MADE:
                            continue
                        _MADE[key] = [(self._make(piece)[0], quiet) for piece, quiet in say_words.pieces(say_words.spoken(text), first)]
            self._log("ready_made", count=len(_MADE), ms=round((time.monotonic() - began) * 1000))
        except Exception as error:
            self._log("ready_made_failed", kind=type(error).__name__)
        finally:
            _MAKING.release()

    def _make(self, text: str, first: bool = False, submitted: float | None = None) -> tuple[np.ndarray, str]:
        settings = self._settings
        model, where = card.best(self._folder, first)
        began = time.monotonic()
        self._steps = (round((began - (submitted or began)) * 1000), 0)
        try:
            sound, _ = model.create(text, voice=settings.voice, speed=settings.speed, lang=settings.language)
            card.record(where, time.monotonic() - began, len(text))
            self._steps = (self._steps[0], round((time.monotonic() - began) * 1000))
            if where == "card" and not np.isfinite(sound).all():
                raise RuntimeError("not a number")
        except ValueError:
            return np.zeros(0, np.float32), where      # nothing in it to say
        except Exception as error:
            if where != "card":
                raise
            card.lost(error, self._log)                # the card is full or gone: the processor says the same piece
            sound, _ = card.processor(self._folder).create(text, voice=settings.voice, speed=settings.speed, lang=settings.language)
            where = "cpu"
        return np.asarray(sound, np.float32), where

    async def run_tts(self, text: str, context_id: str):
        began, first = time.monotonic(), context_id != self._context
        if first:
            self._context, self._quiet, self._asked = context_id, 0.0, 0
        # The second text of an answer is cut short as well when it is long: it must be ready before the short first one has been heard.
        cut_short, self._asked, opens = first or self._asked == 1, self._asked + 1, first
        try:
            await self.start_tts_usage_metrics(text)
            stored = _MADE.get(self._key(text, first))
            pieces = say_words.pieces(say_words.spoken(text), cut_short, 9 if first else SECOND_HEAD_MIN)
            for number, (piece, quiet) in enumerate(pieces):
                head = _MADE.get(self._key(piece, number == 0 and opens)) if number == 0 and len(pieces) > 1 else None
                if stored and len(stored) == len(pieces):
                    sound, where = stored[number][0], "stored"
                elif head and len(head) == 1:
                    sound, where = head[0][0], "stored"        # "Right," / "Got it," at the head of a longer sentence is ready-made too
                else:
                    sound, where = await asyncio.get_running_loop().run_in_executor(self._makers, self._make, piece, number == 0 and opens, time.monotonic())
                if not len(sound):
                    continue
                await self.stop_ttfb_metrics()
                if first:
                    sound = trim_lead(sound)
                    first = False
                    self._log("voice_made", on=where, ms=round((time.monotonic() - began) * 1000), chars=len(piece), queuedMs=self._steps[0], modelMs=self._steps[1])
                before, self._quiet = np.zeros(int(self._quiet * RATE), np.float32), quiet
                pcm = (np.clip(np.concatenate([before, sound]), -1, 1) * 32767).astype(np.int16).tobytes()
                yield TTSAudioRawFrame(audio=pcm, sample_rate=RATE, num_channels=1, context_id=context_id)
        except Exception as error:
            yield ErrorFrame(error=f"Voice error: {type(error).__name__}")
        finally:
            await self.stop_ttfb_metrics()

    async def cleanup(self):
        await super().cleanup()
        self._makers.shutdown(wait=False)
