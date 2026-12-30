"""Fixed rules in code (no model decides these): what counts as yes or no, which requests are risky,
and whether a permission request can be said aloud in full. Word lists follow Orca's Call mode
(from the old Call mode), tightened as the item 180 plan asks: a bare "ok", "okay" or "sure" is not a yes."""

import re

import one_voice

REFUSAL_WORDS = {"no", "not", "nope", "nah", "don't", "dont", "never", "deny", "reject", "refuse", "stop", "cancel", "wait",
                 "nahi", "nahin", "mat", "ruk", "ruko", "but", "hold"}


def normal(text: str) -> str:
    text = (text or "").lower().replace("‘", "'").replace("’", "'")
    text = re.sub(r"[^\w'\s]+", " ", text)
    return " ".join(w.strip("'") for w in text.split() if w.strip("'"))


def words(text: str) -> list[str]:
    return normal(text).split()


def holds_refusal_word(text: str) -> bool:
    return any(w in REFUSAL_WORDS or w.endswith("n't") for w in words(text))


# A plain yes: one or more words of agreement ("yes yes yes", "yeah do it", "yes, that's right", "haan"), with only filling words between.
# A word of its own that is not here ("for the other one", "tomorrow") makes it something else; so does any refusal word ("but", "stop").
_AGREE = (r"(?:yes|yeah|yep|yup|haan|haa|han|correct|exactly|absolutely|definitely|confirmed|of course|that's right|that is right|that's correct|"
          r"that is correct|that's what i said|i did say that|i did say so|i did|i do|i said that|i said so|i said yes|go ahead|go for it|"
          r"do it|do that|please do|(?:allow|approve)(?: (?:it|that|this))?)")
_FILLING = r"(?:please|now|ok|okay|sure|right|that|it|thanks|thank you|um|uh|so|ji|then|just)"
_YES = re.compile(rf"^(?:{_FILLING} )*{_AGREE}(?: (?:{_AGREE}|{_FILLING}))*$")


def explicitly_approves(text: str) -> bool:
    """The WHOLE utterance must be a plain yes. Anything added, hedged or negated is not approval."""
    said = normal(text)
    return bool(said) and not holds_refusal_word(said) and bool(_YES.match(said))


def without_leading_yes(text: str) -> str:
    """"Yes, that's right, water the plants" is "water the plants": what is left after the words of agreement."""
    said = normal(text)
    while True:
        found = re.match(rf"^(?:{_AGREE}|{_FILLING})(?: |$)", said)
        if not found:
            return said
        said = said[found.end():]


# Answers to "Did you say ...?" only. It never approves a permission request.
_PASS_ON = re.compile(r"^(?:yes|yeah|yep)(?: please)? (?:send|pass) (?:it|that)(?: on| through)?(?: please)?$")


def confirms_passing_on(text: str) -> bool:
    said = normal(text)
    return not holds_refusal_word(said) and bool(_PASS_ON.match(said))


_REFUSE = (r"(?:(?:don't|do not|dont) (?:allow|approve|do|run)(?: (?:it|that|this))?|deny(?: it| that)?|reject(?: it| that)?|refuse(?: it| that)?|"
           r"cancel(?: it| that)?|stop(?: it| that| this)?)")
_NOPE = (rf"(?:no|nope|nah|nahi|nahin|don't|do not|leave it|i didn't say that|i did not say that|i didn't|that's wrong|that's not right|not that|{_REFUSE})")
_NO = re.compile(rf"^(?:{_NOPE})(?: (?:{_NOPE}|thanks|thank you|please|um|uh|ji))*$")


# What the recogniser writes when somebody says a lone "no" (made-up and real voices: "Novo", "Nova", "Know"). After a question from the voice a lone
# word that sounds like no is a no. Never the other way round: nothing unclear counts as yes.
_SOUNDS_LIKE_NO = {"no", "nope", "nah", "naw", "nay", "noh", "novo", "nova", "know", "gnaw", "now", "no no", "no thanks", "no thank you"}


def sounds_like_no(text: str) -> bool:
    return normal(text) in _SOUNDS_LIKE_NO


def clearly_refuses(text: str) -> bool:
    return sounds_like_no(text) or bool(_NO.match(normal(text)))


_ANSWERISH = {"yes", "yeah", "yep", "ok", "okay", "sure", "allow", "approve", "ahead", "go", "no", "nope", "nah", "don't", "dont",
              "wait", "think", "maybe", "deny", "reject", "cancel", "stop", "fine", "right", "alright"}


