"""The voice layer's own logic, with no audio or network in it, so it can be tested on its own.

It keeps the list of tasks handed to the chat below, decides what a spoken answer means for a waiting
permission request (fixed rules, never the model), and holds what should be said by itself until the floor
is free. The bot feeds it events and carries out what it returns:

    ("command", {...})   the page must do something in the chat below (send, stop, approve ...)
    ("say", text)        speak this now (the answer to what was just said)
    ("summarize", item)  ask Haiku for the one or two sentences, then call item_ready()
    ("interrupt",)       stop the voice
"""

import hashlib
import json
import re
import time
import uuid
from datetime import datetime

import chats as chatlib
import hold
import rules

QUIET_SECS = 1.5          # silence before the voice speaks up by itself
ANSWER_SECS = 30.0        # a yes must start within this after the question ends
CANCEL_SECS = 2.0         # "no" or a tap cancels an approval in this time
FIRST_NOTE_SECS = 60.0    # first progress note
NEXT_NOTE_SECS = 180.0    # later notes at most this often, and only when something changed
RANK = {"approval": 0, "question": 1, "notice": 1, "failed": 2, "result": 3, "progress": 4}
KIND_WORDS = {"command": "run this command", "file-change": "change this file", "file-read": "read this file"}
FALLBACK_RESULT = "The chat has finished. The answer is on screen."
CHECKING = re.compile(r"get back to you|i'?ll (check|look|ask)|checking (that|it|on)|passing (that|it) on|let me (check|ask)", re.I)


def digest(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:16]


def short(text: str, limit: int = 70) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


