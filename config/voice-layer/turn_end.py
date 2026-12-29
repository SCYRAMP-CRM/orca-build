"""Item 357, part 4: has the owner finished? The words and Smart Turn decide together. Nothing here uses the network or keeps words.

Smart Turn alone calls a finished sentence finished in 92 of 100 cases, but also calls a thought cut off in the middle finished in 54 to 75 of
100 (made-up speech). The last words tell it better: nobody ends on "for", "and", "the" or "G plus".

    look(text, smart) -> FINISHED | DOUBTFUL | UNFINISHED

The times are counted from the real end of speech, so they include the voice detection's own quiet time (about 0.24 s).
"""

import json
import os
import re

FINISHED, DOUBTFUL, UNFINISHED = "finished", "doubtful", "unfinished"
ORDER = [FINISHED, DOUBTFUL, UNFINISHED]

# When the answer starts being written (the turn ends), and the earliest its sound may be heard. In between the owner can go on: the answer
# is then dropped unheard and the words are joined.
DECIDE = {FINISHED: 0.0, DOUBTFUL: 0.8, UNFINISHED: 1.6}
SOUND = {FINISHED: 1.2, DOUBTFUL: 1.5, UNFINISHED: 1.8}
# For a finished sentence the wait depends on its kind (planner, 29 Dec): people seldom go on after a question, often after an order or a statement.
SOUND_KIND = {"question": 1.0, "answer": 1.0, "order": 1.2}
# The least quiet before a request may leave for the chat (for hold.py). Never while speech is heard, whatever this says.
SEND = {FINISHED: 1.6, DOUBTFUL: 2.6, UNFINISHED: 2.6}


def _trial_tables() -> None:
    """Trials only: VOICE_TURN_TABLES='{"SOUND": {"finished": 0.6}}' changes single times without a new build."""
    try:
        wanted = json.loads(os.environ.get("VOICE_TURN_TABLES") or "{}")
        for name, table in (("DECIDE", DECIDE), ("SOUND", SOUND), ("SEND", SEND), ("KIND", SOUND_KIND)):
            for look, secs in (wanted.get(name) or {}).items():
                if look in table and 0 <= float(secs) <= 10:      # (KIND: question, answer, order)
                    table[look] = float(secs)
    except (ValueError, TypeError, AttributeError):
        pass


_trial_tables()

