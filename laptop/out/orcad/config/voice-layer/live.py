"""The one opening between the voice and any model (item 357, part 1).

One conversation stays open for the whole call: `open` gives it the instructions and the chat once, and each `turn` sends only what is
new. Nothing else in the voice may know which model answers: the connector behind ADAPTER_URL (the subscription through Orca, the Claude API
with a key, or a later one) offers the same /live/open, /turn, /note, /interrupt and /close.

  await live.open(system, first)       starts it (safe to call early; a second call starts a new one)
  live.turn(message)                   async iterator of the answer's words; a new turn stops the one before it
  await live.event(text)               told to the conversation, not answered
  await live.interrupt(heard)          the answer stops; `heard` is what was really spoken of it, or empty
  await live.close()
  live.stats()                         numbers only, one entry per answer

If the conversation is lost (the connector says `not_open`: the server restarted, the subscription moved), it is opened again from the same
instructions, the first text and the last turns, and the question is asked once more, but only if no word of that answer has come yet.
Nothing is written to disk and no word is logged: the turns are kept in memory for the call only.
"""

import asyncio
import json
import os
import time

import aiohttp

from haiku import ReplyRefused

KEEP_TURNS = 40
ENTRY_CAP = 4000
STATS_KEEP = 200

HEARD_LINE = '(They heard only this of your last answer: "{heard}")'
NOTHING_LINE = "(They heard nothing of your last answer; forget that answer. What they said before still stands.)"
CUT_LINE = "(Your last answer was cut short by what follows.)"


class LiveUnavailable(RuntimeError):
    """The connector does not offer an open conversation (an older one, or the server does not know it): the caller uses the old way."""


class LiveError(RuntimeError):
    """The answer could not be had (a fault, not a refusal meant to be heard)."""


class Interrupted(Exception):
    """The answer was stopped from outside (`interrupt`, or a newer `turn`): what came is not a whole answer and must not be acted on."""


class _NotOpen(Exception):
    pass


class _Turn:
    def __init__(self, text: str):
        self.text = text
        self.answer = ""
        self.response = None
        self.cut = False
        self.posted = False     # the question was posted (the connector may be working on it before it sends a head)
        self.sent = False       # the connector took the question (its head came)
        self.finished = False   # the answer came to its end
        self.told = False       # the connector was told to stop it
        self.heard: str | None = None   # what the owner heard of it, once said
        self.entry = {"asked": time.monotonic(), "first": None, "last": None, "error": None}


