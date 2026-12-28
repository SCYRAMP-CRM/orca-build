"""The pipeline choices: the same ones modified Pipecat offers (options.json, turns and engines copied from its bot.py).

Only the chosen models load, and one of each is kept between calls: loading a new copy per call made the
process grow with every call. Where the models are comes from the runner's settings, never from this file.
"""

import gc
import json
import os
import re
import sys
import types
from pathlib import Path

from pipecat.transcriptions.language import Language
from pipecat.turns.user_start.min_words_user_turn_start_strategy import MinWordsUserTurnStartStrategy
from pipecat.turns.user_start.transcription_user_turn_start_strategy import TranscriptionUserTurnStartStrategy
from pipecat.turns.user_start.vad_user_turn_start_strategy import VADUserTurnStartStrategy
from pipecat.turns.user_stop import SpeechTimeoutUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies, default_user_turn_stop_strategies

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
    return {"groups": groups}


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


def strategies(choice: dict):
    """None is Pipecat's default: VAD and transcript start, Smart Turn v3 stop, interruption on."""
    if choice["turn"] not in SILENCE and choice["interrupt"] == "on":
        return None
    stop = ([SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=SILENCE[choice["turn"]])]
            if choice["turn"] in SILENCE else default_user_turn_stop_strategies())
    if choice["interrupt"] == "off":
        start = [VADUserTurnStartStrategy(enable_interruptions=False),
                 TranscriptionUserTurnStartStrategy(enable_interruptions=False)]
    elif choice["interrupt"] == "words-2":
        start = [VADUserTurnStartStrategy(enable_interruptions=False), TwoWordsStart(min_words=2)]
    else:
        start = [VADUserTurnStartStrategy(), TranscriptionUserTurnStartStrategy()]
    return UserTurnStrategies(start=start, stop=stop)


def vad(choice: dict):
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    from pipecat.audio.vad.vad_analyzer import VADParams

    params = VAD.get(choice["vad"])
    return SileroVADAnalyzer(params=VADParams(**params)) if params else SileroVADAnalyzer()


def noise(choice: dict):
    if choice["noise"] != "rnnoise":
        return None
    from pipecat.audio.filters.rnnoise_filter import RNNoiseFilter

    return RNNoiseFilter()
