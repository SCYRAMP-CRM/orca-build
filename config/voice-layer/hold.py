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

SILENCE_SECS = 2.0            # a pause of this length (from the end of their last speech) still joins what they say next
PHRASE_SILENCE_SECS = 4.0     # the same after "so put this to the main chat"
ONSET_GRACE_SECS = 1.0        # voice detection says speech began 0.3-0.84 s (median 0.49) after it did, in clean speech: wait for it too
CONFIRMED_SILENCE_SECS = 0.8  # after a clear yes to the read-back (the request itself cannot change any more)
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
    r"(?:i'?ll\b|i will\b|i'?m (?:going to|checking|on it|looking|passing|sending|asking)|checking|let me|on it|passing|sending|asking|"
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


def join(parts) -> str:
    return " ".join(" ".join(p.split()) for p in parts if p and p.strip())


class Holding:
    """What Brain gains. Needs from Brain: now(), tasks, line(), command(), _deliver(), asked, current."""

    def init_holding(self, saved: dict):
        self.button = False                     # Button mode (item 350): the owner's Done is the end, so nothing waits in the gate
        self.vad_speaking = False
        self.vad_seen = False                   # voice detection has reported in this call
        self.speech_end_at = float("-inf")      # when the last speech ended, as voice detection saw it
        self.recognise_until = 0.0              # words of the last speech may still arrive until then
        self.held: dict | None = None           # the ordinary request waiting
        self.dictation: dict | None = None      # a message being collected after the opening phrase
        self.backlog: list[dict] = []           # requests that cannot be joined to the one waiting: they follow it, in order
        self.born_carry: float | None = None    # when the first half of a joined request began to wait
        self.open_lines: list[dict] = []        # the owner's words (and our answer) since the unsettled utterance began
        self.current = True                     # the talk is in this chat
        self.unsent: list[dict] = [u for u in saved.get("unsent", []) if isinstance(u, dict) and u.get("text")][-KEEP_UNSENT:]
        self.metrics: list[tuple] = []          # (event, numbers) for the log: numbers only, never words

    # ------------------------------------------------------------------ what voice detection says
    def voice_started(self):
        self.vad_speaking = self.vad_seen = True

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
              risky: bool = False, lead: str = "") -> list:
        """The only way a request reaches a chat. It waits here; Brain._deliver is called from nowhere else."""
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
        if before:
            # A second request arrived while one waited (two replies overlapped): never lose either, never send twice.
            text, utterance = join([before["text"], text]), join([before["utterance"], utterance])
            risky, lead, delivery = risky or before["risky"], lead or before["lead"], before["delivery"]
            self.born_carry = before["born"]
        new = {"text": text, "delivery": delivery, "utterance": utterance or text, "risky": risky, "lead": lead,
               "say": say, "mergeable": not confirmed and not self.button, "silence": CONFIRMED_SILENCE_SECS if confirmed else SILENCE_SECS,
               "born": self.born_carry if self.born_carry is not None else now, "ready": now, "parked": False}
        self.born_carry = None
        if self.held and not before:
            self.backlog.append(new)          # never overwrite a request that is waiting
        else:
            self.held = new
        return []

    def take_held(self) -> dict | None:
        """The owner spoke again while a request waited: it is cancelled and its words are joined with the new ones."""
        held = self.held
        if not held or not held["mergeable"]:
            return None
        self.held = None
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

    def drop_held(self) -> bool:
        had = bool(self.held or self.dictation or self.backlog)
        self.held = self.dictation = self.born_carry = None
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
        if not self.held and self.backlog and not self.dictation:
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
        if held["parked"]:
            return self._ask_confirm(held["text"], held["delivery"],
                                     "I wasn't sure, because there was talk around me. ")
        if held["risky"]:
            return self._ask_confirm(held["text"], held["delivery"], held["lead"])
        run = self.active_run()
        busy = run is not None or bool(self.open_tasks())
        out = self._deliver(held["text"], held["delivery"])
        if held["say"]:
            words = one_voice.starting(held["utterance"], busy, held["delivery"] == "steer" and run is not None) \
                if held["say"] == ON_IT else held["say"]
            self.line("voice", words)
            out.append(("say", words))
        return out

    def _ask_confirm(self, text: str, delivery: str, lead: str) -> list:
        question = one_voice.check_question(text, lead)
        self.asked = {"kind": "confirm", "text": text, "delivery": delivery, "ended": None, "prompt": question}
        self.line("voice", question)
        return [("say", question)]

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
        held = {"text": text, "delivery": "queue", "utterance": text, "risky": rules.is_risky(text), "lead": "", "say": None,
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
        if finished and h and not h["risky"] and not h["parked"] and not self.dictation:
            self.held = None
            out += self._deliver(h["text"], h["delivery"])
            self.metrics.append(("released_on_end", {"chars": len(h["text"])}))
        return out

    def take_unsent(self) -> list[dict]:
        """What was waiting and never left, for the owner's return. Cleared here."""
        kept = []
        d, h = self.dictation, self.held
        if d and d["parts"]:
            kept.append({"text": join(d["parts"]), "delivery": "queue", "at": self.wall()})
        for each in ([h] if h else []) + self.backlog:
            kept.append({"text": each["text"], "delivery": each["delivery"], "at": self.wall()})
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
