"""The voice service's side of the chat bridge (chat_bridge.mjs in the runner): the chats are read and written there, on this computer,
whether or not any page is open. Loopback only, one bearer token from the runner's environment."""

import asyncio
import os

import aiohttp


class BridgeError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def configured() -> bool:
    return bool(os.environ.get("BRIDGE_URL") and os.environ.get("BRIDGE_TOKEN"))


class PcBridge:
    def __init__(self, url: str | None = None, token: str | None = None):
        self.url = url or os.environ["BRIDGE_URL"]
        self.headers = {"Authorization": f"Bearer {token or os.environ['BRIDGE_TOKEN']}"}
        self.talk_id = ""
        self.seq = 0
        self.closed = False
        self.first: dict | None = None  # the chat as it was when the talk opened

    async def _post(self, path: str, body: dict, timeout: float = 30.0) -> dict:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=timeout), trust_env=False) as session:
            async with session.post(self.url + path, json=body, headers=self.headers) as reply:
                data = await reply.json(content_type=None)
                if reply.status != 200:
                    raise BridgeError(reply.status, str((data or {}).get("error", "refused")))
                return data

    async def open(self, key: str, title: str = "") -> dict:
        first = await self._post("/bridge/open", {"key": key, "title": title}, 60.0)
        self.talk_id, self.seq, self.first = first["talkId"], first["seq"], first.get("snapshot")
        self.current = first.get("current") or key
        return first

    async def list(self) -> dict:
        """The chats a talk may go to and the one it would start in; reads once, starts nothing."""
        return await self._post("/bridge/list", {})

    async def attach(self, key: str) -> dict:
        data = await self._post("/bridge/attach", {"talkId": self.talk_id, "key": key})
        self.seq = data["seq"]
        return data

    async def latest(self, wait_ms: int = 2000) -> dict | None:
        """The newest report when it changed since the last one, else None."""
        data = await self._post("/bridge/latest", {"talkId": self.talk_id, "since": self.seq, "waitMs": wait_ms}, wait_ms / 1000 + 15)
        if data["seq"] == self.seq:
            return None
        self.seq = data["seq"]
        return data

    async def command(self, command: dict) -> dict:
        """One command, once: a repeat of the same id after a lost answer gets the first answer back, never a second write."""
        last: Exception | None = None
        for attempt in range(3):
            try:
                return await self._post("/bridge/command", {"talkId": self.talk_id, "command": command}, 45.0)
            except BridgeError as error:
                if error.status in (409, 404):  # the talk is over: nothing to retry
                    return {"id": command.get("id"), "ok": False, "error": "The talk has ended."}
                last = error
            except (aiohttp.ClientError, asyncio.TimeoutError) as error:
                last = error
            await asyncio.sleep(0.5 * (attempt + 1))
        return {"id": command.get("id"), "ok": False, "error": "That did not go through."}

    async def recall(self, key: str, words: str, what: str = "", since: int = 0) -> dict:
        """What this talk's chat holds about `words`: {found: [{who, text, at}] best first, said: the owner's words in its calls}; with
        `what` "asked" or "open", their requests since `since` (ms) or the chat's open items. Raises when the talk is over or the chat
        is not this talk's."""
        return await self._post("/bridge/recall", {"talkId": self.talk_id, "key": key, "words": words, "what": what, "since": since}, 4.0)

    async def keep_lines(self, key: str, lines: list) -> int:
        """Hands lines of the call to the Orca server to keep with the chat; how many it keeps in all (0: an older server, nothing kept)."""
        return int((await self._post("/bridge/lines", {"talkId": self.talk_id, "key": key, "lines": lines}, 5.0)).get("kept") or 0)

    async def close(self):
        if self.closed or not self.talk_id:
            return
        self.closed = True
        try:
            await self._post("/bridge/close", {"talkId": self.talk_id}, 5.0)
        except Exception:
            pass
