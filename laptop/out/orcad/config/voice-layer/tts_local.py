"""OURS (modified pipecat). Pipecat has no service for these small local voices, so each is a thin wrapper that runs the model's own
Python package and hands the audio to Pipecat as TTS audio frames. Kokoro (kokoro-onnx) and Piper use Pipecat's own services instead.
Only the chosen engine is imported and loaded."""
import asyncio
import re
from collections.abc import AsyncGenerator, Iterator

import numpy as np
import plain_step
from pipecat.frames.frames import ErrorFrame, Frame, TTSAudioRawFrame
from pipecat.services.settings import TTSSettings
from pipecat.services.tts_service import TTSService
from pipecat.transcriptions.language import Language
from scipy.signal import resample_poly

# id -> (label, default voice, voices). Voices are filled in from what actually loads (see options.json, checked by tools\check_voices.py).
ENGINES = ("kitten", "supertonic", "pocket")


class _Engine:
    sample_rate = 24000

    def stream(self, text: str, voice: str) -> Iterator[np.ndarray]:  # float32 mono at self.sample_rate
        raise NotImplementedError


class KittenEngine(_Engine):
    def __init__(self, voice: str):
        from kittenml.kittentts_legacy import download_from_huggingface
        from kittenml.preprocess import chunk_text

        self._chunk = chunk_text
        self.model = download_from_huggingface("KittenML/kitten-tts-mini-0.8", backend="cpu")
        if voice not in self.voices(self.model):
            raise ValueError(f"Kitten voice {voice!r} not available")

    @staticmethod
    def voices(model) -> list[str]:
        return list(model.voice_aliases.keys()) or list(model.available_voices)

    def stream(self, text, voice):
        for chunk in self._chunk(self.model.preprocessor(text)):
            yield np.asarray(self.model.generate_single_chunk(text=chunk, voice=voice), dtype=np.float32).squeeze()


class SupertonicEngine(_Engine):
    def __init__(self, voice: str):
        from supertonic import TTS

        self.tts = TTS(auto_download=True)
        self.sample_rate = int(getattr(self.tts, "sample_rate", 44100))
        self._styles = {}
        self.style(voice)

    def style(self, voice):
        if voice not in self._styles:
            self._styles[voice] = self.tts.get_voice_style(voice_name=voice)
        return self._styles[voice]

    def stream(self, text, voice):
        wav, _ = self.tts.synthesize(text=text, lang="na", voice_style=self.style(voice), speed=1.0)
        yield np.asarray(wav, dtype=np.float32).squeeze()


class PocketEngine(_Engine):
    def __init__(self, voice: str):
        from pocket_tts import TTSModel

        self.model = TTSModel.load_model(language="english")
        self.sample_rate = int(self.model.sample_rate)
        self._states = {}
        self.state(voice)

    def state(self, voice):
        if voice not in self._states:
            self._states[voice] = self.model.get_state_for_audio_prompt(voice)
        return self._states[voice]

    def stream(self, text, voice):
        for audio in self.model.generate_audio_stream(self.state(voice), text, max_tokens=100, copy_state=True):
            yield audio.detach().cpu().numpy().astype(np.float32).squeeze()


_CLASSES = {"kitten": KittenEngine, "supertonic": SupertonicEngine, "pocket": PocketEngine}


class LocalTTSService(TTSService):
    def __init__(self, *, engine: str, voice: str, **kwargs):
        settings = TTSSettings(model=engine, voice=voice, language=Language.EN)
        super().__init__(push_start_frame=True, push_stop_frames=True, settings=settings, **kwargs)
        self._engine = _CLASSES[engine](voice)

    def can_generate_metrics(self) -> bool:
        return True

    async def run_tts(self, text: str, context_id: str) -> AsyncGenerator[Frame, None]:
        voice, text = self._settings.voice, plain_step.aloud(text)
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        out_rate = self.sample_rate or 24000

        def work():
            try:
                for part in self._engine.stream(text, voice):
                    loop.call_soon_threadsafe(queue.put_nowait, part)
            except Exception as exc:  # reported to the pipeline below
                loop.call_soon_threadsafe(queue.put_nowait, exc)
            loop.call_soon_threadsafe(queue.put_nowait, None)

        task = loop.run_in_executor(None, work)
        try:
            await self.start_tts_usage_metrics(text)
            while True:
                part = await queue.get()
                if part is None:
                    break
                if isinstance(part, Exception):
                    yield ErrorFrame(error=f"TTS error: {part}")
                    break
                await self.stop_ttfb_metrics()
                if self._engine.sample_rate != out_rate:
                    g = np.gcd(self._engine.sample_rate, out_rate)
                    part = resample_poly(part, out_rate // g, self._engine.sample_rate // g)
                pcm = (np.clip(part, -1, 1) * 32767).astype(np.int16).tobytes()
                yield TTSAudioRawFrame(audio=pcm, sample_rate=out_rate, num_channels=1, context_id=context_id)
        finally:
            await self.stop_ttfb_metrics()
            await asyncio.shield(task)
