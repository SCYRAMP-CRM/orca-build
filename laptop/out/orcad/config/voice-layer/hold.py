"""Item 353: nothing is handed to a chat while the owner is still speaking. No sound or network in here.

One gate, on the only path by which a request reaches a chat (Brain._send). A request waits in it until the owner has been
silent for a set time, counted from the end of their last speech as voice detection (VAD) sees it, not from the end of a turn.
While VAD says they are speaking, a turn is open, or words are still being recognised, nothing leaves.

- Speaking again while a request waits cancels the send; the old and new words are joined in order and ONE new request is
  made from all of them (bot.py heard()). The chat gets it once, whole.
- An utterance that begins "so put this to the main chat" is collected across pauses with a longer silence, the voice stays
  silent meanwhile, and the owner's own words are sent in full, without the opening phrase and without the model.
- Noise or other people's talk cannot hold a request for ever: after a limit the words are kept and the owner is asked.
- Nothing is cut at a size limit without telling the owner; nothing waiting is lost without being said on return.

Brain inherits `Holding`. The numbers below are the named settings; the chosen values come from the measurements in
i353-whole-utterance-report.md.
"""

import re

import one_voice
import rules

try:                       # part 4's judge of a finished sentence; until it is there, every sentence counts as doubtful
    import turn_end
except ImportError:
    turn_end = None

SILENCE_SECS = 2.2            # a pause of this length (from the end of their last speech) still joins what they say next. In the live
                              # logs of one evening 48 gaps in speech were shorter than 3.0 s; this wait and the next joined all but one of them
ORDER_SILENCE_SECS = 0.8      # the same before a question "Did you say delete ...?" about a sentence that starts with an order word
SHORT_SILENCE_SECS = 1.2      # the same after a sentence that turn_end calls finished (ONSET_GRACE_SECS comes on top, as on every wait)
PHRASE_SILENCE_SECS = 4.0     # the same after "so put this to the main chat"
ONSET_GRACE_SECS = 0.4        # voice detection says speech began 0.26 s (typical; worst 0.8 of 204 clips) after it did: wait for it too
CONFIRMED_SILENCE_SECS = 0.8  # after a clear yes to the read-back (the request itself cannot change any more)
CONFIRM_OPEN_SECS = 90.0      # an unanswered "Did you say ...?" stays open this long for a yes
RECOGNISE_SECS = 3.5          # how long after speech ends its words may still be on their way (a slow recogniser)
HOLD_LIMIT_SECS = 60.0        # an ordinary request that has waited this long (noise, other talk) is kept and asked about
PHRASE_LIMIT_SECS = 240.0     # the same for a collected message
ASK_WHAT_GIVE_UP_SECS = 20.0  # "what should I send?" unanswered
MAX_REQUEST_CHARS = 20000     # longer is never cut: it is not sent, and the owner is told
LONG_UTTERANCE_CHARS = 1100   # the model sees at most 1200 characters of what was said (prompts.turn_messages): a longer
                              # utterance is passed on in the owner's own words, whole, never as the model's cut-down version
KEEP_UNSENT = 3               # requests kept per chat for the owner's return

DROPPED = "Okay, I've dropped that."
ASK_WHAT = "What would you like?"
NOTHING_TO_SEND = "Okay, never mind."
ON_IT = "on it"   # said once, at the moment a request leaves (one_voice.starting gives the words), never before

# The start of a reply that promises the request is on its way. It is not said when the reply hands a request down.
_ACKNOWLEDGEMENT = re.compile(
    r"^\W*(?:(?:ok|okay|sure|right|alright|got it|yes|yep|great)\b\W*)?"
    r"(?:i'?ll\b|i will\b|i'?m (?:going to|checking|on it|looking|passing|sending|asking)|checking|let me(?!\s+think)|on it|passing|sending|asking|"
    r"looking (?:into|at|that)|one moment|hang on|just a (?:sec|second|moment)|getting|working on)", re.I)


def begins_like_acknowledgement(words: str) -> bool:
    return bool(_ACKNOWLEDGEMENT.match(words or ""))

# "so put this to the main chat", also without "so", and close forms ("send this to the main chat", "put this in main chat").
_OPENING = re.compile(
    r"^\W*(?:so\b[\s,]*)?(?:(?:ok|okay|please|just|now)\b[\s,]*)?"
    r"(?:put|send|post|add|write|drop|paste|forward|give)\b[\s,]*"
    r"(?:(?:this|that|it|these|those|the following|all of this|all this|all that)\b[\s,]*)?"
    r"(?:to|in|into|on|onto|for)\b[\s,]*(?:the\b[\s,]*|my\b[\s,]*)?main\s+chat\b[\s,.:;!\-]*", re.I)