class Brain(hold.Holding):
    def __init__(self, saved: dict | None = None, now=time.monotonic, wall=time.time):
        saved = saved or {}
        self.now, self.wall = now, wall
        self.tasks: list[dict] = saved.get("tasks", [])
        self.records: list[dict] = saved.get("records", [])
        self.lines: list[dict] = saved.get("lines", [])
        self.notes_off: bool = saved.get("notes_off", False)
        # a request still waiting when the last call closed is asked again in this one
        self.seen_requests: dict = {k: v for k, v in saved.get("seen_requests", {}).items() if v != "waiting"}
        self.snapshot: dict = {}
        self.queue: list[dict] = []
        self.speaking: dict | None = None      # the queued item being played now
        self.asked: dict | None = None         # the one question the voice has put to the owner
        self.approving: dict | None = None     # inside the cancel window
        self.sent: dict = {}                   # command id -> what it was
        self.user_speaking = False
        self.reply_pending = False
        self.bot_speaking = False
        self.bot_started_at = 0.0
        self.last_activity = now()
        self.user_turns = 0
        self.first_state = True
        self.heard = ""                        # words synthesised since the voice last fell silent
        self.left: set[str] = set()            # requests left on screen: not asked again
        self.key = ""                          # the chat this brain belongs to; every command names it
        self.seen_runs: dict[str, str] = {}    # runs nobody here handed down: id -> last status
        self.paused = False                    # item 352: "stop listening" - the voice is silent and deaf except to three commands
        self.reply_mark: str | None = None     # the chat's last reply when the pause began (or was first seen)
        self.init_holding(saved)               # the gate every request to the chat passes (hold.py)

    # ------------------------------------------------------------------ saving and the panel
    def dump(self) -> dict:
        return {"tasks": self.tasks[-40:], "records": self.records[-40:], "lines": self.lines[-200:],
                "notes_off": self.notes_off, "seen_requests": dict(list(self.seen_requests.items())[-60:]),
                "unsent": self.unsent[-hold.KEEP_UNSENT:]}

    def line(self, who: str, text: str) -> dict | None:
        text = " ".join((text or "").split())
        if text:
            line = {"who": who, "text": text, "at": self.wall()}
            self.lines.append(line)
            del self.lines[:-200]
            return line
        return None

    def panel(self) -> dict:
        tasks = [{"n": t["n"], "title": short(t["text"]), "state": t["state"], "since": t["at"], "ended": t.get("ended"),
                  "told": t.get("told", False)} for t in self.tasks[-6:]]
        status = ("paused" if self.paused else "speaking" if self.bot_speaking else "listening" if self.user_speaking else
                  "thinking" if self.reply_pending else "ready")
        return {"status": status, "tasks": tasks, "records": self.records[-6:], "lines": self.lines[-30:],
                "cancel": bool(self.approving), "asked": self.asked["prompt"] if self.asked else None,
                "waitingToSay": len([q for q in self.queue if q["text"]]), "notesOff": self.notes_off,
                "paused": self.paused, "holding": "message" if self.dictation else "request" if self.held else None}

    # ------------------------------------------------------------------ small helpers
    def command(self, op: str, **fields) -> tuple:
        cid = fields.pop("id", None) or f"voice-{uuid.uuid4().hex}"
        # A command is for one chat only: the bridge refuses it anywhere else.
        fields.setdefault("chatKey", self.key)
        self.sent[cid] = {"op": op, **fields}
        return ("command", {"id": cid, "op": op, **fields})

    def active_run(self) -> dict | None:
        runs = [r for r in self.snapshot.get("runs", []) if r["status"] in ("running", "waiting", "starting", "preparing")]
        return runs[-1] if runs else None

    def open_tasks(self) -> list[dict]:
        return [t for t in self.tasks if t["state"] in ("sending", "queued", "running", "needs you")]

    def approval(self, rid: str) -> dict | None:
        return next((a for a in self.snapshot.get("approvals", []) if a["id"] == rid), None)

    def question(self, rid: str) -> dict | None:
        return next((q for q in self.snapshot.get("questions", []) if q["id"] == rid), None)

    def record(self, what: str, answer: str, by: str, words: str = ""):
        self.records.append({"what": short(what, 140), "answer": answer, "by": by, "words": words, "at": self.wall()})
        del self.records[:-40]

    def enqueue(self, kind: str, **fields) -> dict:
        item = {"id": uuid.uuid4().hex, "kind": kind, "text": None, "at": self.now(), "tries": 0, "tasks": [], **fields}
        self.queue.append(item)
        return item

    def drop(self, **match):
        self.queue = [q for q in self.queue if not all(q.get(k) == v for k, v in match.items())]

    # ------------------------------------------------------------------ the chat below
    def on_state(self, snapshot: dict) -> list:
        out = []
        self.snapshot = snapshot
        opening, self.first_state = self.first_state, False
        if self.paused and self.reply_mark is None:
            self.reply_mark = digest(snapshot.get("lastReply") or "")
        runs = {r.get("messageId"): r for r in snapshot.get("runs", [])}
        by_id = {r["id"]: r for r in snapshot.get("runs", [])}
        for task in self.tasks:
            if task["state"] in ("completed", "failed", "cancelled"):
                if opening and task["state"] != "cancelled" and not task.get("told"):
                    out.append(self._ended(task, task.get("result", ""), task["state"], missed=True))
                continue
            run = runs.get(task["id"]) or by_id.get(task.get("run_id"))
            if not run:
                continue
            task["run_id"] = run["id"]
            status = run["status"]
            if status in ("queued", "preparing", "starting"):
                task["state"] = "queued"
            elif status == "running" or (status == "completed" and snapshot.get("background")):
                task["state"] = "running"
            elif status == "waiting":
                task["state"] = "needs you"
            elif status in ("completed", "failed"):
                result = run.get("result") or "" if status == "completed" else run.get("error") or ""
                task.update(state=status, ended=self.wall(), result=result[:6000])
                self.drop(kind="progress")
                out.append(self._ended(task, result, status, missed=opening))
            else:  # interrupted, cancelled, rolled back
                task.update(state="cancelled", ended=self.wall(), told=True)
                self.drop(kind="progress")
        out.extend(self._requests(snapshot))
        out.extend(self._other_runs(snapshot, opening))
        return [o for o in out if o]

    def _other_runs(self, snapshot: dict, opening: bool) -> list:
        """Work in this chat that nobody handed down here (typed on screen, or running when the owner arrived):
        when it finishes it is told in a short summary, like a task."""
        ours = {t["id"] for t in self.tasks} | {t.get("run_id") for t in self.tasks}
        out = []
        for run in snapshot.get("runs", []):
            rid, status = run["id"], run["status"]
            if rid in ours or run.get("messageId") in ours:
                continue
            before = self.seen_runs.get(rid)
            self.seen_runs[rid] = status
            busy = ("queued", "preparing", "starting", "running", "waiting")
            if before in busy and status in ("completed", "failed") and not opening:
                task = {"n": -1, "text": "the work in this chat", "run_id": rid, "turns": self.user_turns}
                result = run.get("result") or "" if status == "completed" else run.get("error") or ""
                out.append(self._ended(task, result, status, missed=False))
        for rid in list(self.seen_runs)[:-60]:
            del self.seen_runs[rid]
        return out

    def _ended(self, task: dict, result: str, state: str, missed: bool):
        # two tasks that shared one run (a correction) are settled by one announcement
        for item in self.queue:
            if item["kind"] in ("result", "failed") and item.get("run") and item.get("run") == task.get("run_id"):
                item["tasks"].append(task["n"])
                return None
        item = self.enqueue("failed" if state == "failed" else "result", run=task.get("run_id"), title=task["text"],
                            result=(result or "")[:4000], missed=missed, turns=task.get("turns", 0))
        item["tasks"] = [task["n"]]
        item["held"] = self.paused  # told during a pause: offered after it, never spoken unasked
        return ("summarize", item)

    def _requests(self, snapshot: dict) -> list:
        approvals = {a["id"]: a for a in snapshot.get("approvals", [])}
        questions = {q["id"]: q for q in snapshot.get("questions", [])}
        live = set(approvals) | set(questions)
        # anything answered on screen (or gone) is forgotten: a later yes cannot reach it
        for rid in list(self.seen_requests):
            if rid not in live and self.seen_requests[rid] == "waiting":
                self.seen_requests[rid] = "gone"
                what = next((q.get("what", "") for q in self.queue if q.get("request") == rid), "") or \
                    (self.asked or {}).get("what", "")
                # A request gets a new revision while an answer is applied: that is not a second answer.
                item = rid.split("#")[0]
                ours = any(v == "answered" and k.split("#")[0] == item for k, v in self.seen_requests.items())
                if what and not ours:
                    self.record(what, "answered or withdrawn", "screen")
        self.queue = [q for q in self.queue if not q.get("request") or q["request"] in live]
        if self.asked and self.asked.get("request") and self.asked["request"] not in live:
            self.asked = None
        if self.approving and self.approving["request"] not in live:
            self.approving = None
        # A request the voice answered stays listed until the chat applies it: it is not asked again.
        for rid, a in approvals.items():
            stamp = digest(a)
            if self.asked and self.asked.get("request") == rid and self.asked["digest"] != stamp:
                self.asked = None
                self.seen_requests.pop(rid, None)
            if self.approving and self.approving["request"] == rid and self.approving["digest"] != stamp:
                self.approving = None
                self.seen_requests.pop(rid, None)
            queued = next((q for q in self.queue if q.get("request") == rid), None)
            if queued and queued["digest"] != stamp:
                self.queue.remove(queued)
                self.seen_requests.pop(rid, None)
            if self.seen_requests.get(rid) not in ("waiting", "answered") and rid not in self.left:
                self.seen_requests[rid] = "waiting"
                self.queue = [q for q in self.queue if q.get("request") != rid]  # never twice (a question cut by a pause comes back)
                self._queue_approval(a)
        for rid, q in questions.items():
            if self.seen_requests.get(rid) not in ("waiting", "answered") and rid not in self.left:
                self.seen_requests[rid] = "waiting"
                self.queue = [q for q in self.queue if q.get("request") != rid]
                self._queue_question(q)
        return []

    def _queue_approval(self, a: dict):
        spoken = None
        if a.get("answerable", True) and not a.get("screenOnly") and a.get("kind") in KIND_WORDS:
            spoken = rules.speakable(a.get("detail") or "")
        detail = a.get("detail") or a.get("reason") or a.get("kind", "something")
        if spoken:
            text = f"The chat is asking for permission to {KIND_WORDS[a['kind']]}: {spoken}. What do you say?"
        else:
            what = KIND_WORDS.get(a.get("kind"), "do something")
            text = (f"The chat is asking for permission to {what.replace('this', 'a') }, and it is not one I can read out in full. "
                    "It is on screen. Please tap your answer there, or say no to refuse.")
        item = self.enqueue("approval", request=a["id"], digest=digest(a), voice_allow=bool(spoken), what=detail)
        item["text"] = text

    def _queue_question(self, q: dict):
        first = (q.get("questions") or [{}])[0]
        labels = [o.get("label", "") for o in first.get("options", [])]
        simple = len(q.get("questions", [])) == 1 and not first.get("multiSelect") and 0 < len(labels) <= 5 \
            and q.get("answerable", True)
        text = f"The chat has a question: {short(first.get('question', ''), 220)}"
        if simple:
            text += " The choices are: " + "; ".join(f"{i + 1}, {short(l, 60)}" for i, l in enumerate(labels)) + "."
        else:
            text += " Please answer it on screen."
        item = self.enqueue("question", request=q["id"], digest=digest(q), simple=simple, what=first.get("question", ""))
        item["text"] = text

    def on_command_result(self, cid: str, ok: bool, error: str = "", message_id: str = "") -> list:
        what = self.sent.pop(cid, None)
        if not what or ok:
            if what and what["op"] == "send":
                task = next((t for t in self.tasks if t["id"] == cid), None)
                if task:
                    # The chat names the message itself; its runs are matched by that name from here on.
                    task["id"] = message_id or cid
                    if task["state"] == "sending":
                        task["state"] = "queued"
            return []
        if what["op"] == "send":
            task = next((t for t in self.tasks if t["id"] == cid), None)
            if task:
                task.update(state="failed", told=True, ended=self.wall(), result=error)
            item = self.enqueue("notice")
            item["text"] = "Sorry, I couldn't send that to the chat. Nothing is being done on it."
        else:
            item = self.enqueue("notice")
            item["text"] = "Sorry, that didn't go through. Please check the screen."
        return []

    # ------------------------------------------------------------------ the floor
    def user_started(self):
        self.user_speaking = True
        self.last_activity = self.now()

    def user_stopped(self):
        self.user_speaking = False
        self.last_activity = self.now()
        if not self.vad_seen:   # no voice detection in this call (a test): the end of the turn is the end of the speech
            self.speech_end_at = max(self.speech_end_at, self.now())

    def bot_started(self):
        self.bot_speaking = True
        self.bot_started_at = self.now()

    def tts_text(self, text: str):
        """Words handed to the voice. A question only counts as asked once its own last words have played."""
        self.heard = (self.heard + " " + (text or ""))[-2000:]

    def _asked_in_full(self) -> bool:
        tail = " ".join(rules.words(self.asked["prompt"])[-4:])
        return not self.heard or tail in rules.normal(self.heard)

    def bot_stopped(self, interrupted: bool = False):
        was, self.bot_speaking = self.bot_speaking, False
        self.last_activity = self.now()
        item, self.speaking = self.speaking, None
        if self.asked and self.asked.get("ended") is None and was and not interrupted and not self.user_speaking \
                and self._asked_in_full():
            self.asked["ended"] = self.now()
        self.heard = ""
        if self.approving and self.approving.get("deadline") is None:
            self.approving["deadline"] = self.now() + CANCEL_SECS
        if not item:
            return
        heard_start = self.now() - self.bot_started_at >= min(8.0, len(item["text"].split(".")[0]) / 14.0)
        if interrupted and not heard_start:
            item["tries"] += 1
            if item["tries"] < 2:
                self.queue.insert(0, item)
                if self.asked and self.asked.get("item") == item["id"]:
                    self.asked = None
                return
        self._told(item)
        if interrupted and self.asked and self.asked.get("item") == item["id"]:
            self.asked = None  # a question talked over was not asked

    def _told(self, item: dict):
        for task in self.tasks:
            if task["n"] in item.get("tasks", []):
                task["told"] = True

    # ------------------------------------------------------------------ speaking up
    def item_ready(self, item: dict, text: str | None):
        text = " ".join((text or "").split()) or FALLBACK_RESULT
        item["text"] = text

    def tick(self) -> list:
        out = self.gate_tick()
        now = self.now()
        if self.approving and self.approving.get("deadline") is None and now - self.approving["at"] > 8:
            self.approving["deadline"] = now + CANCEL_SECS
        if self.approving and self.approving.get("deadline") and now >= self.approving["deadline"] and not self.user_speaking:
            pending, self.approving = self.approving, None
            current = self.approval(pending["request"])
            if current and digest(current) == pending["digest"]:
                out.append(self.command("approve", requestId=pending["request"], decision="accept"))
                self.record(pending["what"], "approved", "voice", pending["words"])
                self.seen_requests[pending["request"]] = "answered"
            else:
                self.record(pending["what"], "not approved: the request changed", "voice", pending["words"])
        if not self.paused:
            self._progress_notes(now)
        if self.asked and self.asked.get("ended") and now - self.asked["ended"] > ANSWER_SECS and not self.user_speaking \
                and not self.reply_pending:
            if self.asked.get("request"):
                self.left.add(self.asked["request"])
            if self.asked.get("kind") == "offer":
                self._settle_offer(False)
            self.asked = None  # silence is never yes: it stays waiting
        return out

    def _progress_notes(self, now: float):
        if self.notes_off or any(q["kind"] == "progress" for q in self.queue):
            return
        for task in self.open_tasks():
            if task["state"] != "running":
                continue
            run = next((r for r in self.snapshot.get("runs", []) if r["id"] == task.get("run_id")), None)
            activity = short((run or {}).get("activity", ""), 90)
            started = task.setdefault("running_at", now)
            last = task.get("noted_at")
            due = (last is None and now - started >= FIRST_NOTE_SECS) or \
                  (last is not None and now - last >= NEXT_NOTE_SECS and activity != task.get("noted_activity"))
            if not due:
                continue
            task["noted_at"], task["noted_activity"] = now, activity
            item = self.enqueue("progress")
            item["text"] = f"Still on it. Current step: {activity.rstrip('.')}." if activity else "Still on it. I'll tell you when it's done."
            return

    def floor_free(self) -> bool:
        if self.user_speaking or self.vad_speaking or self.reply_pending or self.bot_speaking or self.approving or self.speaking \
                or self.held or self.dictation:
            return False
        if self.asked and (self.asked.get("ended") is None or self.now() - self.asked["ended"] <= ANSWER_SECS):
            return False
        return self.now() - self.last_activity >= QUIET_SECS

    def next_to_say(self) -> str | None:
        """The next thing to say by itself, only when nobody is talking. Re-checked right before speaking."""
        if self.paused or not self.floor_free():
            return None
        ready = [q for q in self.queue if q["text"] and not q.get("held")]
        for q in list(ready):
            mine = [t for t in self.tasks if t["n"] in q["tasks"]]
            if q["kind"] in ("result", "failed") and mine and all(t["state"] == "cancelled" for t in mine):
                self.queue.remove(q)
                ready.remove(q)
        if not ready:
            return None
        ready.sort(key=lambda q: (RANK[q["kind"]], q["at"]))
        item = dict(ready[0])
        self.queue.remove(ready[0])
        text = item["text"]
        if item["kind"] in ("result", "failed"):
            others = [q for q in ready[1:] if q["kind"] in ("result", "failed")]
            if others:
                text += " Also, " + others[0]["text"]
                item["tasks"] = item["tasks"] + others[0]["tasks"]
                self.queue.remove(others[0])
                if len(others) > 1:
                    text += f" And {len(others) - 1} more on screen."
            if item.get("missed"):
                text = "While you were away: " + text
            elif self.user_turns > item.get("turns", 0) + 0:
                text = "By the way. " + text
            item["text"] = text
        self.speaking = item
        if item["kind"] in ("approval", "question"):
            asks = item.get("asks", 0)
            self.asked = {"kind": item["kind"], "request": item["request"], "digest": item["digest"], "item": item["id"],
                          "ended": None, "asks": asks, "voice_allow": item.get("voice_allow", False),
                          "simple": item.get("simple", False), "what": item.get("what", ""), "prompt": text, "source": item}
        self.line("voice", text)
        return text

    # ------------------------------------------------------------------ what the owner said
    def on_user_turn(self, text: str, started_at: float) -> list | None:
        """Returns what to do when fixed rules settle it, or None to let Haiku answer."""
        if self.paused:
            return []  # nothing heard in a pause is kept or acted on (the layer drops it before it gets here)
        self.user_turns += 1
        self.last_activity = self.now()
        mine = self.line("you", text)
        for handler in (self._cancel_window, self._dictation, self._navigate, self._answer_asked, self._unprompted):
            out = handler(text, started_at)
            if out is not None:
                for o in out:
                    if o[0] == "say":
                        self.line("voice", o[1])
                return out
        if mine:
            self.open_lines.append(mine)   # goes to the model; joined with what is said next if a request still waits
        return None

    # ------------------------------------------------------------------ moving, updates, reading a reply in full
    def directory(self) -> list[dict]:
        return [c for c in self.snapshot.get("chats", []) if isinstance(c, dict) and c.get("key")]

    def here(self) -> dict | None:
        return next((c for c in self.directory() if c.get("key") == self.key), None)

    def leave(self):
        """The talk goes to another chat. Nothing asked or waiting here can be answered from there."""
        self.asked = None
        self.approving = None
        self.queue = []
        self.speaking = None
        self.reply_pending = False
        self.snapshot = {}
        self.first_state = True
        self.heard = ""
        # A request still waiting is asked again on return, as after a restart; nothing said since can answer it.
        self.seen_requests = {k: v for k, v in self.seen_requests.items() if v != "waiting"}
        self.left.clear()

    def _go(self, chat: dict) -> list:
        if chat.get("key") == self.key:
            return [("say", f"You are already in {chatlib.spoken_label(chat)}.")]
        # Cancelled, not answered: a yes said after this cannot reach what was asked in this chat.
        self.asked = None
        self.approving = None
        self.line("note", f"Moving to {chat.get('label') or chat.get('title')}")
        return [("move", chat["key"], chatlib.spoken_label(chat))]

    def _navigate(self, text: str, started_at: float):
        asked = self.asked
        if asked and asked.get("kind") == "which":
            options = asked["options"]
            if chatlib.is_cancel(text):
                self.asked = None
                return [("say", "Okay, staying here.")]
            found, hits = chatlib.pick_from(text, options)
            if found == chatlib.ONE:
                self.asked = None
                return self._go(hits[0])
            target = chatlib.move_target(text)
            if target is None and found == chatlib.NONE:
                # not an answer: a different request, which is dealt with as usual
                self.asked = None
                return None
            if found == chatlib.MANY:
                self.asked = None
                return [("say", "That is still more than one. Please choose on the screen.")]
            self.asked = None
            return None
        if chatlib.is_overview(text):
            return [("say", self.overview())]
        if chatlib.is_read_all(text):
            full = chatlib.speech_text(self.snapshot.get("fullReply") or self.snapshot.get("lastReply") or "")
            return [("say", full or "There is no reply in this chat to read yet.")]
        target = chatlib.move_target(text)
        if target is None:
            return None
        found, hits = chatlib.match(target, self.directory(), self.here())
        if found == chatlib.ONE:
            return self._go(hits[0])
        if found == chatlib.MANY:
            if len(hits) > 4:
                return [("say", "That fits several chats. Please say more of the name.")]
            labels = [chatlib.spoken_label(c) for c in hits]
            if len(set(labels)) < len(labels):
                # the same name in two agents: said with the agent first
                labels = [chatlib.spoken_label(c, with_agent=True) for c in hits]
            if len(set(labels)) < len(labels):
                return [("say", "More than one chat has that name. Please choose on the screen.")]
            question = "Which one: " + ", or ".join(labels) + "?"
            self.asked = {"kind": "which", "options": hits, "ended": None, "prompt": question}
            return [("say", question)]
        if chatlib.looks_like_a_chat(target):
            return [("say", "I can't find a chat with that name.")]
        return None

    def go_by_tap(self, chat: dict) -> list:
        """The owner tapped a chat in the list: the same move as saying it."""
        return self._go(chat)

    def overview(self) -> str:
        run = self.active_run()
        waiting = len(self.snapshot.get("approvals", [])) + len(self.snapshot.get("questions", []))
        return chatlib.overview(self.here() or {"key": self.key, "label": self.snapshot.get("title") or "This chat",
                                                "state": "working" if run else "idle"},
                                short((run or {}).get("activity", ""), 90), waiting, self.directory())

    def _cancel_window(self, text: str, started_at: float):
        if not self.approving:
            return None
        pending = self.approving
        if rules.clearly_refuses(text):
            self.approving = None
            self.seen_requests[pending["request"]] = "answered"
            self.record(pending["what"], "refused", "voice", text)
            return [self.command("approve", requestId=pending["request"], decision="decline"), ("say", "Refused. It was not allowed.")]
        if rules.holds_refusal_word(text):
            self.approving = None
            self.left.add(pending["request"])
            self.record(pending["what"], "not approved, left waiting", "voice", text)
            return [("say", "Stopped. I have not allowed it; it is still waiting on screen.")]
        return None

    def cancel_approval(self) -> list:
        """The on-screen Cancel button during the wait."""
        if not self.approving:
            return []
        pending, self.approving = self.approving, None
        self.left.add(pending["request"])
        self.record(pending["what"], "cancelled by tap, left waiting", "screen")
        return [("interrupt",)]

    def _answer_asked(self, text: str, started_at: float):
        asked = self.asked
        if not asked:
            return None
        ended = asked.get("ended")
        early = ended is None or started_at <= ended
        late = not early and started_at - ended > ANSWER_SECS
        if asked["kind"] == "confirm":
            return self._answer_confirm(text, early, late)
        if asked["kind"] == "offer":
            return self._answer_offer(text, late)
        if asked["kind"] == "stop":
            self.asked = None
            if not early and not late and rules.explicitly_approves(text):
                return self._stop_work()
            if rules.clearly_refuses(text):
                return [("say", "Okay, the work carries on.")]
            return None
        rid = asked["request"]
        current = self.approval(rid) if asked["kind"] == "approval" else self.question(rid)
        if not current or digest(current) != asked["digest"]:
            self.asked = None
            if rules.sounds_like_an_answer(text):
                return [("say", "That request has changed or is already answered, so I did nothing.")]
            return None
        if asked["kind"] == "approval":
            if rules.clearly_refuses(text):
                self.asked = None
                self.seen_requests[rid] = "answered"
                self.record(asked["what"], "refused", "voice", text)
                return [self.command("approve", requestId=rid, decision="decline"), ("say", "Refused.")]
            if rules.sounds_like_an_answer(text):
                if early or late:
                    self.asked = None
                    self.left.add(rid)
                    why = "I hadn't finished asking" if early else "That was after the time to answer"
                    return [("say", f"{why}, so nothing was allowed. It is still waiting on screen.")]
                if rules.explicitly_approves(text):
                    self.asked = None
                    if not asked["voice_allow"]:
                        self.left.add(rid)
                        return [("say", "That one needs a tap on screen. I have not allowed it.")]
                    self.approving = {"request": rid, "digest": asked["digest"], "what": asked["what"], "words": text,
                                      "at": self.now(), "deadline": None}
                    return [("say", "Allowing it.")]
                return self._unclear(asked, text)
        elif rules.sounds_like_an_answer(text) or self._choice(current, text) is not None:
            choice = self._choice(current, text)
            if choice is not None and not early and not late:
                self.asked = None
                self.seen_requests[rid] = "answered"
                question, option = choice
                self.record(asked["what"], f"answered: {option['label']}", "voice", text)
                return [self.command("answer", requestId=rid, answers={question["id"]: option.get("value") or option["label"]}),
                        ("say", f"Answered: {short(option['label'], 60)}.")]
            if not early and not late:
                return self._unclear(asked, text)
        # the owner is talking about something else: answer that, then ask again (once)
        self.asked = None
        self._ask_again(asked)
        return None

    def _unclear(self, asked: dict, text: str):
        if asked["asks"] >= 1:
            self.asked = None
            self.left.add(asked["request"])
            return [("say", "I'll leave that one on screen.")]
        asked.update(asks=asked["asks"] + 1, ended=None, prompt="Sorry, I couldn't tell. Please answer again.")
        return [("say", asked["prompt"])]

    def _ask_again(self, asked: dict):
        if asked["asks"] >= 1:
            self.left.add(asked["request"])
            return
        item = dict(asked["source"])
        item.update(asks=asked["asks"] + 1, at=self.now(), tries=0)
        self.queue.append(item)

    def _choice(self, q: dict, text: str):
        if len(q.get("questions", [])) != 1:
            return None
        question = q["questions"][0]
        options = question.get("options", [])
        if question.get("multiSelect") or not options or rules.holds_refusal_word(text) and len(rules.words(text)) > 3:
            return None
        said = rules.normal(text)
        said = re.sub(r"^(?:yes |yeah |the |option |choice |number |pick |choose |i pick |i choose )+", "", said)
        said = re.sub(r" (?:one|option|please)$", "", said)
        numbers = {"1": 0, "one": 0, "first": 0, "2": 1, "two": 1, "second": 1, "3": 2, "three": 2, "third": 2,
                   "4": 3, "four": 3, "fourth": 3, "5": 4, "five": 4, "fifth": 4}
        hits = [o for o in options if rules.normal(o.get("label", "")) == said]
        if not hits and said in numbers and numbers[said] < len(options):
            hits = [options[numbers[said]]]
        return (question, hits[0]) if len(hits) == 1 else None

    def _answer_confirm(self, text: str, early: bool, late: bool):
        asked, self.asked = self.asked, None
        if not early and not late and (rules.explicitly_approves(text) or rules.confirms_passing_on(text)):
            # said only when it leaves: the voice never says "passing it on" before the request has really gone
            return self._send(asked["text"], asked["delivery"], confirmed=True, say="Passing it on. I'll get back to you.")
        if rules.clearly_refuses(text):
            return [("say", "Okay, I won't send it.")]
        self.line("note", f"Not sent: {asked['text']}")
        if rules.sounds_like_an_answer(text):
            return [("say", "I didn't hear a clear yes, so I have not sent it.")]
        return None

    def _unprompted(self, text: str, started_at: float):
        if rules.wants_only_done(text):
            self.notes_off = True
            self.drop(kind="progress")
            return [("say", "Okay, I'll only tell you when it's done.")]
        waiting = self.snapshot.get("approvals", [])
        # A request left on screen was announced with "say no to refuse", so a plain no still counts.
        plain_no = (not self.asked and len(waiting) == 1 and waiting[0]["id"] in self.left
                    and rules.normal(text) in ("no", "nope", "nah", "no thanks"))
        if plain_no or re.match(r"^(?:no )?(?:deny|refuse|reject|don't allow|do not allow)(?: (?:it|that|this))?$", rules.normal(text)):
            if len(waiting) == 1:
                a = waiting[0]
                self.seen_requests[a["id"]] = "answered"
                self.drop(request=a["id"])
                self.record(a.get("detail") or a.get("kind", ""), "refused", "voice", text)
                return [self.command("approve", requestId=a["id"], decision="decline"), ("say", "Refused.")]
        if rules.explicitly_approves(text) and not self.asked:
            waiting = self.snapshot.get("approvals", [])
            if len(waiting) == 1 and waiting[0]["id"] in self.left:
                # A late yes allows nothing. The request is read out again, and only a yes to that counts.
                self.left.discard(waiting[0]["id"])
                self._queue_approval(waiting[0])
                return [("say", "That came too late to count, so nothing is allowed yet. I'll ask again.")]
        if rules.is_bare_stop(text):
            # the sound has already stopped by the interruption; the work is a separate question
            if not self.active_run():
                return []
            question = "Okay. Should the work stop too?"
            self.asked = {"kind": "stop", "ended": None, "prompt": question}
            return [("say", question)]
        return None

    # ------------------------------------------------------------------ pause and resume (item 352)
    def pause(self):
        """The voice says nothing, asks nothing and answers nothing until resume(). Nothing is approved or refused by
        voice; what happens in the chat meanwhile waits there. The chat's own work is not touched."""
        self.paused = True
        self.reply_mark = digest(self.snapshot.get("lastReply") or "") if self.snapshot else None
        # A yes still in its cancel window is neither given nor refused: the request stays waiting on screen.
        self.asked = None
        self.approving = None
        self.reply_pending = False
        self.heard = ""
        # Requests are put again, in full, after the pause.
        self.queue = [q for q in self.queue if q["kind"] not in ("approval", "question")]
        self.seen_requests = {k: v for k, v in self.seen_requests.items() if v != "waiting"}
        self.left.clear()
        self.drop(kind="progress")

    def resume(self) -> list:
        """The voice listens again: it says so, tells that a permission question waits, and offers (only offers) to read a
        reply that came in during the pause."""
        self.paused = False
        self.last_activity = self.now()
        mark, self.reply_mark = self.reply_mark, None
        held = [q for q in self.queue if q.get("held")]
        last = self.snapshot.get("lastReply") or ""
        fresh = bool(held) or (mark is not None and bool(last) and digest(last) != mark)
        parts = ["I'm listening."]
        if self.snapshot.get("approvals"):
            parts.append("A permission question is waiting.")
        elif self.snapshot.get("questions"):
            parts.append("A question is waiting.")
        if fresh:
            parts.append("A reply came in. Shall I read it?")
            self.asked = {"kind": "offer", "ended": None, "prompt": parts[-1], "reply": bool(last) and not held}
        text = " ".join(parts)
        self.line("voice", text)
        return [("say", text)]

    def _settle_offer(self, read: bool):
        """The held items of the pause are either spoken in their turn (yes) or left on screen (anything else)."""
        for item in [q for q in self.queue if q.get("held")]:
            if read:
                item["held"] = False
            else:
                self.queue.remove(item)
                self._told(item)

    def _answer_offer(self, text: str, late: bool):
        asked, self.asked = self.asked, None
        if not late and not rules.holds_refusal_word(text) and rules.confirms_reading(text):
            held = any(q.get("held") for q in self.queue)
            self._settle_offer(True)
            if held:
                return []  # spoken in their turn, as results are
            full = chatlib.speech_text(self.snapshot.get("fullReply") or self.snapshot.get("lastReply") or "")
            return [("say", full or "There is no reply to read.")]
        self._settle_offer(False)
        if rules.clearly_refuses(text):
            return [("say", "Okay, it is on screen.")]
        return None  # something else was said: that is dealt with as usual

    # ------------------------------------------------------------------ Haiku's reply
    def _deliver(self, text: str, delivery: str) -> list:
        """The request goes to the chat. Called only by the gate (hold.py), once the owner has been silent long enough."""
        busy = self.open_tasks()
        run = self.active_run()
        steer = delivery == "steer" and run is not None
        command = self.command("send", text=text, mode="steer" if steer else "queue")
        cid = command[1]["id"]
        number = (self.tasks[-1]["n"] + 1) if self.tasks else 1
        self.tasks.append({"n": number, "id": cid, "text": text, "state": "sending", "at": self.wall(), "told": False,
                           "run_id": run["id"] if steer else None, "turns": self.user_turns,
                           "after": busy[0]["n"] if busy and not steer else None})
        del self.tasks[:-40]
        self.line("sent", text)
        return [command]

    def _stop_work(self) -> list:
        run = self.active_run()
        if not run:
            return [("say", "Nothing is running right now.")]
        return [self.command("interrupt", runId=run["id"]), ("say", "Stopping the work.")]

    def on_reply(self, spoken: str, actions: list[dict], utterance: str) -> list:
        voiced = self.line("voice", spoken)
        out = []
        sent = False
        for action in actions:
            name, data = action.get("name"), action.get("input") or {}
            if not isinstance(data, dict):
                continue
            if name == "send_to_agent" and not sent:
                text = str(data.get("text", "")).strip()   # never cut: a message that is too long is said so (hold.py)
                if not text:
                    continue
                sent = True
                delivery = "steer" if data.get("delivery") == "steer" else "queue"
                out.extend(self._send_or_read_back(text, delivery, utterance, spoken))
            elif name == "stop_work":
                if rules.is_bare_stop(utterance) or not self.active_run():
                    continue
                out.append(self.command("interrupt", runId=self.active_run()["id"]))
            elif name == "cancel_task":
                task = next((t for t in self.open_tasks() if str(t["n"]) == str(data.get("number"))), None)
                if task and task["state"] == "queued" and task.get("run_id"):
                    out.append(self.command("cancel_queued", runId=task["run_id"]))
                    task.update(state="cancelled", told=True, ended=self.wall())
                elif task:
                    self.enqueue("notice")["text"] = "That one is already running. Say stop the work if you want it stopped."
            elif name == "quiet_notes":
                self.notes_off = True
                self.drop(kind="progress")
        # it said it was checking but sent nothing: send the owner's own words, so the promise is true
        if not sent and not actions and utterance and CHECKING.search(spoken or "") and "?" not in (spoken or ""):
            out.extend(self._send_or_read_back(utterance, "queue", utterance, spoken))
        for o in out:
            if o[0] == "say":
                self.line("voice", o[1])
        if self.held and self.held["utterance"] == utterance:
            if voiced:
                self.open_lines.append(voiced)
        elif not self.held:
            self.open_lines.clear()      # answered, nothing waits: the next words are a new utterance
            self.born_carry = None
        return out

    def _send_or_read_back(self, text: str, delivery: str, utterance: str, spoken: str) -> list:
        """Every request waits in the gate. A risky one is read back, with the complete request, when the gate opens."""
        if len(utterance) > hold.LONG_UTTERANCE_CHARS:
            # the model was shown only the start of it: what it wrote may be cut. The owner's own words go, complete.
            text = " ".join(utterance.split())
            self.line("note", "A long request is passed on in your own words")
        risky = rules.is_risky(utterance, text)
        lead = ("Hold on, I have not sent it yet. " if CHECKING.search(spoken or "") else "Before I pass that on. ") if risky else ""
        # said once, when the request leaves (a read-back says its own words): the model's "Checking that" is not said before
        return self._send(text, delivery, utterance=utterance, risky=risky, lead=lead, say=None if risky else hold.PASSING_IT_ON)

    # ------------------------------------------------------------------ what Haiku is told
    def state_text(self) -> str:
        snap = self.snapshot
        rows = [f"Chat title: {snap.get('title') or 'untitled'}. Model below: {snap.get('model') or 'unknown'}. "
                f"Access: {snap.get('access') or 'unknown'}."]
        run = self.active_run()
        rows.append(f"The chat is {'working' if run else 'idle'}" + (f": {short(run.get('activity', ''), 100)}" if run and run.get('activity') else "."))
        if self.tasks:
            rows.append("Tasks you handed down: " + " | ".join(
                f"{t['n']}. {short(t['text'], 80)} [{t['state']}{'' if t.get('told') or t['state'] not in ('completed', 'failed') else ', not yet told'}"
                f", sent {max(0, int(self.wall() - t['at']))} seconds ago]"
                for t in self.tasks[-5:]))
        waiting = [a.get("detail") or a.get("kind") for a in snap.get("approvals", [])]
        if waiting:
            rows.append("Waiting for the owner's permission: " + " | ".join(short(w, 120) for w in waiting))
        asked = [q for x in snap.get("questions", []) for q in x.get("questions", [])]
        if asked:
            rows.append("The chat asks: " + " | ".join(short(q.get("question", ""), 120) for q in asked))
        for m in snap.get("recent", [])[-6:]:
            rows.append(f"{m['role']}: {short(m['text'], 500)}")
        if snap.get("lastReply"):
            rows.append("Latest reply from the chat below: " + short(snap["lastReply"], 2500))
        return "\n".join(rows)
