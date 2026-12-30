"""Nothing in a call goes round without end: no sentence is said again unasked, no failure is told over and over.
No network and nothing written to disk here; what was said is held in memory only, for a few minutes."""

import difflib
import re

REPEAT_SECS = 600.0     # a sentence the owner has heard is not said again this long, unless asked
ECHO_SECS = 6.0         # words like the voice's own, heard this soon after it, are the voice hearing itself
MIN_WORDS = 5           # shorter lines ("Yes.", "I'm on it.") may come again
KEEP = 40

_END = re.compile(r"([.!?]+(?=\s|$))")
_AGAIN = re.compile(r"\b(?:again|repeat|pardon|once more|come again|what did you say|what was that|say that|(?:didn'?t|did not|couldn'?t) (?:catch|hear|get))\b", re.I)
_NEGATIONS = {"not", "no", "never", "nothing", "isn't", "won't", "can't", "don't", "didn't", "hasn't", "haven't", "wasn't", "aren't"}


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", (text or "").lower().replace("’", "'"))


def asks_again(utterance: str) -> bool:
    return bool(_AGAIN.search(utterance or ""))


def same(a: str, b: str) -> bool:
    """The same thing in (nearly) the same words. Another figure or a "not" makes it news."""
    one, two = words(a), words(b)
    if not one or not two:
        return False
    marks = lambda w: ({x for x in w if x.isdigit()}, {x for x in w if x in _NEGATIONS})
    if marks(one) != marks(two):
        return False
    if difflib.SequenceMatcher(None, " ".join(one), " ".join(two)).ratio() >= 0.87:
        return True
    a_set, b_set = set(one), set(two)
    return len(a_set & b_set) / len(a_set | b_set) >= 0.85


class Said:
    """What the owner has heard of the voice, sentence by sentence."""

    def __init__(self):
        self.items: list[tuple[str, str, float]] = []     # (sentence, the words it answered, when)

    def add(self, text: str, asked: str, now: float):
        for sentence in re.split(r"(?<=[.!?])\s+", " ".join((text or "").split())):
            if len(words(sentence)) >= MIN_WORDS:
                self.items.append((sentence, asked or "", now))
        del self.items[:-KEEP]

    def _old(self, asked: str, now: float) -> list[str]:
        # The same question put again is asking for the same answer.
        recent = [(s, q) for s, q, at in self.items if now - at < REPEAT_SECS]
        wanted = [s for s, q in recent if asked and q and same(asked, q)]
        return [s for s, _ in recent if not any(same(s, w) for w in wanted)]

    def repeats(self, sentence: str, asked: str, now: float) -> bool:
        return len(words(sentence)) >= MIN_WORDS and any(same(sentence, old) for old in self._old(asked, now))

    def may_repeat(self, start: str, asked: str, now: float) -> bool:
        """The sentence so far could still turn out to be one already said."""
        begun = " ".join(words(start))
        for old in self._old(asked, now):
            head = " ".join(words(old))[:len(begun)]
            if difflib.SequenceMatcher(None, begun, head).ratio() >= 0.87:
                return True
        return False

    def echo(self, text: str, playing: str, now: float) -> bool:
        heard = words(text)
        if len(heard) < MIN_WORDS:
            return False
        line = f" {' '.join(heard)} "
        recent = [s for s, _, at in self.items if now - at < ECHO_SECS] + ([playing] if playing else [])
        return any(line in f" {' '.join(words(s))} " for s in recent)


class Fresh:
    """An answer's words on their way to the voice, without the sentences already heard. A sentence is held only while it
    still looks like an old one, and the voice itself speaks whole sentences, so a new answer is not made slower."""

    def __init__(self, said: Said, asked: str, now, on: bool = True):
        self.said, self.asked, self.now, self.on = said, asked, now, on and not asks_again(asked)
        self.held, self.passing = "", False
        self.dropped, self.passed = 0, ""

    def _close(self) -> str:
        held, self.held = self.held, ""
        if held.strip() and not self.passing and self.said.repeats(held, self.asked, self.now()):
            self.dropped += 1
            held = ""
        self.passing = False
        return held

    def push(self, piece: str) -> str:
        if not self.on or not piece:
            self.passed += piece or ""
            return piece
        out = ""
        for part in _END.split(piece):
            if not part:
                continue
            if _END.fullmatch(part):
                if self.passing:
                    out, self.passing = out + part, False
                else:
                    self.held += part
                    out += self._close()
            elif self.passing:
                out += part
            else:
                self.held += part
                if self.held.strip() and not self.said.may_repeat(self.held, self.asked, self.now()):
                    out, self.held, self.passing = out + self.held, "", True
        self.passed += out
        return out

    def end(self) -> str:
        out = self._close()
        self.passed += out
        return out


class Faults:
    """How often each failure has happened since something last worked."""

    def __init__(self):
        self.seen: dict = {}

    def tell(self, key) -> int:
        self.seen[key] = self.seen.get(key, 0) + 1
        return self.seen[key]

    def ok(self):
        self.seen.clear()
