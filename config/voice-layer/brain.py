"""The voice layer's own logic, with no audio or network in it, so it can be tested on its own.

It keeps the list of tasks handed to the chat below, decides what a spoken answer means for a waiting
permission request (fixed rules, never the model), and holds what should be said by itself until the floor
is free. The bot feeds it events and carries out what it returns:

    ("command", {...})   the page must do something in the chat below (send, stop, approve ...)
    ("say", text)        speak this now (the answer to what was just said)
    ("summarize", item)  ask Haiku for the one or two sentences, then call item_ready()
    ("interrupt",)       stop the voice
"""

import difflib
import hashlib
import json
import os
import re
import time
import uuid
from datetime import datetime

import chats as chatlib
import hold
import job_board
import loop_guard
import plain_step
import one_voice
import rules
import understand
import self_view
import said_in_call
import voice_history

PROGRESS_QUIET_SECS = 8.0  # a note about a job still going on waits until nobody has spoken for this long
QUIET_SECS = 1.5          # silence before the voice speaks up by itself
ANSWER_SECS = 30.0        # a yes must start within this after the question ends
SPOKEN_CHARS_PER_SEC = 15.0   # the voice's pace, to tell how much of a question had been heard when the owner began to speak
CUT_AGAIN_SECS = 3.0          # a question cut off before it named anything, with no answer: said once more, short
CANCEL_SECS = 2.0         # "no" or a tap cancels an approval in this time
FIRST_NOTE_SECS = 60.0    # first progress note
NEXT_NOTE_SECS = 180.0    # a later note after this long when the step is new
SAME_NOTE_SECS = (300.0, 600.0, 900.0)   # and after this long, longer each time, while nothing changes
# Said when the model cannot be asked to word the update; each in turn, so that two in a row differ.
NOTES = ("Still on {job}: {step}.", "{Job} is coming along. The step now: {step}.", "I'm still busy with {job}, currently {step}.")
NO_STEP_NOTES = ("I'm still on {job}, nothing new to tell yet.", "{Job} is still going, {time} in, with no newer news.",
                 "Still working on {job}. I'll tell you as soon as there's something.")
ERROR_SHOW_SECS = 15.0   # how long an error the call gets over by itself stays on the screen
RANK = {"approval": 0, "question": 1, "notice": 1, "failed": 2, "result": 3, "progress": 4}
KIND_WORDS = {"command": "run this command", "file-change": "change this file", "file-read": "read this file"}
ASSISTANT_START_SECS = 8.0  # the Assistant's turn ends before the worker it started is listed (read every 5 s)
REPORT_WAIT_SECS = 20.0   # after a job's own agent has ended, how long the chat has to begin its written report
REPORT_LIMIT_SECS = 120.0 # and how long it has to finish it; then the agent's own last words are the result
CONTINUE_SECS = 3.0       # the rest of a sentence that left too early: the new speech began this soon after the end of the speech that gave the job
CONTINUE_ENDED_SECS = 15.0   # a job that was done a moment ago (a short job) still takes the rest of its sentence, which then opens it again
CANCEL_QUEUED_WAIT = 4.0  # a cancel_queued that has not taken the message out of the chat's queue by then is followed by a stop message
STOP_AGAIN_SECS = 20.0    # a stop the chat has not followed counts as pending for this long; after it a new order sends the stop again
GROWN_SECS = 20.0         # a job that has left and is written again with more words after it: the same job, grown
SAME_AGAIN_SECS = 90.0    # the same job heard twice within this time is one job
OPEN = ("sending", "queued", "running", "needs you")
FALLBACK_RESULT = "That's finished. The answer is on screen."
PROMISE = re.compile(r"^\W*(?:by the way\W+)?(?:(?:ok|okay|sure|right|alright)\W+)?(?:let me (?:check|look|see|find|have a look|think|get)|i'?ll (?:check|look|find|get back|have a look)|"
                     r"one moment|just a (?:moment|second)|checking|looking into|hang on)", re.I)
_STRONG_CANCEL = {"drop it", "drop that", "cancel that", "cancel it", "cancel", "scrap that"}     # "never mind" and "forget it" stop nothing by themselves
CHECKING = re.compile(r"get back to you|i'?ll find (?:that |it )?out\b|i'?ll (check|look|ask)|checking (that|it|on)|passing (that|it) on|let me (check|ask|look|see|find|have a look)", re.I)


# A question the voice could not answer and sent down to be found out: its report begins with what was asked about.
_FIND_OUT = re.compile(r"^\W*(?:please )?(?:find out|check) (?:when|what|why|how|who|where|whether|which|if)\b", re.I)
_NO_SUBJECT = {"the", "and", "job", "your", "question", "about"}


def _subject(name: str, shortest: int = 3) -> list[str]:
    """The words of a job's name that say what it is about: "your question about the pump" is "pump"."""
    return [w for w in re.findall(r"[a-z]{%d,}" % shortest, str(name or "").lower()) if w not in _NO_SUBJECT]


GENERIC_WORDS = {"the", "and", "job", "file", "files", "text", "new", "make", "write", "with", "called", "for", "about", "that", "this", "into", "one"}


GENERIC_WORDS |= {"page", "note", "list", "short", "also", "instead", "please", "then", "them", "they", "what", "from", "have", "has", "are", "was",
                  "were", "number", "more", "less", "its", "home", "all", "can", "you", "your", "not", "but", "now", "just", "how", "who", "any",
                  "put", "get", "got", "let", "set", "add", "use", "bit", "way", "too", "make", "made", "going", "need", "want", "like"}
_STARTS_NEW = re.compile(r"^\W*(?:(?:also|and|now|then|so|okay|ok|please|actually|can you|could you|i want you to|i'd like you to)\W+)*"
                         r"(?:make|write|create|build|prepare|draft|generate|compose|list|plan|find)\s+(?:me\s+)?"
                         r"(?:a|an|some|another|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b", re.I)
_NOT_NEW = re.compile(r"\b(?:instead|rather than)\b", re.I)
_CHANGE_WORDS = re.compile(r"\b(?:instead|rather|make (?:it|that|them|this)|change|changing|also (?:add|make|put|include)|add (?:to|in|a|an|some|another|more)|"
                           r"update|edit|replace|remove|take (?:out|away)|shorter|longer|bigger|smaller|taller|shorten|lengthen|fewer|"
                           r"not [\w\s]{1,30}? but|actually|on second thought|make the [\w\s]{1,30}? (?:about|with|in|to)\b)", re.I)


NUMBER_WORDS = {"one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
                "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
                "hundred", "thousand", "first", "second", "third", "fourth", "fifth", "last", "next", "save", "plus"}


_STOP_CLAUSE = re.compile(r"\b(?:stop|drop|cancel|scrap|kill|abandon|never ?mind|forget)\b[^.,;!?]*", re.I)


def _stems(text) -> set:
    """The words that tell jobs apart: three letters or more, no filler, no number words, "fruits" and "fruit" the same. "plus" counts only
    together with a figure ("G plus 22"): then the stem "plus+figure" stands for it."""
    lower = str(text or "").lower()
    words = {w[:-1] if len(w) > 3 and w.endswith("s") else w for w in re.findall(r"[a-z]{3,}", lower)} - GENERIC_WORDS - NUMBER_WORDS
    if re.search(r"\bplus\s*\d", lower):
        words.add("plus+figure")
    return words


def _words_of(text) -> set:
    return set(re.findall(r"[a-z]{3,}", str(text or "").lower())) - GENERIC_WORDS


def _title_words(task: dict) -> set:
    """The words that name a job: its title, or its own words while it has no title."""
    return _words_of(task.get("title")) or _words_of(task.get("text"))


def _cut_off(utterance: str) -> bool:
    return hold.turn_end is not None and hold.turn_end.look(utterance) == hold.turn_end.UNFINISHED


def digest(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:16]


def short(text: str, limit: int = 70) -> str:
    text = " ".join((text or "").split())
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    if text[limit - 1] != " " and " " in cut:
        cut = cut[: cut.rindex(" ")]          # never inside a word
    return cut.rstrip(" ,;:-") + "…"