# A sentence does not end on these.
_OPEN_END = set("""a an the and or but so because although though if when while whether unless until than
of to for from with without into onto at by about between among against during per via
my your his her its our their this these those which whose what's
is are was were be am been has have had will would shall should could can may might must do does
i i'm i'd i'll we we're we'll you're they're he's she's it's there's that's let's
plus minus times around approximately roughly um uh er erm hmm like very really quite just also then every each some any another both either neither
please maybe perhaps basically actually""".split())
# These end a sentence only after certain words ("what is it for", "yes I do", "how far is it from", "turn it on").
_MAY_END = {
    "for": r"\b(?:what|who|which)\b.*\bfor$", "from": r"\b(?:where|who|which)\b.*\bfrom$", "about": r"\b(?:what|who|which)\b.*\babout$",
    "to": r"\b(?:where|who|which|what)\b.*\bto$|\b(?:want|need|have|like|going|supposed|able) to$", "with": r"\b(?:what|who|which)\b.*\bwith$",
    "at": r"\b(?:what|who|where|which)\b.*\bat$", "of": r"\b(?:what|which|who)\b.*\bof$", "by": r"\b(?:who|what|stand|when)\b.*\bby$",
    "do": r"\b(?:to|you|i|we|they|will|can|should|must|please|what|don't) do$", "does": r"\b(?:it|he|she|that|this) does$",
    "is": r"\b(?:what|where|who|how|it|he|she|that|this|there|yes)\b.*\b(?:it|he|she|that|this|there|\w+) is$", "are": r"\b(?:where|what|who|how|yes|they|we|you)\b.*\b(?:they|we|you|those|these) are$",
    "was": r"\b(?:it|he|she|that|this|there) was$", "were": r"\b(?:they|we|you) were$", "have": r"\b(?:i|we|you|they|should|must|do|does|did|(?:does|did|do) \w+|(?:does|did) \w+ \w+) have$",
    "has": r"\b(?:it|he|she) has$", "had": r"\b(?:i|we|you|they|it|he|she) had$", "can": r"\b(?:i|we|you|they|it|he|she) can$",
    "could": r"\b(?:i|we|you|they|it) could$", "will": r"\b(?:i|we|you|they|it|he|she) will$", "would": r"\b(?:i|we|you|they|it|he|she) would$",
    "should": r"^(?:yes|no|maybe|of course)\b.* should$", "am": r"\bi am$", "be": r"\b(?:want|has|have|need|needs|used|supposed) to be$|\blet it be$", "might": r"\b(?:i|we|it|they) might$",
    "this": r"\b(?:is|like|do|about|for|with|at|of|on|in|to|see|stop|change|read|open|check|fix|undo|than|all|\w+) this$",
    "these": r"\b\w+ these$", "those": r"\b\w+ those$", "her": r"\b(?:to|with|for|tell|ask|about|from) her$", "his": r"\bis (?:it|that) his$",
    "around": r"\b(?:look|turn|walk|all|way|ask|move) around$",
    "please": r".", "then": r"\b(?:by|since|until|okay|ok|right|alright|do it|\w+ it) then$", "also": r"\b(?:that|this|it|one) also$", "so": r"\b(?:think|hope|say|believe|guess) so$",
    "like": r"\b(?:what|look|looks|you|would|i'd)\b.*\blike$", "plus": r"(?!)", "each": r"\b\w+ \w+ each$", "both": r"\b(?:do|use|keep|want|need|them|of|on|for) both$",
    "some": r"\b(?:have|need|want|add|get|me) some$", "any": r"\b(?:have|need|want|there|without) any$", "another": r"\b(?:make|add|need|want|one) another$",
    "either": r"\b(?:not|don't|that|it|me)\b.*\beither$", "neither": r"^neither$", "though": r"\w+ \w+ though$", "really": r"^(?:not |oh )?really$",
    "maybe": r"^(?:\w+ )?maybe$", "perhaps": r"^perhaps$", "actually": r"\w+ \w+ actually$", "times": r"\b(?:\w+) times$", "when": r"^(?:since |by |and )?when$",
    "during": r"(?!)", "than": r"(?!)", "why": r".", "whose": r"^whose$", "which": r"^(?:which)$", "just": r"(?!)",
}
# Opens a sentence that needs a second half: "when the report is ready", "if the plot is smaller than one acre".
_THAT = re.compile(r"\b(?:said|says|say|saying|means|mean|so|such|sure|believe|told me|tell me|show me|think|thinking|shows|is|was) that$")
_QUESTION_FIRST = re.compile(r"^(?:and |so |okay |ok |please )?(?:when|while|after|before|since|until|once|whenever|as soon as)\s+(?:will|would|can|could|do|does|did|is|are|was|were|should|shall|has|have|had|may|might)\b")
_NEEDS_MORE = re.compile(r"^(?:and |so |but |okay |ok |then )?(?:if|when|once|because|since|while|although|unless|after|before|as soon as|whenever|until)\b")
_SECOND_HALF = re.compile(
    r"\b(?:then|please|tell|read|make|send|show|open|run|start|stop|use|add|change|give|call|check|put|let|do|write|remove|delete|find|move|keep|ask|"
    r"i want|i need|i'll|we'll|you can|we can|i can|it'll|it will|we should|you should|is it|does it|will it|can you|could you)\b")
_ANNOUNCES = re.compile(
    r"^(?:and |so |but |okay |ok )?(?:there are (?:\w+ )?(?:\w+ )?things|(?:so )?(?:basically )?what i (?:want|need|mean|was thinking|am thinking|wanted|think)(?: \w+)?|"
    r"i want you|my question|the (?:thing|problem|question|point|idea)|the first thing|first of all|first|second|listen|let me think|one more thing|"
    r"i was (?:thinking|wondering|looking)(?: \w+)?|i would like|i'd like|could you|can you|would you|i want|i need|we need|make it|make a|also|so|well|the)$")


