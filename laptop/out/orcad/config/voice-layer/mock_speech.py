"""Stand-ins for the speech models, for tests that must not load a voice stack. The "voice" is a quiet tone whose
length follows the text (about 14 characters a second), so speaking, interrupting and overlap can be measured."""

import math
import struct

from pipecat.frames.frames import TTSAudioRawFrame
from pipecat.services.settings import TTSSettings
from pipecat.services.tts_service import TTSService

RATE = 24000


class MockTTSService(TTSService):
    def __init__(self, **kwargs):
        super().__init__(sample_rate=RATE, push_start_frame=True, push_stop_frames=True,
                         settings=TTSSettings(model=None, voice=None, language=None), **kwargs)

    def can_generate_metrics(self) -> bool:
        return False

    async def run_tts(self, text: str, context_id: str):
        samples = int(RATE * max(0.4, len(text) / 14.0))
        tone = b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * 330 * i / RATE))) for i in range(480))
        for _ in range(samples // 480 + 1):
            yield TTSAudioRawFrame(tone, RATE, 1, context_id=context_id)