def sounds_like_an_answer(text: str) -> bool:
    """Short, with a yes-or-no-ish word: treat as an attempt to answer the question just asked."""
    said = words(text)
    return 0 < len(said) <= 8 and any(w in _ANSWERISH for w in said)


def is_risky(*texts: str) -> bool:
    """Hard to undo, or reaches other people: checked with the owner first (one_voice.py)."""
    return one_voice.needs_check(*texts)


def holds_secret(text: str) -> bool:
    return bool(_SECRET.search(text or ""))


def is_bare_stop(text: str) -> bool:
    return normal(text) in {"stop", "stop talking", "quiet", "be quiet", "shush", "enough", "hush", "stop it", "shut up", "pause"}


def wants_only_done(text: str) -> bool:
    said = normal(text)
    return bool(re.search(r"\b(only|just) tell me when\b|\bno (progress )?(updates|notes)\b|\bstop (the )?(updates|progress notes)\b", said))


_SECRET = re.compile(r"(password|passwd|secret|token|api[_-]?key|authorization|bearer|private[_-]?key|sk-[A-Za-z0-9]|ghp_|AKIA)", re.I)
_CHAINED = re.compile(r"(\n|&&|\|\||[;|<>`]|\$\(|\$\{|\s&\s)")
MAX_SPOKEN_WORDS = 24


def speakable(detail: str) -> str | None:
    """The exact operation as words for the voice, or None when it cannot be said in full (then: tap only).
    None when it is cut, long, holds something secret-looking, or is more than one operation."""
    text = (detail or "").strip()
    if not text or len(text) > 120 or "…" in text or text.endswith("...") or _SECRET.search(text) or _CHAINED.search(text):
        return None
    if re.search(r"[A-Za-z0-9+/=_-]{32,}", text) or re.search(r"https?://\S{30,}", text):
        return None
    if any(ord(c) < 32 or ord(c) > 126 for c in text):
        return None
    # Every mark is said, so what is heard is exactly what would run.
    out = text
    for mark, word in (("\\", "backslash"), ("/", "slash"), ("_", "underscore"), ("*", "star"), ("~", "tilde"),
                       ("=", "equals"), ("@", "at"), ("&", "and"), ("%", "percent"), ("^", "caret"), ("#", "hash"),
                       ("-", "dash"), (".", "dot"), (":", "colon"), (",", "comma"), ("+", "plus"), ("$", "dollar"),
                       ("!", "exclamation mark"), ("?", "question mark"), ('"', "quote"), ("'", "single quote"),
                       ("(", "open bracket"), (")", "close bracket"), ("{", "open brace"), ("}", "close brace"),
                       ("[", "open square bracket"), ("]", "close square bracket")):
        out = out.replace(mark, f" {word} ")
    out = " ".join(out.split())
    return out if len(out.split()) <= MAX_SPOKEN_WORDS else None


# The three spoken call commands (item 352). Fixed words in code, never a model, never passed to a chat.
# A command counts only when it is the WHOLE sentence: capitals and punctuation are ignored and "please" may come
# before or after, nothing else may. "Stop", "um" and "start" mean nothing new.
PAUSE, RESUME, END = "pause", "resume", "end"
# The way of taking turns (item 350): "switch to Listen and Done mode" and "switch to Normal mode", also with "move to".
MODE_LISTEN, MODE_NORMAL = "mode_listen_done", "mode_normal"
_COMMANDS = {"stop listening": PAUSE, "resume listening": RESUME, "start listening": RESUME, "cut the call": END, "end the call": END,
             # What the speech recognition wrote for "cut the call" in 6 of 24 quiet trials (British voices): a whole-sentence match only.
             "cut the caller": END, "cut the coal": END,
             **{f"{lead} to {mode} mode": command for lead in ("switch", "move") for mode, command in
                (("listen and done", MODE_LISTEN), ("normal", MODE_NORMAL))}}


def call_command(text: str) -> str | None:
    """PAUSE, RESUME or END when the whole sentence is one of the three commands (with an optional please), else None."""
    said = words(text)
    while said and said[0] == "please":
        said = said[1:]
    while said and said[-1] == "please":
        said = said[:-1]
    return _COMMANDS.get(" ".join(said))


# The answer to "A reply came in. Shall I read it?": only a plain yes, or a plain "read it".
_READ = re.compile(r"^(?:(?:yes|yeah|yep)(?: please)?|(?:(?:yes|yeah|yep) )?(?:please )?read (?:it|that)(?: out| aloud)?(?: please)?"
                   r"|(?:yes|yeah|yep) (?:go ahead|do it))$")


def confirms_reading(text: str) -> bool:
    said = normal(text)
    return not holds_refusal_word(said) and bool(_READ.match(said))
