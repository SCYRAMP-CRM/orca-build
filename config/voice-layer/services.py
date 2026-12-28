"""The pipeline choices: the same ones modified Pipecat offers (options.json, turns and engines copied from its bot.py).

Only the chosen models load, and one of each is kept between calls: loading a new copy per call made the
process grow with every call. Where the models are comes from the runner's settings, never from this file.
"""

import asyncio
import gc
import json
import os
import re
import sys
import types
from pathlib import Path

from pipecat.transcriptions.language import Language
from pipecat.frames.frames import (
    InterimTranscriptionFrame,
    TranscriptionFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.turns.user_start.base_user_turn_start_strategy import BaseUserTurnStartStrategy
from pipecat.turns.user_start.min_words_user_turn_start_strategy import MinWordsUserTurnStartStrategy
from pipecat.turns.user_start.vad_user_turn_start_strategy import VADUserTurnStartStrategy
from pipecat.turns.user_stop import SpeechTimeoutUserTurnStopStrategy
from pipecat.turns.user_stop.base_user_turn_stop_strategy import BaseUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import (
    StrategyMode,
    UserTurnStrategies,
    UserTurnStrategiesParams,
    default_user_turn_stop_strategies,
)

CACHE = os.environ.get("VOICE_MODEL_CACHE", "")  # model files, read only
KOKORO = os.environ.get("VOICE_KOKORO_DIR", "")
# The extra engines (Whisper, Piper, Kitten, Supertonic, Pocket) come from another environment's packages, read only.
BORROWED = os.environ.get("VOICE_EXTRA_PACKAGES", "")
WHISPER = json.loads(os.environ.get("VOICE_WHISPER_MODELS") or "{}")
EXTRA_TTS = ("piper", "kitten", "supertonic", "pocket")
SIDECAR = ("parakeet-unified", "nemotron")  # run by our stt_router.mjs
VAD = {"silero-strict": {"confidence": 0.85, "min_volume": 0.7},
       "silero-relaxed": {"confidence": 0.5, "min_volume": 0.4, "start_secs": 0.15}}
SILENCE = {"silence-0.4": 0.4, "silence-0.8": 0.8, "silence-1.2": 1.2}
STOP_WORDS = {"stop", "wait", "hold on", "no", "cancel", "enough", "pause", "quiet"}  # one word still interrupts

# Choices the page draws itself (the call settings), so they are not in options.json: how the owner talks, and the noisy place.
PAGE_CHOICES = {"input": ("hands-free", "button"), "noisy": ("off", "on")}

OPTIONS = json.loads(Path(__file__).with_name("options.json").read_text(encoding="utf-8"))
HELD: dict = {}  # "stt" / "tts" -> (key, loaded model)


def choose(requested) -> dict:
    """The page's choices, each one checked against the list; anything else is the default."""
    requested = requested if isinstance(requested, dict) else {}
    out = {}
    for group in OPTIONS["groups"]:
        spec = group["choicesBy"][out[group["dependsOn"]]] if "dependsOn" in group else group
        value = requested.get(group["id"])
        out[group["id"]] = value if value in [c["id"] for c in spec["choices"]] and available(group["id"], value) else spec["default"]
    for key, allowed in PAGE_CHOICES.items():
        out[key] = requested.get(key) if requested.get(key) in allowed else allowed[0]
    return out


def available(group: str, choice: str) -> bool:
    """Codex needs its connector; the extra engines need the borrowed packages."""
    if choice == "codex":
        return bool(os.environ.get("CODEX_URL"))
    if group == "stt" and choice.startswith("whisper"):
        return bool(BORROWED) and choice in WHISPER
    return bool(BORROWED) or choice not in EXTRA_TTS


def options() -> dict:
    """What the page shows: only the choices that can run here."""
    groups = []
    for group in OPTIONS["groups"]:
        if group["id"] in ("llm", "stt", "tts"):
            group = {**group, "choices": [c for c in group["choices"] if available(group["id"], c["id"])]}
        groups.append(group)
    # What this service can do that the page may rely on: the noisy place changes during a call (item 350).
    return {"groups": groups, "features": ["live-noisy", "button"]}


def borrow():
    """Adds modified Pipecat's packages after ours, so ours always win."""
    if BORROWED and BORROWED not in sys.path:
        sys.path.append(BORROWED)


def keep_one(slot: str, build):
    """The same model again is handed back; a different one replaces it."""
    if getattr(build, "keeps_one", False):
        return build

    def one(*args, **kwargs):
        key = repr((getattr(build, "__qualname__", ""), args, sorted(kwargs.items())))
        held = HELD.get(slot)
        if held and held[0] == key:
            return held[1]
        HELD.pop(slot, None)
        gc.collect()
        model = build(*args, **kwargs)
        HELD[slot] = (key, model)
        return model

    one.keeps_one = True
    return one


def stt_service(choice: dict):
    if choice["stt"] in SIDECAR:
        from stt_sidecar import SidecarSTTService

        HELD.pop("stt", None)  # a Whisper model from an earlier call
        return SidecarSTTService(url=os.environ["STT_URL"], model=choice["stt"])
    borrow()
    from pipecat.services.whisper import stt as whisper

    whisper.WhisperModel = keep_one("stt", whisper.WhisperModel)
    return whisper.WhisperSTTService(settings=whisper.WhisperSTTService.Settings(model=WHISPER[choice["stt"]]))


def tts_service(choice: dict):
    engine, voice = choice["tts"], choice["voice"]
    if engine == "kokoro":
        from pipecat.services.kokoro import tts as kokoro

        kokoro.Kokoro = keep_one("tts", kokoro.Kokoro)
        # af_/am_ voices speak American English, bf_/bm_ British.
        return kokoro.KokoroTTSService(
            model_path=os.path.join(KOKORO, "kokoro-v1.0.onnx"),
            voices_path=os.path.join(KOKORO, "voices-v1.0.bin"),
            settings=kokoro.KokoroTTSService.Settings(
                voice=voice, language=Language.EN_GB if voice[:1] == "b" else Language.EN_US,
                speed=float(choice["speed"])))
    borrow()
    if engine == "piper":
        from pipecat.services.piper import tts as piper

        if not getattr(piper.PiperVoice, "keeps_one", False):
            piper.PiperVoice = types.SimpleNamespace(load=keep_one("tts", piper.PiperVoice.load), keeps_one=True)
        return piper.PiperTTSService(settings=piper.PiperTTSService.Settings(voice=voice),
                                     download_dir=Path(CACHE) / "piper")
    import tts_local

    for name, build in list(tts_local._CLASSES.items()):
        tts_local._CLASSES[name] = keep_one("tts", build)
    return tts_local.LocalTTSService(engine=engine, voice=voice)


class TwoWordsStart(MinWordsUserTurnStartStrategy):
    """From modified Pipecat: its own minimum-words interruption, plus one-word commands that always interrupt."""

    async def _handle_transcription(self, frame):
        if self._bot_speaking and " ".join(re.findall(r"[a-z']+", frame.text.lower())) in STOP_WORDS:
            await self.report_user_turn_started()
            return
        await super()._handle_transcription(frame)


class Flags:
    """What a call does that can change while it runs, without a new call (item 350): the noisy place, and the button.

    The turn strategies and the voice detection read this at the moment they decide, so a change takes effect at once.
    """

    def __init__(self, choice: dict):
        self.interrupt = choice["interrupt"]
        self.vad_name = choice["vad"]
        self.noisy = choice.get("noisy") == "on"
        self.button = choice.get("input") == "button"  # Listen and Done: every turn is a press (changes during the call)
        self.manual = False  # Normal, with one turn opened by the Listen button (item 350, step 3)
        self.analyzer = None  # the voice detection of the call, once it exists
        self.live = []  # what to tell when the noisy place changes
        self.on_active = None  # told when turns become, or stop being, the owner's presses

    @property
    def active(self) -> bool:
        """Turns are the owner's presses now: nothing heard or silent starts or ends one."""
        return self.button or self.manual

    @property
    def mode(self) -> str:
        return "listen-done" if self.button else "normal"

    def changed(self, was: bool):
        if self.active != was and self.on_active:
            self.on_active(self.active)

    def set_mode(self, mode: str) -> bool:
        """"normal" or "listen-done". Returns whether anything changed."""
        want = mode == "listen-done"
        if want == self.button:
            return False
        was, self.button = self.active, want
        self.changed(was)
        return True

    def set_manual(self, on: bool):
        was, self.manual = self.active, on
        self.changed(was)

    def interrupt_mode(self) -> str:
        """"on", "words-2" or "off". The noisy place asks for two words, unless interruption is off altogether."""
        if self.interrupt == "off":
            return "off"
        return "words-2" if self.noisy or self.interrupt == "words-2" else "on"

    def vad_choice(self) -> str:
        return "silero-strict" if self.noisy else self.vad_name

    def set_noisy(self, on: bool) -> bool:
        """Returns whether anything changed. Quiet and doubtful sounds are ignored from now on, or heard again."""
        if on == self.noisy:
            return False
        self.noisy = on
        if self.analyzer is not None:
            from pipecat.audio.vad.vad_analyzer import VADParams

            self.analyzer.set_params(VADParams(**(VAD.get(self.vad_choice()) or {})))
        return True


class LiveVADStart(VADUserTurnStartStrategy):
    """The default voice-detection start, but it interrupts the bot only when the interruption mode says so right now."""

    def __init__(self, flags: Flags, **kwargs):
        super().__init__(**kwargs)
        self.flags = flags

    async def process_frame(self, frame):
        if isinstance(frame, VADUserStartedSpeakingFrame) and not self.flags.active:
            await self.report_user_turn_started(enable_interruptions=self.flags.interrupt_mode() == "on")


class LiveWordsStart(TwoWordsStart):
    """The words-based start: any words start a turn (and interrupt), or two words and the stop words while the noisy place
    or "On, needs 2 words" is on, or any words start a turn without interrupting when interruption is off."""

    def __init__(self, flags: Flags, **kwargs):
        super().__init__(min_words=2, **kwargs)
        self.flags = flags

    async def _handle_transcription(self, frame):
        if self.flags.active:
            return  # the owner's press is the turn: other words do not start one
        mode = self.flags.interrupt_mode()
        if mode == "words-2":
            await super()._handle_transcription(frame)
        else:
            await self.report_user_turn_started(enable_interruptions=mode == "on")


SETTLE = 0.3  # seconds a closed button waits for sound that was still on its way
SETTLE_MAX = 6.0  # and at most this long for words still being recognised


class ButtonStart(BaseUserTurnStartStrategy):
    """Button mode: a turn begins only when the owner presses. Nothing heard or seen starts one."""

    def __init__(self, **kwargs):
        super().__init__(enable_interruptions=True, **kwargs)

    @property
    def requires_vad(self) -> bool:
        return True  # the speech-to-text cuts its pieces where the voice detection says

    async def process_frame(self, frame):
        pass

    async def press(self):
        await self.report_user_turn_started(enable_interruptions=True)

    async def forget(self):
        await self.trigger_reset_aggregation()


class ButtonStop(BaseUserTurnStopStrategy):
    """Button mode: a turn ends only when the owner says so. No end-of-sentence check, no silence timer.

    On "send" it waits for the sound still on its way and for the words still being recognised, then ends the turn at once.
    """

    def __init__(self, busy=None, flags=None, **kwargs):
        super().__init__(**kwargs)
        self.flags = flags  # a manual turn in Normal ends with the turn, however it ended
        self.busy = busy or (lambda: False)  # whether the speech-to-text still has words in hand
        self.speaking = False
        self.open = False
        self.task = None
        self.received = 0  # words that reached this point
        self.on_closed = None  # told when the turn has ended, however it ended

    @property
    def requires_vad(self) -> bool:
        return True

    async def handle_user_turn_started(self):
        self.open = True

    async def handle_user_turn_stopped(self):
        self.open = False
        if self.on_closed:
            self.on_closed()
        if self.flags is not None:
            self.flags.set_manual(False)

    async def cleanup(self):
        await super().cleanup()
        self.abandon()

    def abandon(self):
        if self.task and not self.task.done():
            self.task.cancel()
        self.task = None

    async def process_frame(self, frame):
        if isinstance(frame, VADUserStartedSpeakingFrame):
            self.speaking = True
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            self.speaking = False
        elif isinstance(frame, TranscriptionFrame):
            self.received += 1

    def send(self, end=None):
        """The owner stopped: end the turn as soon as nothing more is coming. `end` (the speech-to-text's) closes the piece being said:
        with people talking nearby and the microphone still open, voice detection may never see a pause to end it."""
        self.abandon()
        self.task = asyncio.create_task(self.finish(end))

    async def finish(self, end=None):
        import time

        started = time.monotonic()
        await asyncio.sleep(SETTLE)
        if end is not None:
            await end()
        while ((self.speaking and end is None) or self.busy()) and time.monotonic() - started < SETTLE_MAX:
            await asyncio.sleep(0.03)
        if self.open:
            await self.report_user_turn_stopped()
        elif self.flags is not None:
            if self.on_closed:
                self.on_closed()
            self.flags.set_manual(False)  # the press never opened a turn: Normal goes on as it was


def gated(stop, flags: Flags):
    """The ordinary way a turn ends (silence, Smart Turn), switched off while the owner's press is the turn (Listen and Done)."""
    base = type(stop)

    class Gated(base):
        async def process_frame(self, frame):
            if flags.active:
                return None
            return await super().process_frame(frame)

    Gated.__name__ = f"Gated{base.__name__}"
    stop.__class__ = Gated
    return stop


# A turn ends on the FIRST stop strategy that decides (Pipecat's default is ALL): the ordinary end (silence, Smart Turn) in Normal, the
# owner's Done in Listen and Done and in a manual turn. With ALL, the one that is switched off would hold every turn open.
TURN_PARAMS = UserTurnStrategiesParams(stop_mode=StrategyMode.FIRST)


def strategies(choice: dict, flags: Flags | None = None):
    """The turn strategies of a call. Both ways of taking a turn are always there; flags says which one is on right now, so the
    way can change during the call (Normal and Listen and Done) with no new call."""
    if flags is None:
        flags = Flags(choice)
    start_button, stop_button = ButtonStart(), ButtonStop(flags=flags)
    flags.button_start, flags.button_stop = start_button, stop_button
    ordinary = ([SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=SILENCE[choice["turn"]])]
                if choice["turn"] in SILENCE else default_user_turn_stop_strategies())
    return UserTurnStrategies(start=[LiveVADStart(flags), LiveWordsStart(flags), start_button],
                              stop=[*(gated(s, flags) for s in ordinary), stop_button])


def vad(choice: dict, flags: Flags | None = None):
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    from pipecat.audio.vad.vad_analyzer import VADParams

    params = VAD.get((flags.vad_choice() if flags else None) or choice["vad"])
    analyzer = SileroVADAnalyzer(params=VADParams(**params)) if params else SileroVADAnalyzer()
    if flags is not None:
        flags.analyzer = analyzer
    return analyzer


def noise_aside(noise, on: bool):
    """The noise filter steps aside while the owner's words are being taken out of the untouched sound (item 355): it takes parts of
    voices away, and what is left is harder to tell apart."""
    from pipecat.frames.frames import FilterEnableFrame

    if noise is not None:
        asyncio.ensure_future(noise.process_frame(FilterEnableFrame(enable=not on)))


def noise(choice: dict):
    if choice["noise"] != "rnnoise":
        return None
    from pipecat.audio.filters.rnnoise_filter import RNNoiseFilter

    return RNNoiseFilter()