class Brain(hold.Holding):
    def __init__(self, saved: dict | None = None, now=time.monotonic, wall=time.time):
        saved = saved or {}
        self.now, self.wall = now, wall
        self.tasks: list[dict] = saved.get("tasks", [])
        self.setup = ""          # what is true of the voice now (bot.py, self_view.setup)
        self.told_self = False   # the chat below has been told how the voice works, once in a call
        self.agents_seen: dict = {}            # agent id -> when this call first saw it running
        self.records: list[dict] = saved.get("records", [])
        self.lines: list[dict] = saved.get("lines", [])
        self.server_keeps_lines = False        # the Orca server keeps the call's lines and adds them to the next message itself (call_lines.py)
        self.notes_off: bool = saved.get("notes_off", False)
        # a request still waiting when the last call closed is asked again in this one
        self.seen_requests: dict = {k: v for k, v in saved.get("seen_requests", {}).items() if v != "waiting"}
        self.snapshot: dict = {}
        self.queue: list[dict] = []
        self.speaking: dict | None = None      # the queued item being played now
        self.asked: dict | None = None         # the one question the voice has put to the owner
        self.approving: dict | None = None     # inside the cancel window
        self.waiting_looked = 0.0
        self.asking = ""                       # the question asked instead of changing one of several jobs
        self.read_back = None                   # what was last asked about with "Did you say ...?" (hold.py)
        self.last_heard = ""                    # what the voice got out the last time it spoke
        self.answers_to = ""                    # the voice's own question the words now being answered reply to
        self.noting = False                     # the words now being answered only write a fault down
        self.own_question = ""                  # the question of _not_asked: what follows it is no answer unless it is yes
        self.proposal = None                   # what the voice has asked about before doing it (understand.py)
        self.unasked = False                   # the last line was not sent: the words asked for no work (bot.py tells the model)
        self.topic = (None, [])                # the line after which these job names were last meant
        self.told_aloud = None                 # (voice line, question): the last thing answered at length and never made a job
        self.held_claim = False                # a past-tense claim ("Dropped it.") was held back by bot.py and not said
        self.swallowed = None                  # (job, when): a repeat of a job's words that was held back as the same job
        self.opener_on = True                  # the made-ready "Okay." (bot.py reply): a setting, on by default
        self.opener_said = False               # "Okay." was said for the words now being answered
        self.opener_noted = False              # and has not yet been written at the start of a voice line
        self.offered: list = []                # finished jobs whose result the next reply was asked to tell
        self.looked_up = False                 # this reply already looked back (bot.py): its "Let me check." was kept
        self.sent: dict = {}                   # command id -> what it was
        self.sent_lines: dict = {}             # command id -> its "sent" line, which learns the chat's message id (item 358)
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
        self.over_runs: set[str] = set()       # runs that were over at the last report of the chat
        self.report_runs: set[str] = set()     # runs whose answer was a job's report: told once, as that job
        self.paused = False                    # item 352: "stop listening" - the voice is silent and deaf except to three commands
        self.reply_mark: str | None = None     # the chat's last reply when the pause began (or was first seen)
        self.done_since: list[str] = []      # what really left for the chat since the speaking model was last told
        self.init_holding(saved)               # the gate every request to the chat passes (hold.py)
        self.said = loop_guard.Said()          # what the owner has heard: not said again unless asked
        self.asked_words = ""                  # the owner's words the voice is now answering
        self.error: dict | None = None         # what is wrong, as the page shows it
        self.work: str | None = None           # honest long work with a name, shown as working and not as thinking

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
        tasks = [{"n": t["n"], "title": short(t.get("title") or t["text"]), "state": t["state"], "since": t["at"], "ended": t.get("ended"),
                  "told": t.get("told", False)} for t in self.tasks[-6:]]
        status = ("paused" if self.paused else "speaking" if self.bot_speaking else "listening" if self.user_speaking else
                  "working" if self.work else "thinking" if self.reply_pending else "ready")
        if self.error and self.error["next"] == "carries_on" and self.now() - self.error["at"] > ERROR_SHOW_SECS:
            self.error = None
        if self.error and status == "ready":
            status = "error"
        return {"status": status, "tasks": tasks, "records": self.records[-6:], "lines": self.lines[-30:],
                "cancel": bool(self.approving), "asked": self.asked["prompt"] if self.asked else None,
                "waitingToSay": len([q for q in self.queue if q["text"]]), "notesOff": self.notes_off,
                "paused": self.paused, "holding": "message" if self.dictation else "request" if self.held else None,
                "work": self.work, "error": {k: self.error[k] for k in ("code", "say", "next", "retry")} if self.error else None}

    def fail(self, code: str, say: str, next_: str, retry: bool = True):
        """An error is a state of its own: what is wrong, and whether the call carries on, needs the owner or has stopped."""
        self.error = {"code": code, "say": say, "next": next_, "retry": retry, "at": self.now()}

    # ------------------------------------------------------------------ small helpers
    def command(self, op: str, **fields) -> tuple:
        cid = fields.pop("id", None) or f"voice-{uuid.uuid4().hex}"
        # A command is for one chat only: the bridge refuses it anywhere else.
        fields.setdefault("chatKey", self.key)
        self.sent[cid] = {"op": op, **fields}
        return ("command", {"id": cid, "op": op, **fields})

    def forget_lines(self) -> None:
        """The owner deleted the call's text: the lines this call holds of it (what would go to the chat with its next message, and what is
        written to the server) are gone; nothing else changes. What the voice's own conversation has read stays there."""
        self.lines.clear()
        self.open_lines.clear()
        self.sent_lines.clear()

    def active_run(self) -> dict | None:
        runs = [r for r in self.snapshot.get("runs", []) if r["status"] in ("running", "waiting", "starting", "preparing")]
        return runs[-1] if runs else None

    def open_tasks(self) -> list[dict]:
        return [t for t in self.tasks if t["state"] in OPEN]

    @staticmethod
    def name_of(task: dict) -> str:
        """What a job is called aloud and to the chat: its name, else one made from its words. Never "job 6"."""
        return task.get("title") or one_voice.title_from(task.get("text")) or "that job"

    def job(self, number) -> dict | None:
        """The open or finished job of that number. A number that is not in the list is no job: the model may remember a start line that was
        never sent, and its number is no job's. Only a missing number may mean the only open job."""
        if number is not None and str(number).strip() != "":
            return next((t for t in reversed(self.tasks) if str(t["n"]) == str(number)), None)
        going = self.open_tasks()
        return going[0] if len(going) == 1 else None

    @staticmethod
    def _label(name) -> tuple | None:
        """"Job 2: the Modi research" as (2, "modi research"): case, punctuation and a leading article do not count, every other word does."""
        found = re.match(r"\W*job\s*(\d+)\b(.*)", str(name or ""), re.I | re.S)
        if not found:
            return None
        words = re.findall(r"[a-z0-9]+", found.group(2).lower())
        return int(found.group(1)), " ".join(words[1:] if words[:1] in (["the"], ["a"], ["an"]) else words)

    def _does(self, child: dict, task: dict) -> bool:
        """Is this agent the job's own? By the whole name the job was given, never by its number alone; never an agent that was in the
        chat before the job was (an earlier call may have used the same number, and even the same name)."""
        return child.get("id") not in task.get("not_mine", []) and self._label(child.get("name")) == self._label(one_voice.job_label(task))

    def child_of(self, task: dict) -> dict | None:
        """The chat's own agent that does this job, known by the name it was given (one_voice.job_label)."""
        hits = [c for c in self.snapshot.get("jobs") or [] if isinstance(c, dict) and self._does(c, task)
                and not (c.get("ended") and c.get("id") in task.get("past_agents", []))]
        found = next((c for c in hits if not c.get("ended")), hits[-1] if hits else None)
        if found:
            task["seen_child"] = {k: found.get(k) for k in ("id", "name", "outcome", "result")}
            return found
        seen = task.get("seen_child")
        if seen and "jobs" in self.snapshot and seen.get("id") not in task.get("past_agents", []):
            # The agent has left the list altogether (a reader that came late): it has ended, as far as anyone can tell.
            return {**seen, "ended": True, "outcome": seen.get("outcome") or "completed", "gone": True}
        return None

    def holds_request(self) -> bool:
        return bool(self.snapshot.get("approvals") or self.snapshot.get("questions"))

    def working(self) -> bool:
        """Something is going on, in the chat's own turn or in an agent of a job."""
        return bool(self.active_run() or self.snapshot.get("background") or any(not c.get("ended") for c in self.snapshot.get("jobs") or []))

    def activity_of(self, task: dict) -> str:
        child = self.child_of(task)
        run = next((r for r in self.snapshot.get("runs", []) if r["id"] == task.get("run_id")), None)
        return short(str((child or {}).get("activity") or (run or {}).get("activity") or ""), 90)

    # ------------------------------------------------------------------ everything else that runs for this chat
    WORKERS_FROM_PAGE = "Workers are stopped from the page."
    _WORKER_STATE = {"starting": "starting", "running": "running", "coordinator": "running", "saving": "finishing", "stopping": "stopping",
                     "waiting": "waiting for an answer", "needs-you": "waiting for an answer", "failed": "failed", "unexpected": "failed",
                     "idle": "idle", "unavailable": "state not known"}
    _ENDED_STATE = {"succeeded": "finished", "failed": "failed", "stopped": "stopped", "unexpected": "failed"}
    _RUNNING_ASK = re.compile(r"^(?:and |so |okay |ok )?(?:what(?: else)?(?: is|'s| s| all is)?(?: else)?(?: still)? (?:running|going on|in progress)"
                              r"|what (?:are you|are you still) (?:working on|doing)|(?:which|what) workers (?:are )?(?:still )?(?:running|working))"
                              r"(?: right now| now| at the moment| in this chat| here)?$")

    def workers(self) -> list:
        """The chat's supervised workers, as the page under this chat shows them (chat_workers.mjs). The voice only tells of them."""
        return [w for w in self.snapshot.get("workers") or [] if isinstance(w, dict)]

    def other_agents(self) -> list:
        """Agents and commands running behind the chat that are not a job of this call: started before it, or typed on screen."""
        return [c for c in self.snapshot.get("jobs") or [] if isinstance(c, dict) and not c.get("ended")
                and not any(self._does(c, t) for t in self.tasks)]

    @staticmethod
    def _worker_name(worker: dict) -> str:
        """What the worker is for; its own name when the title is missing or holds what must not be said."""
        title = str(worker.get("title") or "")
        return short(title if title and not rules.holds_secret(title) else str(worker.get("name") or "a worker"), 60).rstrip(". ")

    def _worker_state(self, worker: dict) -> str:
        if worker.get("ended"):
            return self._ENDED_STATE.get(worker.get("outcome"), "no longer running")
        return self._WORKER_STATE.get(worker.get("state"), "state not known")

    def _since(self, at) -> str:
        """`at`: seconds on the wall clock."""
        mins = max(0, int(self.wall() - at)) // 60
        return "under a minute" if mins < 1 else f"{mins} minute{'s' if mins > 1 else ''}" if mins < 120 else f"{mins // 60} hours"

    def _note_agents(self, snapshot: dict):
        """An agent's start and end are not in the chat's report: they are timed from when this call first saw them."""
        for c in snapshot.get("jobs") or []:
            if isinstance(c, dict) and c.get("ended"):
                # One that had ended before the call was first told of the chat has no known time.
                self.__dict__.setdefault("ended_seen", {}).setdefault(c.get("id"), None if self.first_state else self.wall() * 1000)
            elif isinstance(c, dict):
                self.agents_seen.setdefault(c.get("id"), self.wall())

    def running_text(self) -> str:
        """For the speaking model: what runs for this chat beside this call's jobs."""
        rows = [f"Agent or command {short(str(c.get('name') or 'unnamed'), 80)}: running, seen for {self._since(self.agents_seen.get(c.get('id'), self.wall()))}"
                + (f", step: {short(str(c['activity']), 100)}" if c.get("activity") else "") + "." for c in self.other_agents()[-8:]]
        for w in self.workers()[-12:]:
            since = f", for {self._since(w['since'] / 1000)}" if isinstance(w.get("since"), (int, float)) else ""
            rows.append(f"Worker {self._worker_name(w)} ({short(str(w.get('name') or ''), 40)}): {self._worker_state(w)}{since}.")
        rows += [f"Another chat working for this one, {short(str(o.get('title') or 'untitled'), 60)}: {o.get('running')} running."
                 for o in self.snapshot.get("otherChats") or [] if isinstance(o, dict)]
        if not rows:
            return ""
        return "\n".join(["Second group on the job board, without a number, not jobs of this call (when asked what is running, name this call's jobs "
                          "first, then these in short). You cannot stop or steer a worker: for a stop say that workers are stopped from the page.", *rows])

    def _running_question(self, text: str, started_at: float):
        """"What is still running?" when more runs than this call's jobs: the jobs first, then the rest in short, without the model."""
        workers = [w for w in self.workers() if not w.get("ended")]
        if not workers or not self._RUNNING_ASK.match(job_board.without_name(rules.normal(text))) or self.asked or self.approving:
            return None
        listed = lambda names: names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
        jobs = [self.name_of(t) for t in self.open_tasks()]
        parts = [f"From this call: {listed(jobs)}."] if jobs else ["No job from this call is running."]
        agents = self.other_agents()
        if agents:
            parts.append(f"{len(agents)} other task{'s' if len(agents) > 1 else ''} in this chat.")
        named = [f"{self._worker_name(w)}, {self._worker_state(w)}" for w in workers[-4:]]
        more = f", and {len(workers) - 4} more" if len(workers) > 4 else ""
        parts.append(f"{len(workers)} worker{'s' if len(workers) > 1 else ''}: {'; '.join(named)}{more}.")
        return [("say", " ".join(parts))]

    def _board_question(self, text: str, started_at: float):
        """"What is on the job board?", "What is job 3 doing?": answered from the rows, without the model (job_board.py)."""
        said = None if self.asked or self.approving else job_board.answer(self, text)
        return [("say", said)] if said else None

    def _stops_a_worker(self, utterance: str) -> bool:
        """A spoken stop that means a worker: it says "worker", or names one better than any job of this call."""
        clause = " ".join(m.group(0) for m in _STOP_CLAUSE.finditer(one_voice.dedupe_sentences(utterance)))
        if not clause or not self.workers():
            return False
        if re.search(r"\bworkers?\b", clause, re.I):
            return True
        said = _stems(clause)
        worker = max(len(_stems(f"{w.get('title')} {w.get('name')}") & said) for w in self.workers())
        return worker > max((len(_stems(t.get("title") or t.get("text")) & said) for t in self.tasks[-8:]), default=0)

    def jobs_text(self) -> str:
        """The job board's rows, one line each, for the speaking model: number, name, state, current step."""
        rows = []
        self.offered = []     # the finished jobs whose result this reply may tell (on_reply settles it)
        for t in self.tasks[-8:]:
            state = {"sending": "waiting, about to start", "queued": "waiting for its turn", "running": "running", "needs you": "waiting for the owner's answer",
                     "completed": "done", "failed": "failed", "cancelled": "stopped"}[t["state"]]
            told = "" if t.get("told") or t["state"] not in ("completed", "failed") else ", not yet told"
            step = ""
            if t["state"] in OPEN:
                step = f", step: {self.activity_of(t) or 'not known yet'}" if t["state"] == "running" else ", step: none yet"
            if told and t.get("result"):
                self.offered.append(t["n"])
                told += f" (its result: {short(t['result'], 500)})"
            mins = max(0, int(self.wall() - t["at"])) // 60
            rows.append(f"Job {t['n']}, {t.get('title') or short(t['text'], 60)}: {state}{told}{step}, "
                        f"given {'just now' if mins < 1 else str(mins) + ' minutes ago'}. Asked: {short(t['text'], 160)}"
                        + (f" {'Changes sent, not done yet' if t['state'] in OPEN else 'Changed'}: {short('; '.join(t['changes'][-3:]), 200)}" if t.get("changes") else ""))
        if self.offered:
            rows.append("A finished job is not yet told: after you have answered what the owner just said, tell its result in the same reply, "
                        "in one or two plain sentences, beginning with its name. It is told once; do not tell it again later.")
        have = {rules.normal(t["text"]) for t in self.tasks[-8:] if t["state"] in OPEN}
        for h in ([self.held] if self.held else []) + self.backlog:
            rows += [f"Just heard, starting in a moment: {p.get('title') or short(p['text'], 80)}" for p in (h, *h["extra"])
                     if rules.normal(p["text"]) not in have]
        return "\n".join(rows)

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
        snapshot = one_voice.assistant_jobs(plain_step.snapshot(snapshot))
        self.snapshot = snapshot
        self._note_agents(snapshot)
        opening, self.first_state = self.first_state, False
        if opening:
            self.runs_at_start = {r["id"] for r in snapshot.get("runs", [])}
        if self.paused and self.reply_mark is None:
            self.reply_mark = digest(snapshot.get("lastReply") or "")
        if opening:    # a job sent before the chat was first read: what had already ended then is not its agent
            ended = [c.get("id") for c in snapshot.get("jobs") or [] if isinstance(c, dict) and c.get("ended")]
            for task in self.tasks:
                if task.pop("unseen", False):
                    task["not_mine"] = [*task.get("not_mine", []), *ended]
        for task in self.tasks:
            if task["state"] in ("completed", "failed", "cancelled"):
                if opening and task["state"] != "cancelled" and not task.get("told"):
                    out.append(self._ended(task, task.get("result", ""), task["state"], missed=True))
                continue
            status, result, run = self._job_now(task, snapshot)
            if run:
                task["run_id"] = run["id"]
            if status in OPEN:
                task["state"] = status
            elif status in ("completed", "failed"):
                task.update(state=status, ended=self.wall(), result=result[:6000])
                if run and run.get("messageId") not in self._messages_of(task):
                    self.report_runs.add(run["id"])
                self.drop(kind="progress", job=task["n"])
                out.append(self._ended(task, result, status, missed=opening))
            elif status:  # interrupted, cancelled, rolled back
                task.update(state="cancelled", ended=self.wall(), told=True)
                self.drop(kind="progress", job=task["n"])
        out.extend(self._requests(snapshot))
        out.extend(self._unlinked_reports(snapshot, opening))
        out.extend(self._other_runs(snapshot, opening))
        self.over_runs = {r["id"] for r in snapshot.get("runs", []) if r["status"] in ("completed", "failed", "cancelled")}
        return [o for o in out if o]

    @staticmethod
    def _messages_of(task: dict) -> set:
        return {task["id"], *task.get("also", [])}

    def _job_now(self, task: dict, snapshot: dict) -> tuple:
        """(state, result, run) of one job as the chat is now; (None, "", None) when nothing is known yet. A job is over when its own
        agent has ended and the chat has written the report, or, without an agent, when the turn that took it is over."""
        all_runs, now = snapshot.get("runs", []), self.now()
        mine = [r for r in all_runs if r.get("messageId") in self._messages_of(task)] or \
            [r for r in all_runs if r["id"] == task.get("run_id")]
        newest, child = (mine[-1] if mine else None), self.child_of(task)
        if child and not child.get("ended") and child.get("id") in task.get("past_agents", []):
            task["past_agents"].remove(child["id"])      # the same agent was woken up for the change: its next end counts
        busy = [r for r in mine if r["status"] in ("running", "waiting")]
        if any(r["status"] == "waiting" for r in busy):
            return "needs you", "", busy[-1]
        if busy:
            task.pop("agent_over", None)
            return "running", "", busy[-1]
        if any(r["status"] in ("queued", "preparing", "starting") for r in mine):
            return ("running" if child and not child.get("ended") else "queued"), "", newest
        if child and not child.get("ended"):
            task.pop("agent_over", None)
            return "running", "", newest
        if child and child.get("ended"):
            # From this moment the reports that count are the ones written after it, even while a change has not been taken up yet.
            task.setdefault("agent_over", {"at": now, "runs": sorted(self.over_runs)})
        late = set(task.get("unread", [])) - {r.get("messageId") for r in all_runs}
        if late and now - task.get("unread_at", now) < REPORT_WAIT_SECS:
            return "running", "", newest          # a change has gone in and the chat has not taken it up yet
        behind = not child and bool(newest) and newest["status"] == "completed" and self._unnamed_background(snapshot)
        if behind:
            task["behind"] = True                 # an agent the chat did not name: it may be this job's
            task.pop("agent_over", None)
            return "running", "", newest
        if child or task.get("behind"):
            child = child or {}
            if child.get("outcome") == "cancelled":
                return "cancelled", "", newest
            over = task.setdefault("agent_over", {"at": now, "runs": sorted(self.over_runs)})
            owned = set().union(*(self._messages_of(t) for t in self.tasks))
            after = [r for r in all_runs if r["id"] not in over["runs"] and r.get("messageId") not in owned]
            written = self._report_of(task, [r for r in after if r["status"] in ("completed", "failed") and r.get("result")])
            if written:
                return "completed", written["result"], written
            waited = now - over["at"]
            if waited < REPORT_WAIT_SECS or (waited < REPORT_LIMIT_SECS and self._running(all_runs)):
                return "running", "", newest
            words = str(child.get("result") or "") or (newest or {}).get("result") or ""
            return ("failed" if child.get("outcome") == "failed" else "completed"), words, newest
        if not newest:
            return None, "", None
        if newest["status"] == "completed" and snapshot.get("assistant") and now - task.setdefault("handed_over", now) < ASSISTANT_START_SECS:
            return "running", "", newest
        if newest["status"] == "completed":
            return "completed", newest.get("result") or "", newest
        if newest["status"] == "failed":
            return "failed", newest.get("error") or "", newest
        return "cancelled", "", newest

    def _next_number(self) -> int:
        """The next job number. Agents of an earlier call may still run in this chat under their old numbers: never reuse one of them."""
        seen = [int(m) for c in self.snapshot.get("jobs") or [] if isinstance(c, dict)
                for m in re.findall(r"\bjob\s*(\d+)\b", str(c.get("name") or ""), re.I)]
        return max([self.tasks[-1]["n"] if self.tasks else 0, *seen]) + 1

    @staticmethod
    def _is_about(task: dict, run: dict) -> bool:
        """The chat begins a job's report with the job's name (the note asks it to)."""
        name = re.sub(r"^(?:the|a|an)\s+", "", str(task.get("title") or "").lower().strip())
        return bool(name) and name in str(run.get("result") or "")[:80].lower()

    def _report_of(self, task: dict, written: list) -> dict | None:
        """Which of the reports just written is this job's: the one that begins with its name; else the first that is not plainly another
        open job's. One report for two jobs is the same run for both."""
        mine = next((r for r in written if self._is_about(task, r)), None)
        if mine:
            return mine
        others = [t for t in self.tasks[-8:] if t is not task]
        return next((r for r in written if not any(self._is_about(t, r) for t in others)), None)

    @staticmethod
    def _running(runs: list) -> bool:
        return any(r["status"] in ("running", "waiting", "starting", "preparing") for r in runs)

    def _unnamed_background(self, snapshot: dict) -> bool:
        """Work behind the chat that no job's name is on: it may belong to any job that has no agent of its own."""
        if "jobs" not in snapshot:
            return bool(snapshot.get("background"))
        return any(not c.get("ended") and not c.get("worker") and not any(self._does(c, t) for t in self.tasks) for c in snapshot["jobs"] or [])

    def _unlinked_reports(self, snapshot: dict, opening: bool) -> list:
        """A finished turn of the chat that no job's message led to, and that begins with the name of an open job whose message has no turn
        at all (the link between a job's message and its turn is missing): it is that job's report. Never on a guess: the result must
        name the job, the job must have no run of its own, and the oldest such job takes it."""
        runs = snapshot.get("runs", [])
        out = []
        owned = set().union(*(self._messages_of(t) for t in self.tasks)) if self.tasks else set()
        taken = {t.get("run_id") for t in self.tasks} | self.report_runs | getattr(self, "runs_at_start", set())
        for run in runs:
            if run["status"] not in ("completed", "failed") or run["id"] in taken or run.get("messageId") in owned or not run.get("result"):
                continue
            for task in self.tasks:
                if task["state"] not in OPEN or not self._is_about(task, run):
                    continue
                if any(r.get("messageId") in self._messages_of(task) for r in runs):
                    continue                     # it has a turn of its own: that turn is its report, not this one
                status = run["status"]
                result = run.get("result") or "" if status == "completed" else run.get("error") or ""
                task.update(state=status, ended=self.wall(), result=result[:6000], run_id=run["id"])
                self.report_runs.add(run["id"])
                self.drop(kind="progress", job=task["n"])
                out.append(self._ended(task, result, status, missed=opening))
                break
        return out

    def _other_runs(self, snapshot: dict, opening: bool) -> list:
        """Work in this chat that nobody handed down here (typed on screen, or running when the owner arrived):
        when it finishes it is told in a short summary, like a task."""
        ours = set().union({t.get("run_id") for t in self.tasks}, *(self._messages_of(t) for t in self.tasks)) | self.report_runs
        writing = any(t.get("agent_over") and t["state"] == "running" for t in self.tasks)
        out = []
        for run in snapshot.get("runs", []):
            rid, status = run["id"], run["status"]
            if rid in ours or run.get("messageId") in ours:
                continue
            before = self.seen_runs.get(rid)
            if writing and status in ("completed", "failed"):
                continue          # it may be the report of a job whose agent has just ended: decided there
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
        item = self.enqueue("failed" if state == "failed" else "result", run=task.get("run_id"), title=self._asked_for(task),
                            result=(result or "")[:4000], missed=missed, turns=task.get("turns", 0), question=bool(task.get("question")))
        item["tasks"] = [task["n"]]
        item["held"] = self.paused  # told during a pause: offered after it, never spoken unasked
        return ("summarize", item)

    @staticmethod
    def _asked_for(task: dict) -> str:
        """What a report is about: the job's name and every word asked for it."""
        words = " ".join([task["text"], *(f"Then changed: {c}" for c in task.get("changes", []))])
        return f"{task['title']}: {words}" if task.get("title") else words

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
            text = f"I need your permission to {KIND_WORDS[a['kind']]}: {spoken}. What do you say?"
        else:
            what = KIND_WORDS.get(a.get("kind"), "do something")
            text = (f"I need your permission to {what.replace('this', 'a') }, and it is not one I can read out in full. "
                    "It is on screen. Please tap your answer there, or say no to refuse.")
        item = self.enqueue("approval", request=a["id"], digest=digest(a), voice_allow=bool(spoken), what=detail)
        item["text"] = text

    def _queue_question(self, q: dict):
        first = (q.get("questions") or [{}])[0]
        labels = [o.get("label", "") for o in first.get("options", [])]
        simple = len(q.get("questions", [])) == 1 and not first.get("multiSelect") and 0 < len(labels) <= 5 \
            and q.get("answerable", True)
        text = f"I have a question: {short(first.get('question', ''), 220)}"
        if simple:
            text += " The choices are: " + "; ".join(f"{i + 1}, {short(l, 60)}" for i, l in enumerate(labels)) + "."
        else:
            text += " Please answer it on screen."
        item = self.enqueue("question", request=q["id"], digest=digest(q), simple=simple, what=first.get("question", ""))
        item["text"] = text

    def on_command_result(self, cid: str, ok: bool, error: str = "", message_id: str = "") -> list:
        what = self.sent.pop(cid, None)
        line = self.sent_lines.pop(cid, None)
        if line is not None and ok and message_id:
            line["messageId"] = message_id   # additive: the page matches the spoken request to its chat message by this
        if what and not ok and what["op"] in ("send", "stop_background"):
            self.note_done("the last thing that left did not go through")
        if not what or ok:
            if what and what["op"] == "send":
                task = next((t for t in self.tasks if t["id"] == cid), None)
                for changed in self.tasks:
                    for field in ("also", "unread"):
                        if cid in changed.get(field, []):
                            changed[field] = [(message_id or cid) if m == cid else m for m in changed[field]]
                if task:
                    # The chat names the message itself; its runs are matched by that name from here on.
                    task["id"] = message_id or cid
                    if task["state"] == "sending":
                        task["state"] = "queued"
            return []
        if what["op"] == "stop_background" and "was" in what:
            # The stop of one job was refused: the job goes on, and is said to.
            task = next((t for t in self.tasks if t["n"] == what.get("job")), None)
            if task:
                for key in ("state", "ended", "told"):
                    task.pop(key, None)
                task.update(what["was"])
                item = self.enqueue("notice")
                item["text"] = f"I couldn't stop {self.name_of(task)} in time."
                return []
        if what["op"] == "send":
            changed = next((t for t in self.tasks if cid in t.get("also", [])), None)
            task = next((t for t in self.tasks if t["id"] == cid), None)
            if task:
                task.update(state="failed", told=True, ended=self.wall(), result=error)
            item = self.enqueue("notice")
            name = (task or changed or {}).get("title") or ""
            if what.get("stop_of") is not None and changed:
                changed["also"].remove(cid)
                changed["unread"] = [m for m in changed.get("unread", []) if m != cid]
                changed.pop("stop_asked", None)
                for key in ("state", "ended", "told", "stop_at"):
                    changed.pop(key, None)
                changed["state"] = "running"
                item["text"] = f"I couldn't stop {self.name_of(changed)} in time."
            elif changed:
                changed["also"].remove(cid)
                changed["unread"] = [m for m in changed.get("unread", []) if m != cid]
                changed.pop("stop_asked", None)
                changed["changes"] = changed["changes"][:-1]
                item["text"] = f"Sorry, that change to {name or 'the work'} didn't go through. It goes on as before."
            else:
                item["text"] = f"Sorry, I couldn't start on {name or 'that'}. Nothing is being done on it."
        elif what["op"] == "cancel_queued" and what.get("job") is not None:
            task = next((t for t in self.tasks if t["n"] == what["job"]), None)
            if task and task.get("cancel_queued"):
                return self._stop_by_message(task)       # nothing is said: only a stop that really fails is told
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
        if self.asked and self.asked.get("from") is None:
            self.asked["from"] = self.now()

    def tts_text(self, text: str):
        """Words handed to the voice. A question only counts as asked once its own last words have played."""
        self.heard = (self.heard + " " + (text or ""))[-2000:]
        # A piece's words arrive when its sound has played: words that are not the question's mean the question begins now.
        if self.asked and self.asked.get("ended") is None and rules.normal(text) not in rules.normal(self.asked["prompt"]):
            self.asked["from"] = self.now()

    def _heard_enough(self, asked: dict, at: float) -> bool:
        """Had the question, by the time `at`, said what it is about? All but its last word: what they cannot know yet they cannot approve."""
        if asked.get("known") or (asked.get("ended") is not None and at > asked["ended"]):
            return True
        need = max(0.6, len(asked["prompt"].rsplit(" ", 1)[0]) / SPOKEN_CHARS_PER_SEC)
        return asked.get("from") is not None and at - asked["from"] >= need

    def expects_answer(self) -> bool:
        """A "yes" over the voice is an answer and not a listening sound."""
        last = next((l["text"] for l in reversed(self.lines) if l["who"] == "voice"), "")
        return bool(self.asked or self.proposal or "?" in self.heard or (self.bot_speaking and last.rstrip().endswith("?")))

    def not_an_echo(self, started_at: float) -> bool:
        """Words said after a "Did you say ...?" had finished may repeat it: that is the owner, not the voice heard again."""
        asked = self.asked
        return bool(asked and asked.get("kind") == "confirm" and asked.get("ended") is not None and started_at > asked["ended"])

    def _asked_in_full(self) -> bool:
        tail = " ".join(rules.words(self.asked["prompt"])[-4:])
        return not self.heard or tail in rules.normal(self.heard)

    def bot_stopped(self, interrupted: bool = False):
        was, self.bot_speaking = self.bot_speaking, False
        self.last_activity = self.now()
        self.said.add(self.heard, self.asked_words, self.now())
        self.last_heard = self.heard or self.last_heard
        asked = self.asked
        if asked and asked.get("ended") is None and was:
            if interrupted:
                if self._heard_enough(asked, self.now()):
                    asked["known"] = True
                asked["cut"] = self.now()
            elif self.heard and not any(w in rules.words(asked["prompt"]) for w in rules.words(self.heard)):
                asked["from"] = None        # something said before the question: it has not begun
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
        if interrupted and self.asked and self.asked.get("item") == item["id"] and not self.asked.get("known"):
            self.asked = None  # a question talked over before it said what it is about was not asked

    def _told(self, item: dict):
        for task in self.tasks:
            if task["n"] in item.get("tasks", []):
                task["told"] = True

    # ------------------------------------------------------------------ speaking up
    def _names_of(self, item: dict) -> list[str]:
        return [t.get("title") or "" for t in self.tasks if t["n"] in item.get("tasks", []) and t.get("title")]

    def item_ready(self, item: dict, text: str | None):
        text = " ".join((text or "").split())
        if not text:
            # No words came back for a finished job: it is still told by its name, never as "That's finished."
            names = self._names_of(item)
            name = " and ".join(names)
            if item["kind"] == "result" and name:
                text = f"I've finished {name}. The answer is on screen."
            elif item["kind"] == "failed" and name:
                text = f"I couldn't finish {name}. The details are on screen."
            else:
                text = FALLBACK_RESULT
        if item["kind"] in ("result", "failed") and PROMISE.match(text):
            # "Let me look into that." is a promise, never a report of a finished job: tell the job itself, in the chat's own words.
            names = [t.get("title") or "" for t in self.tasks if t["n"] in item.get("tasks", []) and t.get("title")]
            first = re.split(r"(?<=[.!?])\s", " ".join(str(item.get("result") or "").split()), maxsplit=1)[0]
            name = " and ".join(names)
            if item["kind"] == "failed":
                text = f"I couldn't finish {name}. The details are on screen." if name else "That didn't work. The details are on screen."
            elif first:
                text = short(first, 200)
            else:
                text = f"I've finished {name}. The answer is on screen." if name else FALLBACK_RESULT
        item["text"] = self._named_report(item, text)

    def _named_report(self, item: dict, text: str) -> str:
        """Two or more jobs in the call and the report names none of the jobs it is about: its name goes in front of it. Looked at when the
        report is written and again when it is spoken (the call may have grown since), for every report that is joined to another one too."""
        if item["kind"] not in ("result", "failed"):
            return text
        asked = next((t for t in self.tasks if t["n"] in item.get("tasks", []) and t.get("question")), None)
        if asked:
            return self._answer_to(asked, text)
        if len(self.tasks) < 2:
            return text
        names = self._names_of(item)
        words = {w for n in names for w in _subject(n)}
        if names and words and not (words & set(re.findall(r"[a-z]{3,}", text.lower()))):
            name = " and ".join(names)
            return f"{name[:1].upper() + name[1:]}: {text}"
        return text

    @staticmethod
    def _answer_to(task: dict, text: str) -> str:
        """An answer that was looked for is told beginning with what it was about, also when it is the only job of the call."""
        name = str(task.get("title") or "")
        about = _subject(name)
        if text.startswith(("About ", "You asked")) or (about and any(w in text[:80].lower() for w in about)):
            return text
        if not about:      # a bare "your question": their own words are what it was about
            return f'You asked, "{short(task["text"], 90).rstrip("?.! ")}". {text}'
        name = re.sub(r"^your question about ", "about ", name)
        return f"{name[:1].upper() + name[1:]}: {text}"

    def tick(self) -> list:
        out = self.gate_tick()
        now = self.now()
        # The chat publishes its state only when it changes. A job whose agent has ended waits for the written report for a set time:
        # the end of that wait is a change that nobody publishes, so it is looked at again here.
        if any(t["state"] == "running" and (t.get("agent_over") or t.get("handed_over")) for t in self.tasks) and now - self.waiting_looked >= 0.9:
            self.waiting_looked = now
            out.extend(self.on_state(self.snapshot))
        for t in self.tasks[-8:]:
            mark = t.get("cancel_queued")
            if mark and now - mark["at"] >= CANCEL_QUEUED_WAIT:
                if self._still_there(t):
                    out.extend(self._stop_by_message(t))
                else:
                    t.pop("cancel_queued", None)             # gone from the queue and not started: taken out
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
        asked = self.asked
        since = asked and (asked.get("ended") or asked.get("cut"))
        limit = hold.CONFIRM_OPEN_SECS if asked and asked.get("kind") == "confirm" else ANSWER_SECS
        if asked and asked.get("kind") == "confirm" and asked.get("ended") is None and asked.get("cut") and not asked.get("known") \
                and not asked.get("again") and now - asked["cut"] >= CUT_AGAIN_SECS and not self.paused \
                and not (self.user_speaking or self.vad_speaking or self.reply_pending or self.bot_speaking):
            out.extend(self._ask_short(asked))
        elif since and now - since > limit and not self.user_speaking and not self.reply_pending:
            if self.asked.get("request"):
                self.left.add(self.asked["request"])
            if self.asked.get("kind") == "offer":
                self._settle_offer(False)
            self.asked = None  # silence is never yes: it stays waiting
        return out

    def _progress_notes(self, now: float):
        """Now and then, how running work stands: one sentence for all of it. The longer nothing changes, the longer the gap."""
        if self.notes_off or any(q["kind"] == "progress" for q in self.queue):
            return
        running = [t for t in self.open_tasks() if t["state"] == "running"]
        for task in running:
            task.setdefault("running_at", now)
        if not running or now - self.last_activity < PROGRESS_QUIET_SECS:
            return    # the owner has only just spoken or been spoken to: a note now would be talked into their next words

        def due(task):
            last = task.get("noted_at")
            if last is None:
                return now - task["running_at"] >= FIRST_NOTE_SECS
            same = self.activity_of(task) == task.get("noted_activity")
            gap = SAME_NOTE_SECS[min(task.get("noted_same", 0), len(SAME_NOTE_SECS) - 1)] if same else NEXT_NOTE_SECS
            return now - last >= gap

        if not any(due(t) for t in running):
            return
        facts = []
        for task in running:
            activity = self.activity_of(task)
            same = task.get("noted_at") is not None and activity == task.get("noted_activity")
            task["noted_same"] = task.get("noted_same", 0) + 1 if same else 0
            task["noted_at"], task["noted_activity"] = now, activity
            mins = max(1, int(now - task["running_at"]) // 60)
            told = task.setdefault("told_steps", [])
            step = "" if same or activity in told else activity
            # A step is told once; that there is nothing new is told once after it, then silence until there is.
            if step:
                told.append(step)
                del told[:-20]
                task["told_no_news"] = False
            elif task.get("told_no_news"):
                continue
            else:
                task["told_no_news"] = True
            facts.append({"job": plain_step.clean(self.name_of(task)), "step": step,
                          "time": f"{mins} minute{'s' if mins > 1 else ''}"})
        if not facts:
            return
        item = self.enqueue("progress", job=running[0]["n"])
        first = facts[0]
        job = first["job"] if len(facts) == 1 else f"{first['job']} and {len(facts) - 1} other job{'s' if len(facts) > 2 else ''}"
        forms = NOTES if first["step"] else NO_STEP_NOTES
        self.notes_said = getattr(self, "notes_said", 0) + 1
        item["text"] = forms[self.notes_said % len(forms)].format(job=job, Job=job[:1].upper() + job[1:], step=first["step"], time=first["time"])
        item["facts"] = facts

    def floor_free(self) -> bool:
        if self.user_speaking or self.vad_speaking or self.reply_pending or self.bot_speaking or self.approving or self.speaking \
                or self.held or self.dictation:
            return False
        if self.asked and (self.asked.get("ended") is None or self.now() - self.asked["ended"] <= ANSWER_SECS):
            return False
        return self.now() - self.last_activity >= QUIET_SECS

    @staticmethod
    def _same_report(a: str, b: str) -> bool:
        """The same words, or nearly (a report the chat wrote twice, or two runs that ended with the same result)."""
        one, two = rules.normal(a), rules.normal(b)
        return bool(one and two) and (one == two or one in two or two in one or difflib.SequenceMatcher(None, one, two).ratio() >= 0.85)

    def _own_report(self, task: dict, ready: list) -> bool:
        return bool(task.get("told")) or any(task["n"] in q["tasks"] for q in ready if q["kind"] in ("result", "failed"))

    def _one_report_each(self, ready: list) -> list:
        """A report that tells what another one tells is one; a report that belongs to none of the call's jobs is not told once every job
        of the call has its own. Whatever is left out is gone from the queue."""
        reports = [q for q in ready if q["kind"] in ("result", "failed")]
        gone = []
        mine = [t for t in self.tasks if t["state"] not in OPEN]
        everyone = bool(self.tasks) and len(mine) == len(self.tasks) and all(self._own_report(t, reports) for t in self.tasks)
        real = lambda q: any(task["n"] in q["tasks"] for task in self.tasks)
        kept = []
        for q in sorted(reports, key=lambda r: (not real(r), r["at"])):          # a report with a job of its own comes first
            if not real(q) and everyone:
                gone.append(q)
            elif any(self._same_report(q["text"], k["text"]) and not (real(q) and real(k)) for k in kept):
                gone.append(q)                                   # two jobs may say the same words; the same report twice is one
            else:
                kept.append(q)
        for q in gone:
            if q in self.queue:
                self.queue.remove(q)
        return [q for q in ready if q not in gone]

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
        ready = self._one_report_each(ready)
        if not ready:
            return None
        ready.sort(key=lambda q: (RANK[q["kind"]], q["at"]))
        item = dict(ready[0])
        self.queue.remove(ready[0])
        text = item["text"]
        if item["kind"] in ("result", "failed"):
            text = self._named_report(item, text)
            others = [q for q in ready[1:] if q["kind"] in ("result", "failed")]
            if others:
                text += " Also, " + self._named_report(others[0], others[0]["text"])
                item["tasks"] = item["tasks"] + others[0]["tasks"]
                self.queue.remove(others[0])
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
        elif self.asked and self.asked.get("kind") == "confirm" and text.rstrip().endswith("?"):
            self.asked = None
        self.line("voice", text)
        return text

    # ------------------------------------------------------------------ what the owner said
    def on_user_turn(self, text: str, started_at: float) -> list | None:
        """Returns what to do when fixed rules settle it, or None to let Haiku answer."""
        if self.paused:
            return []  # nothing heard in a pause is kept or acted on (the layer drops it before it gets here)
        self.user_turns += 1
        self.last_activity = self.now()
        if not self.open_lines:                # words that join an earlier thought keep what was said for it
            self.opener_said = self.opener_noted = False
        mine = self.line("you", text)
        for handler in (self._cancel_window, self._dictation, self._navigate, self._answer_asked, self._unprompted, self._proposed, self._board_question, self._running_question, self._status_question, self._continuation):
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
                                                "state": "working" if self.working() else "idle"},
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
        early = not self._heard_enough(asked, started_at)
        since = ended if ended is not None else asked.get("cut")
        late = since is not None and started_at - since > (hold.CONFIRM_OPEN_SECS if asked["kind"] == "confirm" else ANSWER_SECS)
        if asked["kind"] == "confirm":
            return self._answer_confirm(text, early, late, started_at)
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

    def _began_early(self, asked: dict, at: float) -> bool:
        """Did the speech begin before the question had been played up to its last word? (The voice being cut off later does not change when it began.)"""
        if asked.get("ended") is not None and at > asked["ended"]:
            return False
        need = max(0.6, len(asked["prompt"].rsplit(" ", 1)[0]) / SPOKEN_CHARS_PER_SEC)
        return asked.get("from") is None or at - asked["from"] < need

    def _answer_confirm(self, text: str, early: bool, late: bool, started_at: float | None = None):
        """The answer to "Did you say ...?". `early`: said before the question had named what it is about."""
        asked, said = self.asked, rules.normal(text)
        yes = rules.explicitly_approves(text) or rules.confirms_passing_on(text) or one_voice.said_yes(said)
        answer = yes or rules.sounds_like_an_answer(text)
        if late:
            self.asked = self.read_back = None
            return [("say", "That was a while ago, so I haven't done it. Say it again if you want it.")] if answer else None
        if rules.clearly_refuses(text):
            self.asked = self.read_back = None
            self.line("note", f"Not done: {asked['text']}")
            return [("say", "Okay, I'll leave it.")]
        # The instruction again in their own words counts once the question was heard or had ended, or with a yes in front. Over the first words of the
        # question, with no yes, it may be the voice's own sound coming back (the recogniser writes the instruction itself): that never confirms anything.
        restated = one_voice.restates(text, asked["text"], asked["said"])
        with_yes = rules.normal(text).split()[:1] != rules.normal(rules.without_leading_yes(text)).split()[:1]
        began_early = early if started_at is None else self._began_early(asked, started_at)
        if (restated and (not began_early or with_yes)) or (yes and not early):
            self.asked = self.read_back = None
            return self._send(asked["text"], asked["delivery"], confirmed=True, say=hold.ON_IT, **asked.get("about", {}))  # said when it leaves
        if restated and began_early:
            return self._unclear_confirm(asked)       # asked again short once, then it waits: no loop, nothing sent
        if early and not answer:
            # The owner went on speaking over the question: it stops, and is asked again with the whole sentence, after the usual wait.
            self.asked = None
            joined = hold.join([asked["text"], text])
            self.line("note", "The owner went on: the question is asked again with all the words")
            return self._send(joined, asked["delivery"], utterance=joined, risky=True, **asked.get("about", {}))
        if answer and not one_voice.corrects(said):
            return self._unclear_confirm(asked)
        self.asked = None
        self.line("note", f"Not done: {asked['text']}")
        return None

    def _ask_short(self, asked: dict) -> list:
        action = one_voice.short_action(asked["text"]).rstrip(".!? ")
        asked.update(again=1, ended=None, cut=None, prompt=f"{action[:1].upper()}{action[1:]}: yes or no?", **{"from": None})
        self.line("voice", asked["prompt"])
        return [("say", asked["prompt"])]

    def _unclear_confirm(self, asked: dict):
        """Not a plain yes or no: asked once more in a few words. After that it waits, open, without saying so again."""
        if not asked.get("again"):
            return self._ask_short(asked)
        if asked["again"] == 1:
            asked.update(again=2, known=True, ended=self.now(), prompt="Okay, it waits. Say yes when you want it.")
            self.line("voice", asked["prompt"])
            return [("say", asked["prompt"])]
        return None

    # What the owner asks about the voice's own jobs is answered from the job list at once, without the model: "What is still left to do?" took 2 s of the
    # model's own first word (real calls r13, r13c) against 0.8 s for any other question. Only when the voice's list is the whole truth.
    # "What is left / still open?" is never answered here: the chat's items that were not started are only known to a look back, so the model answers.
    _WORKING = re.compile(r"^(?:and |so |okay |ok )?what (?:are you|are you still) (?:working on|doing)(?: right now| now| at the moment)?$"
                          r"|^(?:and |so |okay |ok )?what(?: jobs)?(?: else)?(?: is| s| are)?(?: still)? (?:going on|running|in progress)(?: right now| now| at the moment)?$")
    _DONE_LIST = re.compile(r"^(?:and |so |okay |ok )?(?:which|what) (?:files|jobs|ones|things|work)? ?(?:have you|are|is|has)? ?(?:finished|done|ready|completed)(?: so far)?$|^what have you (?:finished|made)(?: so far)?$")
    _ABOUT_ONE = (re.compile(r"^(?:and |so |okay |ok )?how (?:is|'s|s|are) (?:the |my )?(.+?)(?: going| doing| coming along| getting on)$"),
                  re.compile(r"^(?:and |so |okay |ok )?how far (?:along )?(?:is|are) (?:the |my )?(.+)$"),
                  re.compile(r"^(?:and |so |okay |ok )?(?:is|are) (?:the |my )?(.+?) (?:done|finished|ready|complete|completed)$"),
                  re.compile(r"^(?:and |so |okay |ok )?(?:has|have) (?:the |my )?(.+?) (?:finished|ended|completed)$"))

    def _sure_of_the_list(self) -> bool:
        """Every piece of work in this chat is one of the voice's jobs, and nothing waits for the owner: only then is the job list the whole answer."""
        snap = self.snapshot
        if not self.tasks or "jobs" not in snap or "runs" not in snap or self.asked or self.approving or self.held or self.button:
            return False
        if snap.get("approvals") or snap.get("questions") or self._unnamed_background(snap):
            return False
        mine = set().union(*(self._messages_of(t) for t in self.tasks)) | {t.get("run_id") for t in self.tasks} | self.report_runs
        busy = ("queued", "preparing", "starting", "running", "waiting")
        if any(r["status"] in busy and r["id"] not in mine and r.get("messageId") not in mine for r in snap.get("runs", [])):
            return False
        if any(t["state"] in ("completed", "failed") and not t.get("told") for t in self.tasks[-8:]):
            return False        # a finished job whose result is not yet told goes with the model's reply, as before: told once, in the same reply
        return not any(t["state"] == "needs you" for t in self.tasks)

    def _spoken_name(self, task: dict) -> str:
        name = self.name_of(task)
        return name if re.match(r"(?:the|a|an|my)\b", name, re.I) else "the " + name

    @staticmethod
    def _listed(names: list) -> str:
        return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]

    def _status_question(self, text: str, started_at: float):
        said = job_board.without_name(rules.normal(text))
        if os.environ.get("VOICE_JOB_ANSWERS") == "0" or not said or len(said.split()) > 9 or not self._sure_of_the_list():
            return None
        workers_known = bool(self.snapshot.get("workersKnown"))
        live_workers = [w for w in self.workers() if not w.get("ended")]
        tasks = self.tasks[-8:]
        open_ = [t for t in tasks if t["state"] in OPEN]
        if (self._WORKING.match(said) and (live_workers or not workers_known)) or (self._DONE_LIST.match(said) and not workers_known):
            return None        # a worker list not read yet is not 'none'; running workers are named by _running_question, else the model answers
        if self._WORKING.match(said):
            running = [t for t in open_ if t["state"] == "running"]
            waiting = [t for t in open_ if t["state"] != "running"]
            if not open_:
                return [("say", "Nothing is running.")]
            parts = []
            if running:
                parts.append("I'm working on " + self._listed([self._spoken_name(t) for t in running]) + ".")
            if waiting:
                names = self._listed([self._spoken_name(t) for t in waiting])
                parts.append(names[0].upper() + names[1:] + (" is" if len(waiting) == 1 else " are") + " waiting for " + ("its" if len(waiting) == 1 else "their") + " turn.")
            self.line("note", "Answered from the job list: what is running")
            return [("say", " ".join(parts))]
        if self._DONE_LIST.match(said):
            done = [self._spoken_name(t) for t in tasks if t["state"] == "completed"]
            failed = [self._spoken_name(t) for t in tasks if t["state"] == "failed"]
            workers = [self._worker_name(w) for w in self.workers() if w.get("ended") and w.get("outcome") == "succeeded"]
            parts = ["Done: " + self._listed(done) + "."] if done else []
            if workers:
                parts.append(f"Finished worker{'s' if len(workers) > 1 else ''}: {self._listed(workers[-4:])}" + (f", and {len(workers) - 4} more." if len(workers) > 4 else "."))
            if failed:
                parts.append("Failed: " + self._listed(failed) + ".")
            self.line("note", "Answered from the job list: what is finished")
            return [("say", " ".join(parts) or "Nothing has finished yet.")]
        for pattern in self._ABOUT_ONE:
            found = pattern.match(said)
            if found:
                named = self._named_by(found.group(1))
                if len(named) != 1:
                    return None
                task = named[0]
                phrase = {"sending": "about to start", "queued": "waiting for its turn", "running": "in progress", "completed": "done",
                          "failed": "not done: it failed", "cancelled": "stopped"}.get(task["state"])
                if not phrase:
                    return None
                step = job_board.step_words(self.activity_of(task)) if task["state"] == "running" else ""
                self.line("note", "Answered from the job list: one job")
                more = f", now {step.rstrip('.')}" if step else ""
                if not step and task["state"] == "running":
                    mins = max(1, int(self.wall() - task["at"]) // 60)
                    more = f", {mins} minute{'s' if mins > 1 else ''} so far, with no newer news"
                return [("say", f"{self._spoken_name(task).capitalize()} is {phrase}{more}.")]
        return None

    def _continuation(self, text: str, started_at: float):
        """The rest of a sentence that left too early: "in a file called water." a moment after "Write a one page note about saving water at home."
        Only when the new speech began at most CONTINUE_SECS after the end of the speech that gave the job, it starts like a continuation and is
        no set phrase ("by the way ...", "on second thought ...") and no question; every other sentence goes to the model as usual.
        It is then that job's change in the owner's words, not a request of its own."""
        if self.button or self.held or self.dictation or self.paused or not self.tasks or not one_voice.is_continuation(text) or self.speech_start_at is None:
            return None
        clean = one_voice.dedupe_sentences(text)
        if _STARTS_NEW.match(clean) and not _NOT_NEW.search(clean):
            return None                                   # "And write a packing list." is a job of its own
        if rules.is_risky(clean):
            return None                                   # hard to undo or reaching other people: it goes the usual way, with its one check
        swallowed = self.swallowed
        if swallowed and swallowed[0] in self.tasks and self.now() - swallowed[1] <= 20.0 and rules.normal(clean).rstrip(".") in rules.normal(swallowed[0]["text"]):
            self.line("note", "The rest of a sentence repeated: it belongs to the job held back as the same")
            return []                                    # the whole sentence was sent before: this half is in it already
        last = self.tasks[-1]
        began = self.speech_start_at - last.get("speech_end", float("-inf"))
        ended_lately = last["state"] in ("completed", "failed") and self.wall() - last.get("ended", float("-inf")) <= CONTINUE_ENDED_SECS
        if (last["state"] not in OPEN and not ended_lately) or last.get("stop_asked") or not (0.0 <= began <= CONTINUE_SECS):
            return None
        title = self.name_of(last)
        part = {"text": f"Add to {title}: {clean}", "kind": "change", "job": last["n"], "title": last.get("title") or ""}
        self.line("note", "The rest of a sentence went to the job it belongs to")
        out = self._send(part["text"], "steer", utterance=clean, kind="change", job=last["n"], title=part["title"])
        return [*out, ("say", one_voice.understood([part]))]

    def _unprompted(self, text: str, started_at: float):
        if rules.wants_only_done(text):
            self.notes_off = True
            self.drop(kind="progress")
            return [("say", "Okay, I'll only tell you when it's done.")]
        waiting = self.snapshot.get("approvals", [])
        # A request left on screen was announced with "say no to refuse", so a plain no still counts.
        plain_no = (not self.asked and len(waiting) == 1 and waiting[0]["id"] in self.left
                    and (getattr(rules, "sounds_like_no", None) or (lambda t: rules.normal(t) in ("no", "nope", "nah", "no thanks")))(text))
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
            if not self.working():
                return []
            question = "Okay. Should the work stop too?"
            self.asked = {"kind": "stop", "ended": None, "prompt": question}
            return [("say", question)]
        return None

    # ------------------------------------------------------------------ what the words ask for (understand.py)
    def _proposed(self, text: str, started_at: float):
        """The answer to "Shall I ...?" or "Which one, ...?". Anything else drops the question and goes the usual way."""
        asked, self.proposal = self.proposal, None
        if not asked or self.wall() - asked["at"] > ANSWER_SECS:
            return None
        said = rules.normal(text)
        parts = asked["parts"]
        if asked.get("stop"):
            going = [t for t in asked["options"] if t["state"] in OPEN]
            chosen = self._chosen(text, going)
            if not chosen and len(going) == 1 and (understand.said_yes(said) or rules.explicitly_approves(text)):
                chosen = going
            if len(chosen) != 1:
                return [("say", "Okay, it carries on.")] if understand.said_no(said) and len(said.split()) <= 4 else None
            return self._stop_job(chosen[0], say=True)
        if asked["options"]:
            chosen = self._chosen(text, asked["options"])
            if len(chosen) != 1:
                return [("say", "Okay, I'll leave it.")] if understand.said_no(said) and len(said.split()) <= 4 else None
            parts = [{**parts[0], "kind": "change", "job": chosen[0]["n"], "title": chosen[0].get("title") or ""}]
        elif understand.said_no(said) and len(said.split()) <= 4:
            return [("say", "Okay, I'll leave it.")]
        elif not (understand.said_yes(said) or rules.explicitly_approves(text)):
            return None
        self.topic = (self.lines[-1] if self.lines else None, [self.name_of(p) for p in parts])
        return self._take(parts, asked["utterance"], "")

    def _chosen(self, text: str, options: list) -> list:
        """The job a short answer to "Which one?" names."""
        words = understand.short_answer(text)
        number = understand.spoken_number(text)
        if number is not None:
            return [t for t in options if t["n"] == number]
        if not words:
            return []
        return [t for t in options if words <= understand.name_words(self.name_of(t) + " " + t.get("text", ""))]

    def _meant(self) -> tuple:
        """What "that one" points at, from the talk before the words now being answered: ("told", None) for something answered aloud,
        else ("jobs", the jobs last named, one or more)."""
        pool = self.tasks[-8:]
        mark, names = self.topic
        earlier = self.lines[:-1] if self.lines and self.lines[-1]["who"] == "you" else self.lines
        for line in reversed(earlier):
            if self.told_aloud and line is self.told_aloud[0]:
                return "told", None
            if line is mark:
                found = [t for t in pool if self.name_of(t) in names]
            else:
                found = understand.named(line["text"], pool, self.name_of) if line["who"] in ("you", "voice") else []
            if found:
                return "jobs", found
        return "jobs", []

    def _referred(self, utterance: str) -> tuple:
        """(job, None) when "that one" / "the other one" / "the first thing" can only mean one job; (None, jobs) when two fit;
        (None, []) when the words name their job or point at none."""
        found = understand.REFERENCE.search(utterance or "")
        pool = self.tasks[-8:]
        if not found or not pool or understand.named(utterance, pool, self.name_of):
            return None, []
        kind, jobs = self._meant()
        if kind == "told":
            return None, []
        if found["nth"]:
            n = 0 if found["nth"].lower() == "first" else 1
            return (self.tasks[n] if n < len(self.tasks) else None), []
        if found["other"]:
            rest = [t for t in pool if t not in jobs and t["state"] != "cancelled"]
            if len(jobs) == 1 and len(rest) == 1:
                return rest[0], []
            return None, rest if len(rest) > 1 else []
        return (jobs[0], []) if len(jobs) == 1 else (None, jobs)

    def _from_told(self, utterance: str) -> list[dict]:
        """An addition to something only answered aloud: it becomes a job that carries what was told."""
        if not self.told_aloud or not understand.adds_to_what_was_told(utterance) or self._meant()[0] != "told":
            return []
        line, question = self.told_aloud
        self.told_aloud = None
        text = f"{' '.join(utterance.split())} (This is about what I told you when you asked \"{short(question, 200)}\": {short(line['text'], 1200)})"
        listed = re.match(r"\W*(?:(?:so|and)\W+)?(?:what|which) (\w+s)\b", question, re.I)     # "What licences do we need?": the licences list
        title = f"the {listed[1].lower()} list" if listed else one_voice.title_from(question)
        return [{"text": text, "own": utterance, "kind": "new", "job": None, "title": title, "risky": False}]

    def _not_asked(self, parts: list[dict], spoken: str, utterance: str) -> list:
        """The words asked for no work: nothing is sent. A change, or words that may be a request, get one short question."""
        self.unasked = True
        self.line("note", "Nothing asked for: not sent")
        if "?" in (spoken or "") or one_voice.is_question(utterance):
            return []
        if _cut_off(utterance):
            return [("say", one_voice.CUT_OFF)]
        change = [p for p in parts if p["kind"] == "change"]
        if not change and not understand.hedged(utterance):
            return []
        part = (change or parts)[0]
        self.proposal = {"parts": [part], "utterance": utterance, "options": [], "at": self.wall()}
        name = self.name_of(part)
        self.own_question = f"Shall I add that to {name}?" if part["kind"] == "change" else f"Shall I start on {name}?"
        return [("say", self.own_question)]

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

    def resume(self, opening: str = "I'm listening.") -> list:
        """The voice listens again: it says so, tells that a permission question waits, and offers (only offers) to read a
        reply that came in during the pause."""
        self.paused = False
        self.last_activity = self.now()
        mark, self.reply_mark = self.reply_mark, None
        held = [q for q in self.queue if q.get("held")]
        last = self.snapshot.get("lastReply") or ""
        fresh = bool(held) or (mark is not None and bool(last) and digest(last) != mark)
        parts = [opening]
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
    def _deliver(self, text: str, delivery: str = "steer", *, kind: str = "new", job: int | None = None, title: str = "") -> list:
        """The request goes to the chat. Called only by the gate (hold.py), once the owner has been silent long enough.

        It joins the running turn (steer): the chat reads it at once, and Orca moves the command or agent that is running into the
        background first, so nothing is broken off. Waiting for the turn to end (queue) would let a short job wait for a long one."""
        about = self.job(job) if kind != "new" else None
        if kind == "new" and self._again({"kind": "new", "text": text}):
            return []                                     # the same job word for word a moment ago: one job
        if kind == "new" and not title:
            title = one_voice.title_from(text)            # every job has a name from the moment it is made; a number is never one
        if kind == "stop" and (about is None or about["state"] not in OPEN):
            return []                                     # nothing to stop: it never starts a job of its own
        kind = kind if about else "new"
        mode = "queue" if self._waits_its_turn(kind, about) else "steer"
        if about is None:
            number = self._next_number()
            asks = one_voice.is_question(text) or bool(_FIND_OUT.match(text)) or title.startswith("your question")
            task = {"question": asks, "n": number, "text": text, "title": title, "state": "sending", "at": self.wall(), "told": False, "run_id": None,
                    "turns": self.user_turns, "speech_end": self.speech_end_at,
                    "unseen": self.first_state,
                    "not_mine": [c.get("id") for c in self.snapshot.get("jobs") or [] if isinstance(c, dict)]}
        else:
            task = about
        if task.get("title") in self.__dict__.get("flaws", ()):
            self.flaws.discard(task["title"])
            task["flaw"] = True          # its note tells the chat to write it down and fix it (one_voice.job_note)
        others = [t for t in self.open_tasks() if t is not task]
        command = self.command("send", text=text, mode=mode, call=[] if self.server_keeps_lines else said_in_call.since_last_request(self.lines), job=self._job_note(kind, task, others))
        cid = command[1]["id"]
        if kind == "stop" and about is not None:
            self.sent[cid]["stop_of"] = about["n"]
        if about is None:
            task["id"] = cid
            self.tasks.append(task)
            del self.tasks[:-40]
        else:
            task.setdefault("also", []).append(cid)
            task.setdefault("unread", []).append(cid)
            task["unread_at"] = self.now()
            if kind == "stop":
                task.update(state="cancelled", ended=self.wall(), told=True, stop_at=self.now())
            else:
                task.pop("stop_asked", None)
                task.pop("stop_at", None)
                task.setdefault("changes", []).append(text)
                task["changed_at"] = self.wall()
                child = self.child_of(task)
                if child and child.get("ended"):     # its result is the old one: the change gives a new one, with or without an agent
                    task["past_agents"] = [*task.get("past_agents", []), child.get("id")][-10:]
                # A finished job that is changed is open again, and gets a new report.
                self.queue = [q for q in self.queue if q["kind"] not in ("result", "failed") or q["tasks"] != [task["n"]]]
                task.update(state="queued" if task["state"] not in OPEN else task["state"], told=False, turns=self.user_turns)
                task.pop("agent_over", None)
                task.pop("behind", None)
                task.pop("handed_over", None)
        what = {"stop": "a stop of", "change": "a change to"}.get(kind, "a new job,")
        self.note_done(f"{what} job {task['n']}, {self.name_of(task)}: \"{short(text, 120)}\"")
        line = self.line("sent", text)
        if line:
            self.sent_lines[cid] = line
            for old in list(self.sent_lines)[:-40]:
                del self.sent_lines[old]
        return [command]

    def note_done(self, what: str) -> None:
        """What really left for the chat, for the speaking model's next turn: it may claim no more than this."""
        self.done_since = [*self.done_since, what][-8:]

    def take_done(self) -> list[str]:
        done, self.done_since = self.done_since, []
        return done

    def _waits_its_turn(self, kind: str, about: dict | None) -> bool:
        if about is not None and about["state"] == "queued" and about.get("run_id", "") and str(about["run_id"]).startswith("queued:"):
            return True      # the job itself still waits: its change must not come before it
        model = str(self.snapshot.get("model") or "").lower()
        return kind == "new" and bool(re.match(r"(codex|gpt|o\d|gemini|grok)", model))   # they have no agents of their own beside a turn

    def _stop_work(self) -> list:
        # The jobs of this call, each by itself. Only with none of them open does "the work" mean whatever else runs in the chat.
        going = self.open_tasks()
        out = [o for task in going for o in self._stop_job(task)] if going else self._stop_all()
        return [*out, ("say", "Stopping the work.")] if out else [("say", "Nothing is running right now.")]

    def _stop_all(self) -> list:
        """Everything in this chat: its turn, and every agent behind it, whoever started it. The turn's interrupt alone already stops all
        background agents (Claude Code does that), so this is only for a stop of everything, never for a stop of one job."""
        run = self.active_run()
        out = [self.command("interrupt", runId=run["id"])] if run else []
        if self.snapshot.get("background") or any(not c.get("ended") and not c.get("worker") for c in self.snapshot.get("jobs") or []):
            out.append(self.command("stop_background"))
        return out

    def _going_on(self, task: dict) -> bool:
        """The chat is still working on this job (its agent runs, or a turn about it runs), whatever it was told."""
        child = self.child_of(task)
        if child and not child.get("ended"):
            return True
        mine = self._messages_of(task)
        return any(r["status"] in ("running", "waiting", "starting", "preparing") and (r.get("messageId") in mine or r["id"] == task.get("run_id"))
                   for r in self.snapshot.get("runs", []))

    def _drop_waiting(self, utterance: str, parts: list) -> list:
        """A stop for a job that has not left yet (it is in the gate, or in this very reply): only that job is not started; nothing that runs
        is touched. The names of the jobs dropped; `parts` (this reply's requests) is cleared of them in place."""
        said = one_voice.dedupe_sentences(utterance)
        clause = _stems(" ".join(m.group(0) for m in _STOP_CLAUSE.finditer(said)))
        held = [h for h in (self.held, *self.backlog, self.taken) if h]
        waiting = [p for h in held for p in (h, *h["extra"]) if p["kind"] == "new"] + [p for p in parts if p["kind"] == "new"]
        if not waiting:
            return []
        score = lambda job: len(_stems(job.get("title") or one_voice.title_from(job.get("text"))) & clause)
        best = max(map(score, waiting))
        if best and best > max(map(score, self.tasks[-8:]), default=0):
            names = {p["title"] for p in waiting if score(p) == best}
        elif not clause and not self.open_tasks() and len({p["title"] for p in waiting}) == 1:
            names = {waiting[0]["title"]}              # "stop that", and only one job it can be
        else:
            return []
        if len(names) != 1:
            return []

        def rest(h):
            left = [p for p in (h, *h["extra"]) if not (p["kind"] == "new" and p["title"] in names)]
            if len(left) == 1 + len(h["extra"]):
                return h
            return {**h, **{k: left[0][k] for k in ("text", "kind", "job", "title", "risky")}, "extra": left[1:]} if left else None

        if self.held:
            self.held = rest(self.held)
        self.backlog[:] = [r for r in map(rest, self.backlog) if r]
        if self.taken and not parts:
            kept, self.taken = rest(self.taken), None
            if kept:                                   # taken back only to be answered with these words: the others are still wanted
                self._send(kept["text"], kept["delivery"], utterance=kept["utterance"], risky=kept["risky"], lead=kept["lead"],
                           kind=kept["kind"], job=kept["job"], title=kept["title"], extra=kept["extra"])
        parts[:] = [p for p in parts if not (p["kind"] == "new" and p["title"] in names)]
        return sorted(names)

    def _stoppable(self, task: dict | None) -> bool:
        """Is there something to stop? An open job: yes. A job stopped a while ago that the chat has not followed and that goes on: yes,
        it is open again. A job that is over, or stopped a moment ago: no."""
        if task is None:
            return False
        if task["state"] in OPEN:
            return True
        if task["state"] == "cancelled" and self.now() - task.get("stop_at", self.now()) >= STOP_AGAIN_SECS and self._going_on(task):
            task.update(state="running")
            for key in ("ended", "told", "stop_asked", "stop_at"):
                task.pop(key, None)
            return True
        return False

    def _queued_run(self, task: dict) -> dict | None:
        """The chat's queue holds this job's message and its turn has not begun: the waiting message itself (its id starts with "queued:")."""
        mine = self._messages_of(task)
        return next((r for r in self.snapshot.get("runs", []) if r["status"] == "queued" and str(r["id"]).startswith("queued:")
                     and (r.get("messageId") in mine or r["id"] == task.get("run_id"))), None)

    def _stop_job(self, task: dict, say: bool = False) -> list:
        """One job of several, and nothing else: never the interrupt of the chat's turn, which would stop the others too. A message that waits
        in the chat's queue is taken out of it (cancel_queued); an agent is stopped by its task id; a job the chat does in its own turn is told
        to stop in a message. `say`: "I'm stopping X." is said, and only when something really goes out (or is certain to leave)."""
        name = self.name_of(task)
        if task["state"] not in OPEN or (task.get("stop_asked") is not None and self.now() - task["stop_asked"] < STOP_AGAIN_SECS):
            return []                                    # over, already stopped, or a stop is already on its way
        words = [("say", f"I'm stopping {name}.")] if say else []
        queued = self._queued_run(task) or ({"id": task["run_id"]} if task["state"] == "queued" and str(task.get("run_id") or "").startswith("queued:") else None)
        if queued:
            task.update(state="cancelled", told=True, ended=self.wall(), stop_at=self.now())      # waiting in the queue: only taken out, no message goes
            command = self.command("cancel_queued", runId=queued["id"])
            self.sent[command[1]["id"]]["job"] = task["n"]
            task["cancel_queued"] = {"run": queued["id"], "at": self.now()}
            self.note_done(f"a stop of job {task['n']}, {name}")
            return [command, *words]
        child = self.child_of(task)
        if child and not child.get("ended") and child.get("id") and not child.get("worker"):     # a worker is stopped by the chat, when told
            was = {k: task[k] for k in ("state", "ended", "told") if k in task}     # kept until the chat has said yes
            task.update(state="cancelled", ended=self.wall(), told=True, stop_at=self.now())
            out = self.command("stop_background", taskId=child["id"])
            self.sent[out[1]["id"]]["job"], self.sent[out[1]["id"]]["was"] = task["n"], was
            self.note_done(f"a stop of job {task['n']}, {name}")
            return [out, *words]
        task["stop_asked"] = self.now()
        return self._send(f"Stop {name}.", "steer", confirmed=True, kind="stop", job=task["n"], title=task.get("title", ""),
                          say=words[0][1] if words else None)

    def _still_there(self, task: dict) -> bool:
        """After a cancel_queued: the message is still in the chat's queue, or its turn has begun. The chat did not take it out."""
        mine, queued = self._messages_of(task), (task.get("cancel_queued") or {}).get("run")
        return any((r["id"] == queued and r["status"] == "queued") or (r.get("messageId") in mine and r["status"] in ("running", "waiting", "starting", "preparing"))
                   for r in self.snapshot.get("runs", []))

    def _stop_by_message(self, task: dict) -> list:
        """The waiting message could not be taken out of the queue: the chat is told to stop the job, in a message, once. Nothing is said for it:
        "I'm stopping X." was said when the stop was ordered, and only a stop that really fails is told afterwards."""
        task.pop("cancel_queued", None)
        task.update(state="running")
        for key in ("ended", "told", "stop_at"):
            task.pop(key, None)
        task["stop_asked"] = self.now()
        name = self.name_of(task)
        return self._send(f"Stop {name}.", "steer", confirmed=True, kind="stop", job=task["n"], title=task.get("title", ""))

    def _stop_target(self, number, utterance: str):
        """Which job a stop is about, from the owner's words alone; the model's number is never trusted. The job they name (by name or number);
        for "stop it" and the like the one just stopped, or the only open job. Anything else: no job, and the owner is asked."""
        clean = understand.without_negated_stops(one_voice.dedupe_sentences(utterance))
        said_number = understand.spoken_number(clean)
        if said_number is not None:
            return self.job(said_number)
        words = understand.stop_object(clean)
        if words is None or words:
            # the owner named something (or gave no word of stopping): that one job, or a question, never the only one that runs
            if words is None:
                fits = self._named_jobs(clean)
            else:
                pool = self.tasks[-8:]
                fits = ([t for t in pool if words <= understand.name_words(self.name_of(t))]
                        or [t for t in pool if words <= understand.name_words(self.name_of(t) + " " + t["text"])])
                if len(fits) > 1 and len([t for t in fits if t["state"] in OPEN]) == 1:
                    fits = [t for t in fits if t["state"] in OPEN]
            return fits[0] if len(fits) == 1 else None
        recent = self._recent_stops()
        if len(recent) == 1 and one_voice.stop_intent(clean):
            return recent[0]
        going = self.open_tasks()
        return going[0] if len(going) == 1 else None

    def _stop_question(self, going: list) -> str:
        if len(going) > 1:
            return self._which("stop", going)
        return f"Do you mean {self.name_of(going[0])}?" if going else one_voice.NOT_UNDERSTOOD

    def _ask_stop(self, going: list, utterance: str, spoken: str) -> list:
        """One short question with the names; the answer is carried out by rule (_proposed), so it is asked once."""
        if going:
            self.proposal = {"stop": True, "options": going[-3:], "parts": [], "utterance": utterance, "at": self.wall()}
        return [] if "?" in (spoken or "") and going else [("say", self._stop_question(going))]

    def _withdraw_stop(self, number: int):
        """The owner changed their mind about a job whose stop has not left yet: the stop is taken back, the job goes on."""
        task = self.job(number)
        if task:
            task.pop("stop_asked", None)
        for h in [self.held, *self.backlog]:
            if h:
                h["extra"] = [e for e in h["extra"] if not (e["kind"] == "stop" and e["job"] == number)]
        if self.held and self.held["kind"] == "stop" and self.held["job"] == number:
            rest = self.held["extra"]
            self.held = {**self.held, **rest[0], "extra": rest[1:]} if rest else None
        self.backlog[:] = [h for h in self.backlog if not (h["kind"] == "stop" and h["job"] == number)]

    # What the speaking model writes. The old names are still understood.
    @staticmethod
    def _is_cancel_phrase(text: str) -> bool:
        """Nothing but a cancel phrase ("Drop it.", "Cancel that.", "Never mind."): never a request of its own. "Drop the second lift." is one."""
        text = one_voice.plain_words(text)
        return rules.normal(one_voice.dedupe_sentences(text)) in hold._CANCEL or rules.is_bare_stop(text)

    def _requests_in(self, actions: list[dict], utterance: str = "", referred: dict | None = None) -> list[dict]:
        parts = []
        lines = [a for a in actions if a.get("name") in ("start_work", "send_to_agent", "change_work") and isinstance(a.get("input"), dict)
                 and one_voice.strip_markers(str(a["input"].get("text", ""))).strip()]
        for action in actions:
            name, data = action.get("name"), action.get("input") or {}
            if name not in ("start_work", "send_to_agent", "change_work") or not isinstance(data, dict):
                continue
            text = one_voice.strip_markers(str(data.get("text", ""))).strip()   # never cut: a message that is too long is said so (hold.py)
            if not text or one_voice.is_not_an_order(text) or self._is_cancel_phrase(text):
                continue                                 # nothing left after the voice's own marker lines, or no request at all
            about = None
            title = one_voice.job_name(data.get("title"))
            if name == "change_work" or data.get("delivery") == "steer":
                how, found = (("job", referred) if referred is not None and len(lines) == 1
                              else self._resolve(data.get("job"), text, utterance if len(lines) == 1 else ""))
                if how == "other":
                    self.asking = f"Do you mean {self.name_of(found)}?"
                    part = {"text": text, "kind": "change", "job": found["n"], "title": found.get("title") or "", "risky": False}
                    self.proposal = {"parts": [part], "utterance": utterance or text, "options": [], "at": self.wall()}
                    continue
                if how == "ask":
                    self.asking = self.asking or found      # which one is not clear: nothing is sent, one short question is asked
                    part = {"text": " ".join(utterance.split()) or text, "kind": "change", "job": None, "title": "", "risky": False}
                    self.proposal = {"parts": [part], "utterance": utterance or text, "options": self.options, "at": self.wall()}
                    continue
                if how == "job":
                    about = found
                else:
                    title = title or found
                    if len(lines) == 1 and utterance and not one_voice.is_not_an_order(utterance):
                        text = " ".join(utterance.split())             # the whole joined sentence; with several lines each keeps its own words
            title = (about or {}).get("title") or title or one_voice.title_from(text)
            if name == "start_work" and data.get("about") == "voice_flaw" and voice_history.owner_call:
                self.__dict__.setdefault("flaws", set()).add(title)
            part = {"text": text, "kind": "change" if about else "new", "job": about["n"] if about else None, "title": title, "risky": False}
            if not any((p["text"], p["job"]) == (text, part["job"]) for p in parts):
                parts.append(part)
        return parts

    def _named_by(self, *stages: str) -> list:
        """The job these words name: the one that has the most words of its title in them (then, only if no title matches, of its own words), the
        owner's words first and the text of the line only when they name none. Equal best are all returned; none named, nothing."""
        pool = self.tasks[-8:]
        titles = [(t, _stems(t.get("title") or one_voice.title_from(t.get("text")))) for t in pool]
        texts = [(t, _stems(t.get("text"))) for t in pool]
        for words in stages:
            if not words or not words.strip():
                continue
            said = _stems(words)
            for table in (titles, texts):
                scores = [(len(stems & said), t) for t, stems in table]
                best = max((s for s, _ in scores), default=0)
                if best:
                    return [t for s, t in scores if s == best]
        return []

    def _which(self, verb: str, tasks: list) -> str:
        names = [self.name_of(t) for t in tasks[-3:]]
        return f"Which one should I {verb}, " + (", ".join(names[:-1]) + " or " + names[-1] if len(names) > 1 else names[0]) + "?"

    def _resolve(self, number, text: str, owner: str) -> tuple:
        """What a change line means, by the owner's words first and the model's number last. ("job", task): it changes that job. ("new", title): it
        is a new job with the whole sentence. ("ask", question): which one is not clear, nothing is sent. When unsure it never attaches."""
        said = " ".join(one_voice.dedupe_sentences(owner or "").split()) or text
        change = bool(_CHANGE_WORDS.search(said) or _CHANGE_WORDS.search(text))
        task = self.job(number) if number is not None else None
        if _STARTS_NEW.match(said) and not _NOT_NEW.search(said):
            return "new", self._new_title(said)                    # "Write a note about water. Make it short." is a new job whatever the number
        self.options = []
        spoken_number = understand.spoken_number(said)
        if spoken_number is not None and self.job(spoken_number):
            return "job", self.job(spoken_number)
        named = self._named_by(said)                              # the owner's words only, never the model's
        if len(named) == 1:
            return "job", named[0]
        if len(named) > 1:
            self.options = named[-3:]
            return "ask", self._which("change", named)
        if change:
            going = self.open_tasks()
            recent = self._recent_stops()
            if len(recent) == 1 and not understand.changes_something_else(said):
                return "job", recent[0]                            # "no wait, make it shorter" just after its stop
            if len(going) == 1 and understand.changes_something_else(said):
                return "other", going[0]                           # "the invoice", and the only job is the report
            if len(going) == 1:
                return "job", going[0]                             # "make it shorter", and one job runs
            if not going and len(self.tasks) == 1 and task is not None:
                return "job", task
            several = going or self.tasks[-3:]
            if len(several) > 1:
                self.options = several[-3:]
                return "ask", self._which("change", several)
        return "new", self._new_title(said)

    def _new_title(self, said: str) -> str:
        taken = self.taken
        given = ""
        if taken:
            given = taken["title"] if taken["kind"] == "new" else next((e["title"] for e in taken["extra"] if e["kind"] == "new"), "")
        return given or one_voice.title_from(said)

    def _grown_jobs(self, parts: list[dict]) -> list[dict]:
        """A job that has already left and is now written again with its own words in front and more behind ("Write a note about water." left,
        then the whole "Write a note about water. In a file called water.") is the same job: the new words are its change, never a second job."""
        out = []
        for part in parts:
            task = self._grown_from(part)
            if task:
                tokens = part["text"].split()
                rest = " ".join(tokens[len(task["text"].split()):])
                title = self.name_of(task)
                out.append({"text": f"Add to {title}: {rest}", "kind": "change", "job": task["n"], "title": task.get("title") or "", "risky": False})
                self.line("note", "A job that had left was written again with more words: the new words are its change")
            else:
                out.append(part)
        return out

    def _grown_from(self, part: dict) -> dict | None:
        if part["kind"] != "new":
            return None
        mine = [re.sub(r"\W", "", w).lower() for w in part["text"].split()]
        for task in reversed(self.open_tasks()):
            old = [re.sub(r"\W", "", w).lower() for w in str(task["text"]).split()]
            if (old and len(mine) > len(old) and mine[:len(old)] == old and not task.get("stop_asked")
                    and self.wall() - task["at"] < GROWN_SECS):
                return task
        return None

    def _again(self, part: dict) -> dict | None:
        """The job this one only repeats, word for word, a moment after it was given: one job, not two. The same for a change."""
        said = rules.normal(part["text"])
        if part["kind"] == "change":
            task = self.job(part["job"])
            return task if task and task.get("changes") and rules.normal(task["changes"][-1]) == said \
                and self.wall() - task.get("changed_at", 0) < SAME_AGAIN_SECS else None
        return next((t for t in self.open_tasks() if part["kind"] == "new" and rules.normal(t["text"]) == said and not t.get("stop_asked")
                     and self.wall() - t["at"] < SAME_AGAIN_SECS), None)

    def _recent_stops(self) -> list:
        """Jobs whose stop was ordered a moment ago (15 s): "Drop it." right after it is about them."""
        now = self.now()
        return [t for t in self.tasks[-8:] if now - max(t.get("stop_at", float("-inf")), t.get("stop_asked") or float("-inf")) < 15.0]

    def _named_jobs(self, utterance: str) -> list:
        """The jobs (of the last eight) these words name: the best match by the words of the job's name, never by a number."""
        return self._named_by(utterance)

    def _claim_without_line(self, spoken: str, utterance: str):
        """None when nothing here applies; else (parts, outputs)."""
        clean = one_voice.dedupe_sentences(utterance)
        fragment = one_voice.is_fragment(clean) and (not (spoken or "").strip() or bool(CHECKING.search(spoken or "")) or one_voice.claims_stop_or_change(spoken))
        claim = one_voice.unsettled_claim(utterance, spoken)      # never for a question or a remark: they are answered, not sent
        if not fragment and not claim:
            return None
        if claim and one_voice.stop_intent(clean):
            dropped = self._drop_waiting(clean, [])
            if dropped:
                return ([], [("say", f"Okay, I won't start {dropped[0]}.")])
        going = self.open_tasks()
        if fragment and not claim:
            # "15 instead of 10": the job that has the 10 in it, if exactly one
            figures = one_voice.numbers(clean.lower().split(" instead of ")[-1].split(" rather than ")[-1])
            fits = [t for t in going if figures and figures & one_voice.numbers(t["text"] + " " + " ".join(t.get("changes", [])))]
            if len(fits) == 1:
                job = fits[0]
                text = f"For {job.get('title') or 'that job'}: {clean}"
                if job.get("changes") and rules.normal(job["changes"][-1]) == rules.normal(text) and self.wall() - job.get("changed_at", 0) < SAME_AGAIN_SECS:
                    return ([], [("say", "I'm on that already.")])      # the same half sentence again: one change
                return ([{"text": text, "kind": "change", "job": job["n"], "title": job.get("title") or "", "risky": False}], [])
            return ([], [("say", one_voice.NOT_UNDERSTOOD)])
        if one_voice.stop_intent(clean):
            if understand.stop_object(understand.without_negated_stops(clean)) is None:
                return ([], [("say", "Okay, it carries on.")])
            job = self._stop_target(None, clean)
            if job is None:
                return ([], [] if self._recent_stops() and not going else self._ask_stop(going, clean, spoken))
            if job in self._recent_stops():
                return ([], [])
            title = self.name_of(job)
            if not self._stoppable(job):
                what = "stopped" if job["state"] == "cancelled" else "finished"
                return ([], [("say", f"{title[:1].upper() + title[1:]} was already {what}.")])
            return ([], self._stop_job(job, say=True))
        named = self._named_jobs(clean)
        recent = self._recent_stops()
        if len(named) == 1:
            job = named[0]
        elif not named and len(recent) == 1 and one_voice.stop_intent(clean):
            # "Drop it." a moment after a stop (one sentence heard as two): it is the job that was just stopped, not another one
            return ([], [])                              # nothing more is sent, nothing more is said
        elif not named and len(going) == 1:
            job = going[0]
        else:
            return ([], [("say", one_voice.NOT_UNDERSTOOD)])
        title = self.name_of(job)
        if one_voice.stop_intent(clean):
            if not self._stoppable(job):
                what = "stopped" if job["state"] == "cancelled" else "finished"
                return ([], [("say", f"{title[:1].upper() + title[1:]} was already {what}.")])
            return ([], self._stop_job(job, say=True))
        if one_voice.change_intent(clean) and job in going:
            return ([{"text": clean, "kind": "change", "job": job["n"], "title": job.get("title") or "", "risky": False}], [])
        return ([], [("say", one_voice.NOT_UNDERSTOOD)])

    _RUNNING = re.compile(r"^\W*(?:(?:ok|okay|right|sure|well|and|so)\W+)?(?:the |your )?(?P<name>[^,.;:?!]{3,60}?) (?:is|are) still (?:being (?:written|made|worked on|done|prepared)|"
                          r"going|running|in progress|under way|underway|on)\b", re.I)

    def _claims_a_job_that_is_not_there(self, spoken: str) -> str | None:
        """"The water note is still being written." about a job the voice never sent: its name, when no job of that name is in the list."""
        found = self._RUNNING.match(spoken or "")
        if not found:
            return None
        words = {w for w in re.findall(r"[a-z]{3,}", found.group("name").lower()) if w not in ("the", "and", "job", "your", "feasibility")} or \
            set(re.findall(r"[a-z]{3,}", found.group("name").lower()))
        for t in self.tasks[-8:]:
            title = set(re.findall(r"[a-z]{3,}", str(t.get("title") or t.get("text") or "").lower()))
            if t["state"] in OPEN and words & title:
                return None
        return found.group("name").strip()

    def _with_opener(self, words: str) -> str:
        """"Okay." is never a line of its own: it is the start of the first line of the reply."""
        if self.opener_said and not self.opener_noted and (words or "").strip():
            self.opener_noted = True
            return one_voice.OPENER + " " + words
        return words

    def opener_wanted(self, utterance: str, looks_whole: bool = True) -> bool:
        """May "Okay." be played now for these words? Not in a pause, not for a question, a risky or a doubtful sentence, and not twice for
        one thought."""
        return bool(self.opener_on and not self.opener_said and not self.paused and self.current and not self.asked and not self.dictation
                    and one_voice.wants_opener(utterance, looks_whole))

    def _told_in_reply(self, spoken: str):
        """A finished job whose result the reply has just told, by its name, is told: it is not said again by itself."""
        words = (spoken or "").lower()
        offered, self.offered = set(self.offered), []
        for q in list(self.queue):
            if q["kind"] not in ("result", "failed") or not q["tasks"] or not set(q["tasks"]) <= offered:
                continue
            mine = [t for t in self.tasks if t["n"] in q["tasks"]]
            # "your", "question" and "about" name nothing: a reply that only holds those words has not told the answer
            if all(any(w in words for w in _subject(t.get("title"), 4) or [str(t.get("title") or "no name").lower()]) for t in mine):
                self.queue.remove(q)
                for t in mine:
                    t["told"] = True

    def on_reply(self, spoken: str, actions: list[dict], utterance: str) -> list:
        held_claim, self.held_claim = self.held_claim, False
        looked_up, self.looked_up = self.looked_up, False
        missing = self._claims_a_job_that_is_not_there(spoken) if not (actions or self.held) else None
        before = next((l["text"] for l in reversed(self.lines) if l["who"] == "voice"), "")
        referred, two = self._referred(utterance)
        told = self._from_told(utterance)
        self.answers_to = before if before.rstrip().endswith("?") and "Did you say" not in before else ""
        self.noting = bool(actions) and all((a.get("input") or {}).get("about") == "voice_flaw" for a in actions if isinstance(a.get("input") or {}, dict))
        if self.asked and self.asked.get("kind") == "confirm" and (spoken or "").rstrip().endswith("?"):
            self.asked = None        # a newer question: a yes now is its answer, not the older one's
        voiced = self.line("voice", self._with_opener(one_voice.after_opener(spoken) if self.opener_said else spoken))
        self._told_in_reply(spoken)
        out = []
        self.asking = ""
        parts = self._requests_in(actions, utterance, referred)
        parts = self._grown_jobs(parts)
        if told:
            parts, self.asking, self.proposal = told, "", None
        worker_stop = bool(utterance) and self._stops_a_worker(utterance)
        if worker_stop:
            parts, actions = [], [a for a in actions if a.get("name") not in ("stop_work", "cancel_task", "start_work", "change_work", "send_to_agent")]
            out.append(("say", self.WORKERS_FROM_PAGE))
        if utterance and (one_voice.is_not_an_order(one_voice.dedupe_sentences(one_voice.plain_words(utterance))) or job_board.asks_only(utterance)):
            parts = []          # the owner's words ask for nothing ("No need to do anything."): whatever job the model made of them is not sent
            if self.asking:
                self.asking, self.proposal = "", None
        about_job = bool(utterance and understand.named(utterance, self.tasks[-8:], self.name_of))
        flaw = any((a.get("input") or {}).get("about") == "voice_flaw" for a in actions)
        # a short answer to the model's own question ("The one for the kitchen.") asks for what the question was about
        answered = (before.rstrip().endswith("?") and before != self.own_question and len((utterance or "").split()) <= 12
                    and not understand.said_no(rules.normal(utterance or "")))
        unasked = bool(utterance and not worker_stop and not flaw and not answered and not understand.asks(utterance, about_job)) and bool(parts)     # nothing to hold back: a claim with no line is dealt with as before
        if unasked:
            if self.asking:
                self.proposal = None
            out.extend(self._not_asked(parts, spoken, utterance))
            parts, self.asking = [], ""
        elif two and parts:
            self.proposal = {"parts": [{**parts[0], "text": " ".join(utterance.split())}], "utterance": utterance, "options": two, "at": self.wall()}
            self.asking = self._which("change", two)
            parts = []
        if self.asking and not parts:
            out.append(("say", self.asking))
        again = [p for p in parts if self._again(p)]
        for p in again:
            held_as = self._again(p)
            if held_as:
                self.swallowed = (held_as, self.now())
        parts = [p for p in parts if p not in again]
        for part in parts:
            if part["kind"] == "change" and part["job"] is not None:
                self._withdraw_stop(part["job"])      # "no wait, make it shorter instead": the stop is taken back, the job goes on
        for action in actions:
            name, data = action.get("name"), action.get("input") or {}
            if not isinstance(data, dict):
                continue
            if name == "stop_work":
                if rules.is_bare_stop(utterance):
                    continue
                said = one_voice.dedupe_sentences(utterance)
                kept = understand.without_negated_stops(said)
                if kept != said and understand.stop_object(kept) is None:
                    if one_voice.unsettled_claim(utterance, spoken) or held_claim:
                        out.append(("say", "Okay, it carries on."))     # "Don't stop ..." never stops anything
                    continue
                said = kept
                told = bool(held_claim or one_voice.unsettled_claim(utterance, spoken))      # the model's own words were held back: only what is true is said
                every = bool(re.search(r"\bevery ?thing\b", said, re.I)) and not self._named_jobs(said)
                several = bool(re.search(r"\b(?:all of (?:it|them)|all (?:the )?(?:jobs|work|of)|both|every job)\b", said, re.I))
                dropped = [] if every else self._drop_waiting(said, parts)
                if dropped:
                    out.append(("say", f"Okay, I won't start {dropped[0]}."))
                elif data.get("job") is None and (every or (several and not self.open_tasks())):
                    stopped = self._stop_all()                 # the owner said everything
                    out.extend(stopped)
                    if stopped and told:
                        out.append(("say", "I'm stopping everything."))
                    if any(not w.get("ended") for w in self.workers()):
                        out.append(("say", self.WORKERS_FROM_PAGE))
                elif data.get("job") is None and several:
                    for task in self.open_tasks():             # "both", "all the jobs": the jobs of this call, each by itself
                        out.extend(self._stop_job(task, say=told))
                elif data.get("job") is None and not self.open_tasks():
                    # No job of this call to stop (a new call, or all are over): what else runs in the chat is not stopped by this.
                    if self.working() and not self._recent_stops():
                        out.append(("say", "No job from this call is running. Say stop everything to stop all the work."))
                else:
                    task = self._stop_target(data.get("job"), utterance)     # a stop takes no "that one" from the talk: it is asked
                    if task is None:
                        out.extend(self._ask_stop(self.open_tasks(), utterance, spoken))     # no name, or another: asked, never everything
                    elif self._stoppable(task):
                        out.extend(self._stop_job(task, say=told))     # only this one, by its own agent's id or by its name
                    elif task in self._recent_stops():
                        pass                                  # the second half of "Never mind the packing list. Drop it.": already on its way, nothing more said
                    elif not re.search(r"already|finished|done|stopped|over|ready", spoken or "", re.I):
                        what = {"cancelled": "stopped"}.get(task["state"], "finished")
                        name = self.name_of(task)
                        out.append(("say", f"{name[:1].upper() + name[1:]} was already {what}."))
            elif name == "cancel_task":
                task = self._stop_target(data.get("number"), utterance)
                if task in self.open_tasks():
                    out.extend(self._stop_job(task))
                elif task is None and self.open_tasks() and understand.stop_object(understand.without_negated_stops(utterance)) is not None:
                    out.extend(self._ask_stop(self.open_tasks(), utterance, spoken))
            elif name == "quiet_notes":
                self.notes_off = True
                self.drop(kind="progress")
        # A claim to have stopped, dropped or changed something with no valid stop or change line behind it, and a half sentence that is only a
        # change ("15 instead of 10"): the owner's own words decide which job, or the voice asks back. Nothing is claimed that did not happen.
        handled = False
        cancelled_only = bool(utterance and self._is_cancel_phrase(utterance) and not rules.is_bare_stop(utterance)
                              and not any(a.get("name") == "stop_work" for a in actions))
        if cancelled_only:
            # The owner only said a cancel phrase and the model wrote no stop line: it is never a request of its own, however the model took it.
            parts, again = [], []
            wrote = any(a.get("name") in ("start_work", "change_work", "send_to_agent") for a in actions)
            strong = rules.normal(one_voice.dedupe_sentences(utterance)) in _STRONG_CANCEL
            if len(self._recent_stops()) == 1:
                handled = True                            # the second half of a stop: already on its way, nothing more is sent or said
            elif self.held or self.backlog:
                handled = True
                self.drop_held()
                out.append(("say", hold.DROPPED))
            elif wrote:
                handled = True
                going = self.open_tasks()
                if strong:                                # "drop it", "cancel that": the model took it for work; it cancels, if that is clear
                    if len(going) == 1:
                        out.extend(self._stop_job(going[0], say=True))
                    elif len(going) > 1:
                        out.append(("say", one_voice.NOT_UNDERSTOOD))
                # "never mind", "forget it": nothing is stopped and nothing is sent; a long job never dies of them
            # no line at all: the model's own words stand; only a claim of a stop is settled (below), exactly as for any other sentence
        if not handled and not unasked and not worker_stop and not parts and not again and not actions and utterance:
            extra = self._claim_without_line(spoken, utterance)
            if extra is not None:
                handled = True
                parts, said_out = extra
                out.extend(said_out)
        # it said it was checking but started nothing: the owner's own words are the work, so the promise is true
        if (not handled and not unasked and not worker_stop and not cancelled_only and not parts and not actions and not looked_up and utterance and CHECKING.search(spoken or "") and "?" not in (spoken or "")
                and not one_voice.is_not_an_order(one_voice.dedupe_sentences(utterance))):
            parts = [{"text": utterance, "kind": "new", "job": None, "title": "", "risky": False}]
        # "Got it, the report." with no valid line behind it claimed work that did not start. An ordinary order is then sent in the owner's
        # own words; anything else (a risky one, a change, an unclear one) is said not to have started, never claimed.
        # (a request line that gave no request, because it was invalid or asked for nothing, is no line: "Okay." must not be left with nothing behind it)
        other_lines = [a for a in actions if a.get("name") not in ("start_work", "change_work", "send_to_agent")]
        if (not cancelled_only and not unasked and not self.asking and not parts and not again and not other_lines and utterance
                and (one_voice.claims_work(spoken) or (self.opener_said and not (spoken or "").strip()))):
            explained = len(utterance.split()) > one_voice.LONG_TALK_WORDS and not one_voice.is_order_like(utterance)
            if not self.opener_said and (one_voice.is_question(utterance) or explained):
                pass    # an answer that began "Got it" to a question or an explanation claimed no work: nothing is added to it
            elif _cut_off(utterance) and not utterance.rstrip().endswith(","):    # after a comma the rest is coming: held and joined
                out.append(("say", one_voice.CUT_OFF))
            elif one_voice.is_plain_order(utterance) and not rules.is_risky(utterance) and len(utterance) <= hold.LONG_UTTERANCE_CHARS:
                parts = [{"text": " ".join(utterance.split()), "kind": "new", "job": None, "title": "", "risky": False}]
                self.line("note", "Got it without a valid line: the owner's own words go as the job")
            else:
                out.append(("say", one_voice.NOT_STARTED))
        if parts:
            out.extend(self._take(parts, utterance, spoken))
        elif again and not (spoken or "").strip():
            out.append(("say", "I'm on it already."))
        out.extend(self.not_forgotten(utterance, settled=bool(parts or again or actions)))
        if missing:
            # A job of that name is not in this call's list. It may still be real (typed on screen, or started before the call), so nothing is
            # said against it; the line is a number only, and the state the model reads says what a job in neither list is.
            self.metrics.append(("claim_not_in_list", {"words": len(missing.split())}))
        last = None
        for o in out:
            if o[0] == "say":
                last = self.line("voice", self._with_opener(o[1]))
                if self.asked and self.asked.get("kind") == "confirm" and o[1].rstrip().endswith("?"):
                    self.asked = None        # as above: the yes belongs to the newest question
        pool = self.tasks[-8:]
        meant = [self.name_of(p) for p in parts]
        if meant:
            self.topic = (last or (self.lines[-1] if self.lines else None), meant)
        elif (voiced and not actions and len(voiced["text"].split()) >= 12 and utterance and one_voice.is_question(utterance)
                and not understand.named(utterance, pool, self.name_of)
                and not any(understand.name_words(self.name_of(t)) - {"the"} <= understand.name_words(voiced["text"]) for t in pool)):
            self.told_aloud = (voiced, utterance)
        if self.held and self.held["utterance"] == utterance:
            if voiced:
                self.open_lines.append(voiced)
        elif not self.held:
            self.open_lines.clear()      # answered, nothing waits: the next words are a new utterance
            self.born_carry = None
        return out

    def _take(self, parts: list[dict], utterance: str, spoken: str) -> list:
        """Every request waits in the gate until the owner has finished. That it was understood is said at once, not then: the owner
        never waits in silence for the gate. The few that are hard to undo or reach people are checked when it opens."""
        if len(utterance) > hold.LONG_UTTERANCE_CHARS:
            # the model was shown only the start of it: what it wrote may be cut. The owner's own words go, complete.
            parts = [{**parts[0], "text": " ".join(utterance.split())}]
            self.line("note", "Taken in your own words")
        for part in parts:
            if part["kind"] == "new" and not part["title"]:
                part["title"] = one_voice.title_from(part["text"])
            part["risky"] = rules.is_risky(part.get("own") or part["text"])
        if rules.is_risky(utterance) and not any(p["risky"] for p in parts):
            for part in parts:           # the dangerous word is in what was said and in no request: all of them are checked
                part["risky"] = True
        for part in parts:
            if part["risky"] and (self.noting or self._already_answered(part, utterance)):
                part["risky"] = False
        self.answers_to, self.noting = "", False
        easy = [p for p in parts if not p["risky"]]
        said = bool((spoken or "").strip()) and not hold.begins_like_acknowledgement(spoken)
        out, late = [], False
        if easy and not said:
            if self.voice_must_wait() or self.paused or not self.current:
                late = True              # the owner is speaking again: said when it leaves
            else:
                out = [("say", one_voice.understood(easy, self.opener_said))]
        first, *rest = parts
        refused = self._send(first["text"], "steer", utterance=utterance, risky=first["risky"], kind=first["kind"], job=first["job"],
                             title=first["title"], extra=rest, say=hold.ON_IT if late else None)
        return refused or out

    def _already_answered(self, part: dict, utterance: str) -> bool:
        """The instruction answers a question of the voice's own, so it is not asked back. A plain push in the owner's own words is enough.
        What deletes, goes live, pays or reaches people counts only when that question was heard to name it all and the answer is a yes."""
        if not self.answers_to:
            return False
        what = part.get("own") or part["text"]
        if rules.explicitly_approves(utterance):
            named = one_voice.content_words(one_voice.short_action(part["text"]))
            return bool(named) and named <= one_voice.content_words(self.answers_to) and named <= one_voice.content_words(self.last_heard)
        return (not one_voice.truly_risky(what) and not one_voice.truly_risky(utterance) and one_voice.needs_check(utterance)
                and not rules.holds_refusal_word(utterance))

    def _job_note(self, kind: str, task: dict, others: list[dict]) -> str:
        """The note beside a spoken request; the first one of a call also says how the voice works (self_view), if it fits."""
        note = one_voice.job_note(kind, task, others, bool(self.snapshot.get("assistant")))
        if not self.told_self:
            about = self_view.for_worker(self.setup)
            if len(note) + 1 + len(about) <= 2000:      # what the server takes (agent-journal-spoken.ts)
                note, self.told_self = f"{note} {about}", True
        return note

    # ------------------------------------------------------------------ what Haiku is told
    def state_text(self) -> str:
        snap = self.snapshot
        rows = [f"This chat's title: {snap.get('title') or 'untitled'}. Model you work with: {snap.get('model') or 'unknown'}. "
                f"Access: {snap.get('access') or 'unknown'}."]
        if self.setup:
            rows.append(self.setup)
        if snap.get("assistant"):
            rows.append("This chat is the owner's Assistant, above their Home chats: it does no work itself. It hands each job to a supervised "
                        "worker or to another Home chat, and the jobs here are those workers.")
        run = self.active_run()
        rows.append(f"You are {'working' if run else 'not working on anything'}" + (f": {short(run.get('activity', ''), 100)}" if run and run.get('activity') else "."))
        if self.tasks or self.held:
            rows.append("The job board:\n" + self.jobs_text())
        if self.running_text():
            rows.append(self.running_text())
        rows.append("A job that is neither on the job board nor part of what the chat is doing now is not running: call it not started, and never say that it is "
                    "still being written or made.")
        if self.tasks:
            rows.append("These are the only jobs that exist. A start line of yours that is not on the job board was not sent: write start_work for it, "
                        "never change_work.")
        if self.taken and (self.taken["kind"] == "new" or any(e["kind"] == "new" for e in self.taken["extra"])):
            rows.append("Your last start line was taken back because the owner went on speaking; it was not sent.")
        waiting = [a.get("detail") or a.get("kind") for a in snap.get("approvals", [])]
        if waiting:
            rows.append("You are waiting for the owner's permission: " + " | ".join(short(w, 120) for w in waiting))
        asked = [q for x in snap.get("questions", []) for q in x.get("questions", [])]
        if asked:
            rows.append("You asked the owner: " + " | ".join(short(q.get("question", ""), 120) for q in asked))
        for m in snap.get("recent", [])[-6:]:
            rows.append(f"{'You wrote' if m['role'] == 'assistant' else 'The owner wrote'}: {short(m['text'], 500)}")
        if snap.get("lastReply"):
            rows.append("Your latest full answer: " + short(snap["lastReply"], 2500))
        return "\n".join(rows)