_CANCEL = {"never mind", "nevermind", "cancel that", "forget it", "forget that", "scrap that", "drop it", "drop that",
           "cancel it", "dont send it", "don't send it", "do not send it", "cancel"}


def opening_phrase(text: str) -> str | None:
    """None when the utterance does not begin with the phrase; else what follows it (the owner's own words, may be empty)."""
    found = _OPENING.match(text or "")
    return (text[found.end():]).strip() if found else None


def drops_collecting(text: str) -> bool:
    return rules.is_bare_stop(text) or rules.normal(text) in _CANCEL


# A sentence that begins with one of these and has an object ("Delete the old drafts"): a question about it starts nothing, so it
# may be asked before the full stop is known.
_ORDER = re.compile(r"^\W*(?:(?:and|then|ok|okay|so|now|just|please|can you|could you|would you|will you|i want you to|you should)\b[\s,]*)*"
                    r"(?:delete|publish|release|push|pay|send|remove|erase|post|email|text|forward|transfer)\b\s+\S", re.I)


def asks_at_once(utterance: str) -> bool:
    return bool(_ORDER.match(utterance or ""))


def silence_for(utterance: str, risky: bool = False, only_asks: bool = False) -> float:
    """How long the owner must be quiet before a request leaves. The short wait only when turn_end calls the whole thought finished
    and nothing in it is risky; the long one for everything else, and whenever turn_end is missing or fails.
    `only_asks`: everything in it is risky, so all that leaves is the question "Did you say ...?", and a question starts nothing:
    after an order word with an object it is asked after ORDER_SILENCE_SECS, whether the sentence looks finished or not."""
    if only_asks and asks_at_once(utterance):
        return ORDER_SILENCE_SECS
    if risky or turn_end is None or not (utterance or "").strip():
        return SILENCE_SECS
    try:
        return SHORT_SILENCE_SECS if turn_end.look(utterance) == turn_end.FINISHED else SILENCE_SECS
    except Exception:
        return SILENCE_SECS


def join(parts) -> str:
    return " ".join(" ".join(p.split()) for p in parts if p and p.strip())