class Live:
    def __init__(self, url: str | None = None, token: str | None = None):
        self._url = url
        self._token = token
        self._http: aiohttp.ClientSession | None = None
        self._system = ""
        self._model: str | None = None        # the model asked for at the start, and after a change the one chosen last
        self._first = ""
        self._opened = False
        self._epoch = 0                       # counts the times the conversation was opened, so that two callers open it once
        self._opening = asyncio.Lock()
        self._active: _Turn | None = None
        self._line = ""                       # one line put before the next message: what was heard of the last answer
        self._after_cut: asyncio.Future | None = None   # the connector's interrupt, which the next message waits for
        self._turns: list[tuple[str, str]] = []
        self._stats: list[dict] = []

    # --- plumbing -------------------------------------------------------------------------------------------------------------

    def _base(self) -> str:
        return (self._url or os.environ["ADAPTER_URL"]).rstrip("/")

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self._token or os.environ['ADAPTER_TOKEN']}"}

    def _session(self) -> aiohttp.ClientSession:
        if self._http is None or self._http.closed:
            # One connection kept for the call: no new handshake for each turn. The environment's proxies are never used.
            self._http = aiohttp.ClientSession(trust_env=False, timeout=aiohttp.ClientTimeout(total=None, sock_read=50, sock_connect=5))
        return self._http

    async def _post(self, action: str, body: dict, total: float = 30) -> dict:
        async with self._session().post(f"{self._base()}/live/{action}", json=body, headers=self._headers(),
                                        timeout=aiohttp.ClientTimeout(total=total)) as reply:
            data = await self._json(reply)
            return self._checked(reply.status, data)

    @staticmethod
    async def _json(reply) -> dict:
        try:
            return await reply.json(content_type=None)
        except Exception:
            return {}

    @staticmethod
    def _checked(status: int, data: dict) -> dict:
        if status == 200:
            return data
        error = (data or {}).get("error") or {}
        words = str(error.get("message") or "")[:300]
        if status == 409:
            if error.get("code") == "not_open":
                raise _NotOpen()
            raise ReplyRefused(words or "There is no Claude subscription for this talk.", str(error.get("cause") or ""))
        if status in (404, 502, 503):
            raise LiveUnavailable(f"connector said {status}")
        raise LiveError(f"connector said {status}")

    # --- the call's conversation ----------------------------------------------------------------------------------------------

    async def open(self, system: str, first, model: str | None = None) -> None:
        await self._stop_active()
        async with self._opening:
            await self._finish_cut()
            self._system, self._first, self._model = system, first, model
            self._turns, self._line = [], ""
            await self._send_open(await self._first_text())

    async def _send_open(self, first: str) -> None:
        try:
            await self._post("open", {"system": self._system, "first": first, **({"model": self._model} if self._model else {})})
        except (aiohttp.ClientError, asyncio.TimeoutError) as error:
            raise LiveUnavailable(type(error).__name__) from None
        except _NotOpen:
            raise LiveError("the conversation could not be opened") from None
        self._opened = True
        self._epoch += 1

    async def _first_text(self) -> str:
        """The chat as it is now: `first` may be a function (sync or async), so that a conversation opened again gets the chat as it is
        then, not as it was at the start."""
        first = self._first() if callable(self._first) else self._first
        if asyncio.iscoroutine(first) or isinstance(first, asyncio.Future):
            first = await first
        return str(first or "")

    async def _history_text(self) -> str:
        names = {"owner": "Owner", "you": "You", "note": "Told"}
        lines = [f"{names[who]}: {text}" for who, text in self._turns]
        return await self._first_text() + ("\n\nThe call so far, oldest first:\n" + "\n".join(lines) if lines else "")

    async def _reopen(self, seen: int) -> None:
        """Opens the conversation again from what is kept, unless somebody else did it since `seen`."""
        async with self._opening:
            if self._epoch != seen:
                return
            await self._send_open(await self._history_text())

    def _remember(self, who: str, text: str) -> None:
        if text.strip():
            if len(text) > ENTRY_CAP:     # the start holds the newest news, the end the owner's words: the middle goes
                text = f"{text[:ENTRY_CAP // 2]}\n[...]\n{text[-ENTRY_CAP // 2:]}"
            self._turns.append((who, text))
            del self._turns[:-KEEP_TURNS]

    # --- one answer at a time -------------------------------------------------------------------------------------------------

    async def turn(self, message: str):
        await self._stop_active()
        await self._finish_cut()
        turn = _Turn(self._composed(message))
        self._active = turn
        try:
            retried = False
            while True:
                seen = self._epoch
                try:
                    async for piece in self._words(turn):
                        if turn.entry["first"] is None:
                            turn.entry["first"] = time.monotonic()
                        turn.answer += piece
                        yield piece
                    break
                except _NotOpen:
                    if turn.answer or retried:
                        raise LiveError("the conversation was lost") from None
                    retried = True
                    await self._reopen(seen)
            if turn.cut:
                raise Interrupted()
            turn.entry["last"] = time.monotonic()
            turn.finished = True
        except BaseException as error:
            turn.cut = True
            turn.entry["error"] = type(error).__name__
            raise
        finally:
            if self._active is turn:
                self._active = None
            # The owner's words were given to the conversation (an asked-again turn is only kept once); its answer is kept only when it
            # came to its end, otherwise `interrupt` says how much of it was heard.
            self._remember("owner", message)
            if turn.finished:
                self._remember("you", turn.answer if turn.heard is None else turn.heard)
            else:
                self._cut(turn)
                if turn.heard:
                    self._remember("you", turn.heard)
                if not self._line:
                    self._line = CUT_LINE
            self._note_stats(turn.entry)

    def _composed(self, message: str) -> str:
        line, self._line = self._line, ""
        return f"{line}\n{message}" if line else message

    async def _words(self, turn: _Turn):
        turn.posted = True
        reply = await self._session().post(f"{self._base()}/live/turn", json={"text": turn.text}, headers=self._headers(),
                                           timeout=aiohttp.ClientTimeout(total=None, sock_read=50, sock_connect=5))
        turn.response = reply
        try:
            if reply.status != 200:
                self._checked(reply.status, await self._json(reply))
            turn.sent = True
            async for raw in reply.content:
                if turn.cut:
                    return
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data: ") or line == "data: [DONE]":
                    continue
                choices = json.loads(line[6:]).get("choices") or []
                text = choices[0].get("delta", {}).get("content") if choices else None
                if text:
                    yield text
        except (aiohttp.ClientError, asyncio.TimeoutError) as error:
            if not turn.cut:
                raise LiveError(type(error).__name__) from None
        finally:
            reply.release()

    def _cut(self, turn: _Turn) -> None:
        """Stops reading an answer and tells the connector, once. The next message waits for the connector's word, so that the old answer
        can never meet the new question."""
        turn.cut = True
        if turn.response is not None:
            turn.response.close()
        if (turn.sent or turn.posted) and not turn.finished and not turn.told:       # also before the head: the connector sends it with the first word
            turn.told = True
            before = self._after_cut
            self._after_cut = asyncio.ensure_future(self._tell_cut(before))

    async def _tell_cut(self, before) -> None:
        if before is not None:
            await asyncio.shield(before)
        try:
            await self._post("interrupt", {}, total=10)
        except Exception:
            pass

    async def _finish_cut(self) -> None:
        pending = self._after_cut
        if pending is not None:
            await asyncio.shield(pending)
            if self._after_cut is pending:
                self._after_cut = None

    async def _stop_active(self) -> None:
        turn = self._active
        if turn is not None and not turn.finished:
            self._cut(turn)

    def heard_only(self, heard: str = "") -> None:
        """Says what the owner really heard of the last answer, without stopping it (the voice was cut, the answer may still be being
        written and is allowed to end). The next message carries one line saying so, and the conversation keeps only the heard words."""
        heard = (heard or "").strip()
        self._line = HEARD_LINE.format(heard=heard) if heard else NOTHING_LINE
        turn = self._active
        if turn is not None and not turn.finished:
            turn.heard = heard
        else:
            self._replace_last_answer(heard)

    async def interrupt(self, heard: str = "") -> None:
        """The answer stops now (its stream ends with `Interrupted`). `heard` is what was really spoken of it, or empty."""
        self.heard_only(heard)
        await self._stop_active()
        await self._finish_cut()

    def _replace_last_answer(self, heard: str) -> None:
        """What the owner heard of the last answer is what the conversation keeps of it. A cut turn that is still ending keeps its owner
        entry after this, so the heard words are added in order when the turn's end comes (see `turn`)."""
        if self._turns and self._turns[-1][0] == "you":
            self._turns.pop()
        if heard:
            self._remember("you", heard)

    async def restart(self) -> None:
        """The answer did not begin in time: the conversation is opened again from what is kept (the chat as it is now and the last
        turns), without the question that got no answer, which the caller asks again."""
        await self._stop_active()
        await self._finish_cut()
        if self._turns and self._turns[-1][0] == "owner":
            self._turns.pop()
        self._line = ""
        await self._reopen(self._epoch)

    async def set_model(self, model: str) -> dict:
        """The model for the next answer, in the same conversation. Gives {"model": the one now in force, "changed": bool}; a switch
        that failed keeps the old one and says so. A conversation that is not open yet is told the model when it opens."""
        try:
            done = await self._post("model", {"model": model}, total=10)
            if done.get("changed"):
                self._model = model  # a conversation opened again starts on it
            return done
        except _NotOpen:
            raise LiveError("the conversation is not open") from None

    async def event(self, text: str) -> None:
        """Something the conversation should know (a job finished); it is not answered."""
        if not text.strip():
            return
        await self._finish_cut()
        self._remember("note", text)
        seen = self._epoch
        try:
            await self._post("note", {"text": text}, total=10)
        except _NotOpen:
            # Opened again from what is kept, which already holds this note.
            await self._reopen(seen)

    async def let_go(self) -> None:
        """Leaves the connector's conversation as it is, for the call that took this one over: only this side's connection is closed."""
        self._opened = False
        if self._http is not None:
            await self._http.close()
            self._http = None

    async def close(self) -> None:
        await self._stop_active()
        try:
            await self._finish_cut()
        except Exception:
            pass
        was_open, self._opened = self._opened, False
        self._turns, self._line = [], ""
        try:
            if was_open:
                await self._post("close", {}, total=10)
        except Exception:
            pass
        if self._http is not None:
            await self._http.close()
            self._http = None

    def mark_lost(self) -> None:
        """The connector refused an answer: the conversation is not there any more. What was said is kept, for `reopen`."""
        self._opened = False

    async def reopen(self) -> None:
        """Opens a lost conversation again from the instructions, the chat as it is now and the last turns."""
        await self._reopen(self._epoch)

    @property
    def is_open(self) -> bool:
        return self._opened

    def _note_stats(self, entry: dict) -> None:
        self._stats.append(entry)
        del self._stats[:-STATS_KEEP]

    def stats(self) -> list[dict]:
        """One entry per answer: when it was asked, when the first and the last words came (seconds on one clock), and the kind of
        error, if any. Numbers and a class name only."""
        return [dict(entry) for entry in self._stats]
