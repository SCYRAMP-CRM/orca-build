"""Client for the one shared Parakeet Unified speech-to-text sidecar (item 167).

The sidecar is the unchanged item 170 `stt_server.mjs` (transcribe.cpp, GGUF Q8, CPU). It speaks a
small OpenAI-realtime style protocol on loopback: audio in as base64 16 kHz PCM16, one commit, one
transcript back. Every framework here, and Hugging Face, uses that same engine and that same server.
Audio and words are never written to a log.
"""

import asyncio
import base64
import json
import threading

from websockets.asyncio.client import connect as aconnect
from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect as sconnect


def _append(pcm: bytes) -> str:
    return json.dumps({"type": "input_audio_buffer.append", "audio": base64.b64encode(pcm).decode("ascii")})


COMMIT = json.dumps({"type": "input_audio_buffer.commit"})


class ParakeetClient:
    """Async, for Pipecat and LiveKit. One persistent connection, one utterance at a time."""

    def __init__(self, url: str):
        self.url = url
        self._ws = None
        self._lock = asyncio.Lock()

    async def _open(self):
        self._ws = await aconnect(self.url, max_size=None, open_timeout=10)
        await self._ws.recv()  # session.created

    async def transcribe(self, pcm: bytes) -> str:
        async with self._lock:
            for attempt in (0, 1):
                try:
                    if self._ws is None:
                        await self._open()
                    await self._ws.send(_append(pcm))
                    await self._ws.send(COMMIT)
                    while True:
                        event = json.loads(await self._ws.recv())
                        if event["type"] == "conversation.item.input_audio_transcription.completed":
                            return (event.get("transcript") or "").strip()
                        if event["type"] == "error":
                            raise RuntimeError(event["error"]["message"])
                except (ConnectionClosed, OSError):
                    self._ws = None
                    if attempt:
                        raise
            return ""


class ParakeetClientSync:
    """Blocking, for RealtimeSTT's transcription process (it runs the model in a worker)."""

    def __init__(self, url: str):
        self.url = url
        self._ws = None
        self._lock = threading.Lock()

    def _open(self):
        self._ws = sconnect(self.url, max_size=None, open_timeout=10)
        self._ws.recv()

    def transcribe(self, pcm: bytes) -> str:
        with self._lock:
            for attempt in (0, 1):
                try:
                    if self._ws is None:
                        self._open()
                    self._ws.send(_append(pcm))
                    self._ws.send(COMMIT)
                    while True:
                        event = json.loads(self._ws.recv())
                        if event["type"] == "conversation.item.input_audio_transcription.completed":
                            return (event.get("transcript") or "").strip()
                        if event["type"] == "error":
                            raise RuntimeError(event["error"]["message"])
                except (ConnectionClosed, OSError):
                    self._ws = None
                    if attempt:
                        raise
            return ""
