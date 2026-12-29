"""Talks to our local reply connectors (haiku_adapter.mjs, or codex_adapter.mjs) and streams the words as they arrive."""

import json
import os

import aiohttp


class ReplyRefused(RuntimeError):
    """The reply connector said, in plain words, why there is no answer (no subscription for this talk, a full one): to be said aloud.
    `cause` is the server's name for it (subscriptionUnreachable, subscriptionBlocked, subscriptionSignedOut, subscriptionLimit), or empty."""

    def __init__(self, words: str, cause: str = ""):
        super().__init__(words)
        self.cause = cause


async def stream(messages: list[dict], kind: str = "turn", model: str = "haiku"):
    url = os.environ.get("CODEX_URL") if model == "codex" else None
    body = {"model": "codex" if url else "claude-haiku-5-5", "stream": True, "messages": messages, "metadata": {"kind": kind}}
    headers = {"Authorization": f"Bearer {os.environ['ADAPTER_TOKEN']}"}
    timeout = aiohttp.ClientTimeout(total=70 if url else 50)
    async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as session:
        async with session.post((url or os.environ["ADAPTER_URL"]) + "/chat/completions", json=body, headers=headers) as reply:
            if reply.status == 409:
                try:
                    said = (await reply.json()).get("error") or {}
                except Exception:
                    said = {}
                raise ReplyRefused(str(said.get("message") or "")[:300] or "There is no Claude subscription for this talk.",
                                   str(said.get("cause") or ""))
            if reply.status != 200:
                raise RuntimeError(f"Haiku connector said {reply.status}")
            async for raw in reply.content:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data: ") or line == "data: [DONE]":
                    continue
                choices = json.loads(line[6:]).get("choices") or []
                text = choices[0].get("delta", {}).get("content") if choices else None
                if text:
                    yield text


async def complete(messages: list[dict], kind: str = "event", model: str = "haiku") -> str:
    return "".join([piece async for piece in stream(messages, kind, model)])


async def prepare(messages: list[dict]) -> None:
    """Tells the reply connector what the next reply will be told, while the person is still speaking, so that it can start the
    Claude process ahead. Only the connector that holds replies understands it; anything else (or an error) is just no head start."""
    if os.environ.get("VOICE_PREPARE", "1") == "0":
        return
    headers = {"Authorization": f"Bearer {os.environ['ADAPTER_TOKEN']}"}
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8), trust_env=False) as session:
            async with session.post(os.environ["ADAPTER_URL"] + "/prepare", json={"messages": messages}, headers=headers) as reply:
                await reply.read()
    except Exception:
        pass