class Holding:
    """What Brain gains. Needs from Brain: now(), tasks, line(), command(), _deliver(), asked, current."""

    def init_holding(self, saved: dict):
        self.button = False                     # Button mode (item 350): the owner's Done is the end, so nothing waits in the gate
        self.vad_speaking = False
        self.vad_seen = False                   # voice detection has reported in this call
        self.speech_end_at = float("-inf")      # when the last speech ended, as voice detection saw it
        self.speech_start_at = None             # when the speech now being heard began
        self.recognise_until = 0.0              # words of the last speech may still arrive until then
        self.held: dict | None = None           # the ordinary request waiting
        self.dictation: dict | None = None      # a message being collected after the opening phrase
        self.backlog: list[dict] = []           # requests that cannot be joined to the one waiting: they follow it, in order
        self.taken: dict | None = None          # the request the owner's next words took back: it must come again, or be cancelled
        self.born_carry: float | None = None    # when the first half of a joined request began to wait
        self.open_lines: list[dict] = []        # the owner's words (and our answer) since the unsettled utterance began
        self.current = True                     # the talk is in this chat
        self.unsent: list[dict] = [u for u in saved.get("unsent", []) if isinstance(u, dict) and u.get("text")][-KEEP_UNSENT:]
        self.metrics: list[tuple] = []          # (event, numbers) for the log: numbers only, never words

    # ------------------------------------------------------------------ what voice detection says
    def voice_started(self):
        self.vad_speaking = self.vad_seen = True
        self.speech_start_at = self.now()

    def voice_stopped(self, stop_secs: float = 0.0):
        """VAD confirms the speech ended `stop_secs` ago: that is the end of the speech, not the moment it was confirmed."""
        self.vad_speaking = False
        self.speech_end_at = max(self.speech_end_at, self.now() - max(0.0, stop_secs))
        self.recognise_until = self.now() + RECOGNISE_SECS

    def words_arrived(self):
        self.recognise_until = 0.0

    def floor_from(self, other):
        """A chat the owner has left follows the owner's speech in the chat the talk is in."""
        for field in ("vad_speaking", "vad_seen", "user_speaking", "speech_end_at", "recognise_until"):
            setattr(self, field, getattr(other, field))

    def speech_in_the_way(self) -> bool:
        return self.vad_speaking or self.user_speaking or self.reply_pending or self.now() < self.recognise_until

    def voice_must_wait(self) -> bool:
        """The voice does not begin to speak over the owner."""
        return self.vad_speaking or self.user_speaking

    # ------------------------------------------------------------------ the gate
    def _send(self, text: str, delivery: str, *, confirmed: bool = False, say: str | None = None, utterance: str = "",
              risky: bool = False, lead: str = "", kind: str = "new", job: int | None = None, title: str = "", extra=()) -> list:
        """The only way a request reaches a chat. It waits here; Brain._deliver is called from nowhere else.
        `kind`: a new job, a change to job number `job`, or its stop. `extra`: further requests out of the same words; they wait,
        leave and are taken back together with this one."""
        text = (text or "").strip()
        if not text:
            return []
        if len(text) > MAX_REQUEST_CHARS:
            self.line("note", f"Too long, not taken: {len(text.split())} words")
            return [("say", f"That is too long for me in one piece, about {len(text.split())} words. "
                            "I have not started on any of it. Please say it in shorter parts.")]
        now = self.now()
        before = self.held if self.held and self.held["mergeable"] and not confirmed else None
        # Button mode: every Done is its own request, never joined to another, and it leaves at once (see gate_tick).
        extra = list(extra)
        if before:
            # A second request arrived while one waited (two replies overlapped): never lose either, never send twice.
            if (before["kind"], before["job"], before["title"]) == (kind, job, title):
                if rules.normal(text) != rules.normal(before["text"]):           # the same words again are not said twice
                    text = join([before["text"], text])
                else:
                    text = before["text"]
                risky = risky or before["risky"]
                extra = before["extra"] + extra
            else:                             # not the same job: both leave, in order
                extra = before["extra"] + [{"text": text, "kind": kind, "job": job, "title": title, "risky": risky}] + extra
                text, kind, job, title, risky = before["text"], before["kind"], before["job"], before["title"], before["risky"]
            utterance = join([before["utterance"], utterance or text])
            lead, delivery = lead or before["lead"], before["delivery"]
            self.born_carry = before["born"]
        new = {"text": text, "delivery": delivery, "utterance": utterance or text, "risky": risky, "lead": lead,
               "kind": kind, "job": job, "title": title, "extra": extra,
               "say": say, "mergeable": not confirmed and not self.button,
               "silence": CONFIRMED_SILENCE_SECS if confirmed else self._silence(utterance or text, risky, extra),
               "born": self.born_carry if self.born_carry is not None else now, "ready": now, "parked": False}
        self.born_carry = None
        if self.held and not before:
            self.backlog.append(new)          # never overwrite a request that is waiting
        else:
            self.held = new
        return []

    @staticmethod
    def _silence(utterance: str, risky: bool, extra) -> float:
        everything_risky = bool(risky and all(e.get("risky") for e in extra))
        return silence_for(utterance, bool(risky or any(e.get("risky") for e in extra)) and not everything_risky, everything_risky)

    def take_held(self) -> dict | None:
        """The owner spoke again while a request waited: it is cancelled and its words are joined with the new ones."""
        held = self.held
        if not held or not held["mergeable"]:
            return None
        self.held = None
        self.taken = held
        self.born_carry = held["born"]
        self.metrics.append(("merged", {"waitedMs": round((self.now() - held["ready"]) * 1000)}))
        return held

    def join_with_waiting(self, earlier: str, text: str) -> str:
        """The words of a new turn, joined in order with a reply not yet finished (`earlier`) and a request still waiting."""
        if self.button:
            return text                      # Done ends a request: a new press is a new request, never joined
        waiting = self.take_held()
        if earlier or waiting:
            text = join([waiting["utterance"] if waiting else "", earlier, text])
            self.merge_lines(text)
        return text

    def not_forgotten(self, utterance: str, settled: bool) -> list:
        """The words after a pause took a request back, to be answered together. When that answer holds no request ("Who is ...?" said
        while a job waited, or no answer came at all), the job is still wanted, unless those words called it off."""
        taken, self.taken = self.taken, None
        if settled or not taken or self.held or not utterance.startswith(taken["utterance"]):
            return []
        since = utterance[len(taken["utterance"]):]
        if drops_collecting(since) or rules.holds_refusal_word(since) or any(rules.normal(since).startswith(c) for c in _CANCEL):
            return []
        return self._send(taken["text"], taken["delivery"], utterance=utterance, risky=taken["risky"], lead=taken["lead"], kind=taken["kind"],
                          job=taken["job"], title=taken["title"], extra=taken["extra"], say=taken["say"])

    def drop_held(self) -> bool:
        had = bool(self.held or self.dictation or self.backlog)
        self.held = self.dictation = self.born_carry = self.taken = None
        self.backlog.clear()
        self.open_lines.clear()
        return had

    def said_dropped(self, dropped: bool, outputs: list) -> list:
        """"Stop" dropped a request that had not left: say so, unless the rules already say something."""
        if dropped and not outputs:
            self.line("voice", DROPPED)
            return [("say", DROPPED)]
        return outputs

    def merge_lines(self, joined: str):
        """One line for everything said so far, so the model sees one utterance and not a first half and an 'addition'."""
        gone = {id(l) for l in self.open_lines}
        self.lines[:] = [l for l in self.lines if id(l) not in gone]
        mine = self.line("you", joined)
        self.open_lines = [mine] if mine else []

    def gate_tick(self) -> list:
        out = []
        now = self.now()
        out.extend(self._dictation_tick(now))
        if not self.held and self.backlog and not self.dictation and not (self.asked and self.asked.get("kind") == "confirm"):
            self.held = self.backlog.pop(0)
        held = self.held
        if not held or self.dictation:       # a message being collected goes first; nothing else leaves meanwhile
            return out
        if not held["parked"] and now - held["born"] >= HOLD_LIMIT_SECS:
            held["parked"] = True
        # Button mode: the owner said they are done, so a request that is here (written after the Done) leaves at once. Whether
        # they have pressed again meanwhile does not matter: that press is the next request.
        if not self.button and (self.speech_in_the_way() or now - self.speech_end_at < held["silence"] + ONSET_GRACE_SECS):
            return out
        self.held = None
        return out + self._release(held, now, "ordinary")

    def _release(self, held: dict, now: float, kind: str) -> list:
        if (not self.current or self.paused) and (held["risky"] or held["parked"]):
            if self.held is None:             # asked when the owner is back in this chat (or the pause is over)
                self.held = held
            else:
                self.backlog.insert(0, held)
            return []
        self.open_lines.clear()
        self.born_carry = None
        self.metrics.append(("released", {"kind": 1 if kind == "phrase" else 0, "waitedMs": round((now - held["ready"]) * 1000),
                                          "quietMs": round(min(now - self.speech_end_at, 600) * 1000), "parked": held["parked"],
                                          "risky": held["risky"], "chars": len(held["text"])}))
        parts = [held, *held["extra"]]
        ask = parts if held["parked"] else [p for p in parts if p["risky"]]
        if not held["parked"]:
            # Said again in clear words a little after it was asked about: that is the yes, it is not asked twice.
            ask = [p for p in ask if not self._asked_and_repeated(held["utterance"], p["text"])]
        waits = self.holds_request()
        out = []
        for part in parts:
            if part not in ask:
                out += self._deliver(part["text"], held["delivery"], kind=part["kind"], job=part["job"], title=part["title"])
        if ask:
            # One question at a time: a further one that needs the owner's yes follows after this answer.
            self.backlog[:0] = [{**held, **p, "extra": [], "risky": True, "mergeable": False} for p in ask[1:]]
            lead = "I wasn't sure, because there was talk around me. " if held["parked"] else held["lead"]
            return out + self._ask_confirm(ask[0]["text"], held["delivery"], lead, ask[0])
        if held["say"] and any(o[0] == "command" for o in out):      # said only when something really went out
            words = one_voice.starting(held["utterance"], waits, held["kind"] != "new") if held["say"] == ON_IT else held["say"]
            self.line("voice", words)
            out.append(("say", words))
        return out

    def _ask_confirm(self, text: str, delivery: str, lead: str, part: dict | None = None) -> list:
        question = one_voice.check_question(text, lead)
        about = {k: (part or {}).get(k, default) for k, default in (("kind", "new"), ("job", None), ("title", ""))}
        said = (part or {}).get("utterance", "")
        self.asked = {"kind": "confirm", "text": text, "delivery": delivery, "ended": None, "prompt": question, "about": about, "said": said}
        self.read_back = {"text": text, "said": said, "at": self.now()}
        self.line("voice", question)
        return [("say", question)]

    def _asked_and_repeated(self, utterance: str, text: str) -> bool:
        before = self.read_back
        if not before or self.now() - before["at"] > CONFIRM_OPEN_SECS:
            return False
        again = one_voice.restates(utterance, before["text"], before["said"]) and one_voice.restates(text, before["text"], before["said"])
        if again:
            self.read_back = None
        return again

    # ------------------------------------------------------------------ "so put this to the main chat"
    def _dictation(self, text: str, started_at: float):
        d = self.dictation
        if d:
            if drops_collecting(text):
                self.dictation = None
                self.open_lines.clear()
                return [("say", DROPPED)]
            d["parts"].append(text.strip())
            return []
        rest = opening_phrase(text)
        if rest is None:
            return None
        # "Main chat" is the chat this call is on: the destination is this brain's own chat.
        self.dictation = {"parts": [rest] if rest else [], "born": self.now(), "ready": self.now(), "asked": False,
                          "asked_at": None, "parked": False}
        return []

    def _dictation_tick(self, now: float) -> list:
        d = self.dictation
        if not d:
            return []
        if not d["parked"] and now - d["born"] >= PHRASE_LIMIT_SECS:
            d["parked"] = True
        if self.button:
            # Done closes "so put this to the main chat": the words collected so far leave at once. Still pressed: not yet.
            if self.user_speaking or self.vad_speaking or self.reply_pending:
                return []
        elif self.speech_in_the_way() or now - self.speech_end_at < PHRASE_SILENCE_SECS + ONSET_GRACE_SECS:
            return []
        if not d["parts"]:
            if self.paused:
                return []                     # nothing is asked in a pause
            if not d["asked"]:
                d["asked"], d["asked_at"] = True, now
                self.line("voice", ASK_WHAT)
                return [("say", ASK_WHAT)]
            if now - d["asked_at"] >= ASK_WHAT_GIVE_UP_SECS:
                self.dictation = None
                self.line("voice", NOTHING_TO_SEND)
                return [("say", NOTHING_TO_SEND)]
            return []
        text = join(d["parts"])
        self.dictation = None
        held = {"text": text, "delivery": "queue", "kind": "new", "job": None, "title": "", "extra": [], "utterance": text, "risky": rules.is_risky(text), "lead": "", "say": None,
                "mergeable": False, "silence": PHRASE_SILENCE_SECS, "born": d["born"], "ready": d["ready"], "parked": d["parked"]}
        return self._release(held, now, "phrase")

    # ------------------------------------------------------------------ the call ends
    def on_call_end(self, by_owner: bool) -> list:
        """The owner ended the call. A request that was finished (they are not mid-sentence and nothing is on its way) and
        needs no read-back leaves now; anything else is kept for their return. A dropped connection never sends."""
        out = []
        finished = by_owner and not self.speech_in_the_way()
        d = self.dictation
        if finished and d and d["parts"] and not d["parked"]:
            text = join(d["parts"])
            if not rules.is_risky(text):
                self.dictation = None
                out += self._deliver(text, "queue")
                self.metrics.append(("released_on_end", {"chars": len(text)}))
        h = self.held
        if finished and h and not h["parked"] and not self.dictation:
            parts = [h, *h["extra"]]
            for part in [p for p in parts if not p["risky"]]:
                out += self._deliver(part["text"], h["delivery"], kind=part["kind"], job=part["job"], title=part["title"])
                self.metrics.append(("released_on_end", {"chars": len(part["text"])}))
            risky = [p for p in parts if p["risky"]]
            self.held = {**h, **risky[0], "extra": risky[1:]} if risky else None
        return out

    def take_unsent(self) -> list[dict]:
        """What was waiting and never left, for the owner's return. Cleared here."""
        kept = []
        d, h = self.dictation, self.held
        if d and d["parts"]:
            kept.append({"text": join(d["parts"]), "delivery": "queue", "at": self.wall()})
        for each in ([h] if h else []) + self.backlog:
            for part in (each, *each["extra"]):
                kept.append({"text": part["text"], "delivery": each["delivery"], "at": self.wall()})
        self.dictation = self.held = self.born_carry = None
        self.backlog.clear()
        self.open_lines.clear()
        if kept:
            self.metrics.append(("kept_unsent", {"n": len(kept)}))
        return kept

    def recover(self) -> list:
        """On return: say what was not sent, and ask. Only the owner's clear yes sends it."""
        if not self.unsent:
            return []
        item = self.unsent.pop(0)
        self.unsent.clear()
        lead = "Welcome back. The call ended before I could start on this. "
        self.line("note", "A request from the last call was not started")
        return self._ask_confirm(item["text"], item.get("delivery", "queue"), lead)
