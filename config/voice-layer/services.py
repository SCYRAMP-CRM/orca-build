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
import time
import types
from pathlib import Path

from pipecat.transcriptions.language import Language
from pipecat.audio.turn.base_turn_analyzer import EndOfTurnState
from pipecat.frames.frames import (
    InputAudioRawFrame,
    InterimTranscriptionFrame,
    StartFrame,
    TranscriptionFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.turns.user_start.base_user_turn_start_strategy import BaseUserTurnStartStrategy
from pipecat.turns.user_start.min_words_user_turn_start_strategy import MinWordsUserTurnStartStrategy
from pipecat.turns.user_start.vad_user_turn_start_strategy import VADUserTurnStartStrategy
from pipecat.turns.user_stop import SpeechTimeoutUserTurnStopStrategy
from pipecat.turns.user_stop.base_user_turn_stop_strategy import BaseUserTurnStopStrategy
from pipecat.turns.user_stop.turn_analyzer_user_turn_stop_strategy import TurnAnalyzerUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import (
    StrategyMode,
    UserTurnStrategies,
    UserTurnStrategiesParams,
)

import turn_end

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
# Said while the voice speaks, these mean "go on", not "stop": the voice paused at the sound and carries on (item 357).
LISTENING = {"m", "mm", "mmm", "mhm", "mm-hmm", "mmhmm", "hm", "hmm", "uh", "uh-huh", "uh huh", "um", "ah", "oh", "huh", "yeah", "yes", "yep", "ok",
             "okay", "right", "sure", "i see", "got it", "nice", "good", "great", "wow", "cool", "all right", "alright", "yeah yeah",
             "okay okay", "oh okay", "ah okay", "okay yeah", "yeah okay", "yes yes"}
# A sound over the voice only pauses it; words cut it. Length alone used to cut it after 0.8 s, and a room's noise did that too (a
# third of one day's answers). Only a sound that goes on this long with no break is still taken as the owner's, words or not.
CONFIRM_SECS = 12.0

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


def label(group: str, chosen: str) -> str:
    """The name options.json gives a choice ("Parakeet Unified"); "" when it is not one of them."""
    for g in OPTIONS["groups"]:
        if g["id"] == group:
            return next((c["label"] for c in g.get("choices", []) if c["id"] == chosen), "")
    return ""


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


def tts_service(choice: dict, log=lambda event, **numbers: None):
    engine, voice = choice["tts"], choice["voice"]
    if engine == "kokoro":
        from pipecat.services.kokoro import tts as kokoro

        import card
        from voice_kokoro import Voice

        # One model on the processor and one on the graphics card (card.py), kept between calls.
        kokoro.Kokoro = lambda *paths: card.processor(KOKORO)
        # af_/am_ voices speak American English, bf_/bm_ British.
        return Voice(
            folder=KOKORO, log=log,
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
        # Item 357, part 4: when the answer may be heard, and who is speaking.
        self.gate = None  # speaking.SoundGate of the call
        self.replying = lambda: False  # an answer is being written
        self.asking = lambda: False  # the voice has asked something: "yes" is an answer, not a listening sound
        self.log = lambda event, **numbers: None  # numbers only
        self.on_nothing = None  # told when a sound turned out to hold no words for us
        self.speech_end: float | None = None  # when the owner's last speech really ended (time.monotonic)
        self.sound_from = 0.0  # no answer is heard before this
        self.decided_at: float | None = None  # the last turn end, until its answer is heard
        self.no_words = None  # for the speech-to-text: the last sound held no words
        self.careful = False  # the owner went on after an early start: the next one in this thought waits longer

    def button_open(self) -> bool:
        stop = getattr(self, "button_stop", None)
        return stop is not None and stop.open

    def voice_busy(self) -> bool:
        return self.gate is not None and (self.gate.busy() or self.replying())

    def since_speech(self) -> int:
        return -1 if self.speech_end is None else round((time.monotonic() - self.speech_end) * 1000)

    def sound_began(self):
        self.decided_at, self.careful = None, False

    def spoke_again(self):
        """Voice detection hears the owner: was an answer already being written for the first half of their thought?"""
        if self.decided_at is not None and time.monotonic() - self.decided_at < 6:
            self.careful = True
            self.log("early_answer_dropped", afterMs=round((time.monotonic() - self.decided_at) * 1000))
        self.decided_at = None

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
        self.speaking = False
        self.doubt: asyncio.Task | None = None

    async def process_frame(self, frame):
        """A sound over the voice only pauses it, at once: real words (LiveWordsStart) make it an interruption, and a cough, a noise or
        "mm" lets the voice go on where it was. While nothing is being said or written, speech starts a turn at once."""
        flags = self.flags
        if isinstance(frame, VADUserStartedSpeakingFrame):
            self.speaking = True
            if os.environ.get("VOICE_TTS_KICK") == "1":
                import card
                card.kick()          # the card wakes while the owner speaks (trial: is it slower after being idle?)
            if flags.active:
                return
            flags.spoke_again()
            mode = flags.interrupt_mode()
            if mode == "on" and flags.voice_busy():
                flags.gate.pause()
                self.settle()
                self.doubt = asyncio.create_task(self.confirm())
            else:
                await self.report_user_turn_started(enable_interruptions=mode == "on")
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            self.speaking = False

    async def confirm(self):
        await asyncio.sleep(CONFIRM_SECS)
        if self.speaking and not self.flags.active:
            await self.report_user_turn_started(enable_interruptions=self.flags.interrupt_mode() == "on")

    def settle(self):
        if self.doubt and not self.doubt.done():
            self.doubt.cancel()
        self.doubt = None

    async def handle_user_turn_started(self):
        if self.doubt is not asyncio.current_task():
            self.settle()

    async def cleanup(self):
        self.settle()
        await super().cleanup()


def only_listening(text: str) -> bool:
    said = " ".join(re.findall(r"[a-z'-]+", text.lower()))
    # The recogniser spells a hum many ways ("Mmhum", "Mhmm", "Uhhuh", "Humm"): letters m, h and u only, and short, is a hum.
    letters = said.replace(" ", "").replace("-", "")
    return said in LISTENING or (0 < len(letters) <= 8 and set(letters) <= set("mhu") and ("h" in letters or "mm" in letters))


class WordsAndSmartTurn(TurnAnalyzerUserTurnStopStrategy):
    """Item 357: a turn ends when the words and Smart Turn together say so (turn_end.py), not on Smart Turn alone, and never waits 3 s."""

    def __init__(self, flags: Flags, **kwargs):
        super().__init__(**kwargs)
        self.flags = flags
        self.said: list[str] = []
        self.open = False
        self.smart: float | None = None
        self.quiet_from: float | None = None  # the real end of the last speech
        self.thinking = False                 # Smart Turn is looking at the sound
        self.all_words = False                # the recogniser has given everything for the last speech
        self.timer: asyncio.Task | None = None

    async def handle_user_turn_started(self):
        self.open, self.said = True, []
        self.stop_timer()

    async def handle_user_turn_stopped(self):
        self.open, self.said, self.all_words = False, [], False
        self.stop_timer()
        self._turn_analyzer.clear()

    def stop_timer(self):
        timer, self.timer = self.timer, None
        if timer and timer is not asyncio.current_task():
            timer.cancel()

    async def cleanup(self):
        self.stop_timer()
        await super().cleanup()

    async def process_frame(self, frame):
        analyzer = self._turn_analyzer
        if isinstance(frame, StartFrame):
            await self._start(frame)
        elif isinstance(frame, VADUserStartedSpeakingFrame):
            analyzer.update_vad_start_secs(frame.start_secs)
            self._vad_user_speaking, self.smart, self.quiet_from, self.all_words = True, None, None, False
            self.stop_timer()
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            self._vad_user_speaking = False
            self.quiet_from = self.flags.speech_end = time.monotonic() - frame.stop_secs
            self.thinking = True
            asked = self.quiet_from
            try:
                # the model's own look at the sound; unlike analyze_end_of_turn it keeps the first half of a thought for the next look
                _, result = await asyncio.get_running_loop().run_in_executor(
                    analyzer._model_executor, analyzer._process_speech_segment, list(analyzer._audio_buffer))
            finally:
                self.thinking = False
            if asked == self.quiet_from:
                self.smart = None if result is None else result.probability
                await self.judge()
        elif isinstance(frame, InputAudioRawFrame):
            if analyzer.append_audio(frame.audio, self._vad_user_speaking) == EndOfTurnState.COMPLETE and self.said:
                await self.end(turn_end.UNFINISHED)      # 3 s of quiet: whatever was missing is not coming
        elif isinstance(frame, TranscriptionFrame):
            self.said.append(frame.text)
            self.all_words = bool(frame.finalized)
            await self.judge()

    async def no_words(self):
        """The recogniser found nothing in the last sound."""
        if self._vad_user_speaking:
            return
        self.all_words = True
        if self.said:
            await self.judge()
        elif self.open:
            self.flags.log("nothing_said")
            await self.report_user_turn_stopped()
            if self.flags.on_nothing:
                self.flags.on_nothing()

    async def judge(self):
        if not self.open or not self.said or not self.all_words or self.thinking or self._vad_user_speaking or self.quiet_from is None:
            return
        look = turn_end.look_to_speak(" ".join(self.said), self.smart)
        if self.flags.careful and look == turn_end.FINISHED:
            look = turn_end.DOUBTFUL
        self.flags.log("judged", look=turn_end.ORDER.index(look), smart=-1 if self.smart is None else round(self.smart, 2),
                       afterSpeechMs=round((time.monotonic() - self.quiet_from) * 1000))
        self.stop_timer()
        wait = self.quiet_from + turn_end.DECIDE[look] - time.monotonic()
        if wait <= 0:
            await self.end(look)
        else:
            self.timer = asyncio.create_task(self.later(wait, look))

    async def later(self, wait: float, look: str):
        await asyncio.sleep(wait)
        await self.end(look)

    async def end(self, look: str):
        if not self.open:
            return
        self.open = False
        flags, quiet = self.flags, self.quiet_from or time.monotonic()
        flags.sound_from, flags.decided_at = quiet + turn_end.sound_wait(look, " ".join(self.said)), time.monotonic()
        flags.log("decided", look=turn_end.ORDER.index(look), smart=-1 if self.smart is None else round(self.smart, 2),
                  afterSpeechMs=round((time.monotonic() - quiet) * 1000))
        await self.report_user_turn_stopped()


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
        gate = self.flags.gate
        if mode == "on" and gate is not None and gate.paused_at is not None and only_listening(frame.text) and not self.flags.asking():
            await self.trigger_reset_aggregation()  # "mm" is not the beginning of the next sentence
            gate.resume()
            if self.flags.on_nothing:
                self.flags.on_nothing()
        elif mode == "words-2":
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
    if choice["turn"] in SILENCE:
        ordinary = [SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=SILENCE[choice["turn"]])]
    else:
        from pipecat.audio.turn.smart_turn.local_smart_turn_v3 import LocalSmartTurnAnalyzerV3

        ordinary = [WordsAndSmartTurn(flags, turn_analyzer=LocalSmartTurnAnalyzerV3())]
        flags.no_words = ordinary[0].no_words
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