# A question or an order that stands whole counts as finished even when Smart Turn is unsure and the recogniser gave no full stop or question mark.
_ASKS = re.compile(r"^(?:and |so |okay |ok |please |also )?(?:who|whom|whose|what|when|where|why|how|which|is|are|was|were|can|could|do|does|did|will|would|should|shall|has|have|had)\b")
_ORDER = re.compile(r"^(?:please |okay |ok |and |also |now )?(?:make|add|remove|open|show|send|read|run|start|stop|change|use|put|give|call|check|find|move|keep|ask|write|delete|"
                    r"cancel|copy|rename|tell|list|compare|create|build|update|set|turn|increase|reduce|close|save|print|search|look|go|take|get|let|try|explain|describe|summarize|"
                    r"calculate|draw|fix|undo|redo|repeat|continue|forget|remember|remind|switch|select|pick|share|upload|download|install|order|book|schedule|cancel)\b")
_ANSWERS = {"yes", "no", "yeah", "yep", "nope", "okay", "ok", "sure", "thanks", "thank you", "correct", "right", "exactly", "stop", "wait", "go ahead", "not now",
            "that's right", "that's all", "do it", "go on", "never mind", "sounds good", "no thanks", "yes please", "the first one", "the second one", "the last one"}


def words_of(text: str) -> list[str]:
    return re.findall(r"[a-z0-9][a-z0-9'’/+.%-]*", (text or "").lower().replace("’", "'"))


def looks_open(text: str) -> bool:
    """The words alone say that more is coming."""
    text = (text or "").strip()
    words = [w.strip(".-'") for w in words_of(text)]
    if not words:
        return False
    plain, last = " ".join(words), words[-1]
    if text[-1] in ",:-\u2026" or text.endswith("..."):
        return True
    if last in _OPEN_END or last in _MAY_END:
        allowed = _MAY_END.get(last)
        if not (allowed and re.search(allowed, plain)):
            return last in _OPEN_END
    if _THAT.search(plain) and not re.search(r"\b(?:what|who|how|where|why)\b.* (?:is|was) that$|^\W*(?:can|could|do|did|you|why|i|please)\b.*\b(?:say|show me|tell me|said) that$", plain):
        return True
    if _ANNOUNCES.match(plain):
        return True
    if _NEEDS_MORE.match(plain) and len(words) > 2 and not _QUESTION_FIRST.match(plain):
        rest = " ".join(words[3:])
        return not (_SECOND_HALF.search(rest) or "," in text.rstrip(".?!,"))
    return False


def stands_whole(text: str) -> bool:
    """A short answer, or a question or order with its object and nothing hanging on the end."""
    plain = " ".join(w.strip(".-'") for w in words_of(text))
    if plain in _ANSWERS or re.match(r"^no need\b", plain):
        return True
    return len(plain.split()) >= 3 and bool(_ASKS.match(plain) or _ORDER.match(plain)) and not looks_open(text)


def look(text: str, smart: float | None = None) -> str:
    """`smart` is Smart Turn's probability that the turn is over, None when it did not run."""
    text = (text or "").strip()
    if looks_open(text):
        return UNFINISHED
    if text[-1:] == "?":
        return FINISHED     # the recogniser hears a question, and it is not left open
    if smart is not None and smart <= 0.5 and len(words_of(text)) > 1:
        return DOUBTFUL
    return FINISHED if text[-1:] in ".!" or (smart or 0) > 0.8 else DOUBTFUL


def look_to_speak(text: str, smart: float | None = None) -> str:
    """The same as look(), for when the voice may start to write and to speak: a question or order that stands whole counts as finished even
    when the recogniser gave no full stop and Smart Turn is unsure. NOT for when a request may leave for the chat (hold.py keeps look()): the
    first half of "Also make a feasibility report for a housing project. ... on a one acre plot." stands whole as well, and must not leave alone."""
    seen = look(text, smart)
    return FINISHED if seen != UNFINISHED and stands_whole(text) else seen


def kind(text: str) -> str:
    """"question", "answer" (a short answer such as Yes) or "order" (an order or a statement)."""
    plain = " ".join(w.strip(".-'") for w in words_of(text))
    if plain in _ANSWERS or re.match(r"^no need\b", plain):
        return "answer"
    return "question" if (text or "").strip()[-1:] == "?" or (len(plain.split()) >= 3 and _ASKS.match(plain)) else "order"


def sound_wait(seen: str, text: str) -> float:
    """Seconds after the real end of speech before the sound may be heard."""
    return SOUND_KIND[kind(text)] if seen == FINISHED else SOUND[seen]
