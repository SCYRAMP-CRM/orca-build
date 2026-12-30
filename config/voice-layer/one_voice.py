"""The voice is the chat (item 357): one layer. What it says by itself when a request starts, and which requests it checks first.

The voice speaks as the chat, in the first person, and never names a second one. It never asks whether to send. It asks "Did you say ...?"
only before the few things that are hard to undo or reach other people, because a misheard word there has nothing else to stop it in a
chat with full access."""

import re

import rules
import voice_history

_NEGATED = re.compile(r"\b(?:don't|dont|do not|without|not|never|no need to|instead of)\s+(?:\w+\s+){0,2}?"
                      r"(?:delet|remov|eras|wip|publish|releas|deploy|push|pay|buy|send|e-?mail|post|text|messag)\w*", re.I)
# "The delete button", "push notifications", "the release notes": a thing on a screen, not something to do.
_THING = re.compile(r"\b(?:delete|remove|publish|release|deploy|push|send|pay|buy|post|share|e-?mail|message|text)\s+"
                    r"(?:buttons?|icons?|keys?|options?|dialogs?|functions?|commands?|shortcuts?|notes|notifications?|box|field|page|screen|menu)\b", re.I)
_ASKING = re.compile(r"^\W*(?:(?:so|and|okay|ok|hey|well)\W+)*(?:how|why|did|does|do|is|are|was|were|where|which|who|has|have|what)\b(?!\s+about\b)", re.I)
_AND_THEN = re.compile(r"\b(?:and|then)\b", re.I)

_DELETE = re.compile(
    r"\b(?:delete|deleting|erase|erasing|wipe|wiping|truncate|purge|destroy|uninstall|rm)\b"
    r"|\bformat\s+(?:\w+\s+){0,3}(?:disks?|drives?|cards?|partitions?)\b"
    r"|\b(?:drop|reset|overwrite)\s+(?:\w+\s+){0,3}(?:tables?|databases?|disks?|drives?|repos?|repository|branch|data)\b"
    r"|\b(?:remove|removing|get rid of|throw away|clear out)\s+(?:\S+\s+){0,5}(?:files?|folders?|director(?:y|ies)|branch(?:es)?|drafts?|backups?|data|"
    r"databases?|tables?|records?|rows?|chats?|accounts?|users?|servers?|repos?|repository|builds?|releases?|copies|copy|photos?|pictures?|documents?)\b", re.I)
_PUBLISH = re.compile(
    r"\b(?:publish|publishing|deploy|deploying|ship|shipping)\b|\bforce[- ]push\b|\b(?:go|put|make|push)\s+(?:\w+\s+){0,3}live\b"
    r"|(?<!the )(?<!a )(?<!last )(?<!next )(?<!this )(?<!new )(?<!latest )(?<!that )(?<!each )(?<!every )\breleas(?:e|ing)\s+(?:it|this|that|them|the|to|version|v?\d)"
    r"|\bpush(?:ing)?\b(?!\s+(?:back|button|notification|the\s+button))", re.I)
_PAY = re.compile(r"\b(?:pay|paying|buy|buying|purchase|refund|subscribe to)\b|\b(?:transfer|wire)\s+(?:\S+\s+){0,3}(?:money|funds|rupees|dollars|pounds|euros|lakhs?)\b"
                  r"|\bplace (?:an |the )?order\b", re.I)

# Someone, as opposed to the chat itself, a file or a screen.
_ROLE = (r"(?:him|her|them|everyone|everybody|people|(?:the |my |our |his |her |their |all |a )(?:\w+ )?(?:clients?|customers?|teams?|group|boss|manager|"
         r"colleagues?|leads?|users?|staff|suppliers?|vendors?|accountant|lawyer|friends?|family|wife|husband|brother|sister|mother|father|mum|dad|"
         r"doctor|landlord|partner|office|contacts?|subscribers?|members?|candidates?|students?|patients?))")
_NOT_PEOPLE = r"(?!Home\b|Orca\b|Claude\b|Codex\b|Dev\b|Build\b|I\b|The\b|This\b|That\b|Main\b|Notes?\b|GitHub\b|Slack\b)"
_NAME = rf"(?:{_NOT_PEOPLE}[A-Z][a-z]+)"
_TO_SOMEONE = re.compile(rf"\b(?i:send|sending|forward|post|write|reply|share|mail|e-?mail)\b[^.?!;]{{0,120}}?\b(?i:to|with)\s+(?:(?i:{_ROLE})\b|{_NAME})")
_SOMEONE_IT = re.compile(rf"\b(?i:send|forward|e-?mail|mail|text|message|whatsapp|invite|reply to|dm|tweet)\s+(?:(?i:{_ROLE})\b|{_NAME})")
_BY_MAIL = re.compile(r"\b(?:send|sending|write and send|reply to|answer)\s+(?!me\b|us\b)(?:\S+\s+){0,4}?(?:e-?mails?|text messages?|sms|whatsapp|invites?|invitations?|newsletter)\b"
                      r"|\b(?:send|post|share)\b[^.?!;]{0,80}\b(?:by|via|on|over|to)\s+(?:e-?mail|mail|gmail|whatsapp|sms|slack|twitter|linkedin|facebook|instagram|telegram)\b"
                      r"|\b(?:tweet|e-?mail)\s+(?:it|this|that)\b", re.I)


def _checks(sentence: str) -> bool:
    if _ASKING.match(sentence) and not _AND_THEN.search(sentence):
        return False
    said = _THING.sub(" ", _NEGATED.sub(" ", sentence))
    if any(p.search(said) for p in (_DELETE, _PUBLISH, _PAY)):
        return True
    return any(p.search(said) for p in (_TO_SOMEONE, _SOMEONE_IT, _BY_MAIL))


# Writing a fault down does nothing by itself, whatever words the fault is about.
_NOTES_A_FAULT = re.compile(
    r"^\W*(?:(?:yes|yeah|okay|ok|so|and|also|now|please|can you|could you)\W+)*(?:note|record|log|write down|add|report|remember|save)\b"
    r"(?:(?:\W+[\w']+){0,7}?\W+(?:faults?|flaws?|bugs?|problems?|issues?|complaints?)\b|\W+(?:this|that|it)\W+to\W+the\W+fix\b)", re.I)
_THEN_DO = re.compile(r"\b(?:and|then)\s+(?:(?:also|then|please)\s+)*(?:delete|erase|wipe|remove|publish|release|deploy|push|pay|buy|send|e-?mail)\b", re.I)


def notes_a_fault(text: str) -> bool:
    """What follows a colon tells the fault; an order of its own stands before it or in a later sentence."""
    if not _NOTES_A_FAULT.match(text or ""):
        return False
    first, *later = re.split(r"(?<=[.?!;])\s+", text)
    return not any(_THEN_DO.search(part) for part in (first.split(":")[0], *later))


def needs_check(*texts: str) -> bool:
    """Deleting, publishing or releasing, pushing, paying, and writing to a person. Nothing else is asked about."""
    return any(_checks(s) for text in texts if not notes_a_fault(text)
               for s in re.split(r"(?<=[.?!;])\s+", text or "") if s.strip())


_PLAIN_PUSH = re.compile(r"(?<!force )(?<!force-)\bpush(?:ing)?\b(?!\s+(?:\w+\s+){0,4}(?:live|prod|production|public|everyone|users|customers|clients)\b)", re.I)


def truly_risky(text: str) -> bool:
    """Deleting, putting in public or live, paying, writing to a person: a plain push of code is not among them."""
    return needs_check(_PLAIN_PUSH.sub("move", text or ""))


# The question before something hard to undo names the action and what it is done to, never the whole text.
_NEXT_ORDER = re.compile(r"(?<=[.?!;])\s+|,?\s+(?=(?:and then|then|and also)\b)|,?\s+(?=and (?:make|push|delete|send|publish|pay|e-?mail|deploy|"
                         r"release|remove|write|create|add|run|save|tell|post)\b)", re.I)
_OPENING = re.compile(r"^(?:(?:and|also|then|now|so|okay|ok|yes|please|can you|could you|would you|i want you to|i need you to|i'd like you to)\b[\s,]*)+", re.I)
_WHY = re.compile(r"(?:,\s*|\s+)(?:which|because|so that|using|where|while|saying)\b", re.I)
_POINTS = re.compile(r"\b(?:it|them|there)\b", re.I)
SHORT_WORDS = 14
# A piece that only narrows what was said before ("from last week", "except the newest") is part of the target: it is never left out.
_NARROWS = re.compile(r"^(?:from|in|on|of|for|under|older|newer|before|after|since|except|only|but|not|without|called|named)\b", re.I)


def _trim(clause: str) -> str:
    clause = _OPENING.sub("", clause.strip()).strip(" ,.!?;:")
    found = _WHY.search(clause)
    if found and len(clause[:found.start()].split()) >= 3:
        clause = clause[:found.start()]
    words = clause.split()
    if len(words) <= SHORT_WORDS:
        return clause
    to = max((i for i, w in enumerate(words) if w.lower() in ("to", "with")), default=0)     # who it reaches is never cut off
    tail = words[to:to + 4] if to >= 9 else []
    return " ".join(words[:9] + ["and so on"] + tail)


def short_action(text: str) -> str:
    """"Make the reports folder public and then delete the drafts, because ..." is asked about in a few words."""
    clauses = []
    for piece in _NEXT_ORDER.split(" ".join((text or "").split())):
        if clauses and _NARROWS.match(piece.strip()):
            clauses[-1] = f"{clauses[-1].rstrip(' .!?;,')} {piece.strip()}"
        elif piece.strip():
            clauses.append(piece)
    if not clauses:
        return ""
    wanted = []
    for i, clause in enumerate(clauses):
        if needs_check(clause):
            if i and _POINTS.search(clause) and i - 1 not in wanted:
                wanted.append(i - 1)        # "... and push the list into it": what "it" is was said just before
            wanted.append(i)
    return " and ".join(_trim(clauses[i]) for i in (wanted or [0]))


_SMALL = set("the a an to into of and in on it that this please my our your i you we can could will would now just yes said say so then for is be".split())


def content_words(text: str) -> set:
    found = re.findall(r"[a-z0-9]+", (text or "").lower())
    return {w[:-1] if len(w) > 3 and w.endswith("s") else w for w in found if w not in _SMALL}


def restates(reply: str, action: str, said: str = "") -> bool:
    """The owner's answer is the instruction again in clear words: most of what was asked about, and nothing that was not there."""
    rest = rules.without_leading_yes(reply)
    if not rest or rules.holds_refusal_word(rest) or is_question(reply):
        return False
    mine, asked = content_words(rest), content_words(short_action(action))
    return (len(mine) >= 2 and mine <= content_words(f"{action} {said}") and len(mine & asked) >= max(2, round(0.6 * len(asked))))


_YES_THAT = re.compile(
    r"^(?:(?:yes|yeah|yep|correct|right|exactly)(?: please)? )?"
    r"(?:i did|i do|that's right|that is right|that's correct|that's what i said|correct|exactly)(?: please)?$"
    r"|^(?:yes|yeah|yep)(?: please)? (?:delete|remove|erase|wipe|publish|release|deploy|push|pay|buy|send|email|mail|post|text|message)"
    r"(?: (?:it|that|this|them|those|these))?(?: now)?(?: please)?$")


def said_yes(normal_text: str) -> bool:
    return bool(_YES_THAT.match(normal_text))


def corrects(normal_text: str) -> bool:
    """"No, the old backups": more than a no, so it is a new wording and not an answer."""
    words = normal_text.split()
    return len(words) > 2 and words[0] in ("no", "nope", "nah")


def check_question(text: str, lead: str = "") -> str:
    said = short_action(text).rstrip(".!? ")
    if len(said) > 1 and said[0].isupper() and said[1].islower() and not said.startswith("I "):
        said = said[0].lower() + said[1:]
    return f"{lead}Did you say {said}?"


def starting(text: str, waits: bool, change: bool) -> str:
    """Said once, at the moment the work starts, when nothing was said about it before. `waits`: a permission question is open, so
    the chat takes it after the answer."""
    if change:
        return "Got it, I'll take that in."
    asks = bool(_ASKING.match(text or "")) or (text or "").strip().endswith("?")
    if waits:
        return "I'll look at that next." if asks else "I'll do that next."
    return "Let me check." if asks else "I'm on it."


# ------------------------------------------------------------------ jobs: their names, and what is said the moment one is understood
MAX_NAME = 48


def job_name(name) -> str:
    """The short spoken name of a job, "the feasibility report". Empty when there is none that can be said."""
    said = " ".join(re.sub(r"[^\w\s'+&.-]", " ", str(name or "")).split()).strip(" .")
    if _NAME_IS_QUESTION.match(said):
        return ""                                    # "the When was the pump" is no name: a question is named by what it is about
    return said if 0 < len(said) <= MAX_NAME else ""


_LEAD_VERB = re.compile(r"^(?:(?:please|also|and|now|then|so|okay|ok|can you|could you|would you|i want you to|i'd like you to|i would like you to|go and)\s+)*"
                        r"(?:make|write|create|build|save|add|prepare|draft|find|put together|compose|generate|produce|list|give me|get me|do|run|start|set up|plan|work out)(?:\s+|$)", re.I)
_LEAD_ARTICLE = re.compile(r"^(?:a|an|the|some|one|me)\s+", re.I)
_CUT_AT = re.compile(r"(?:[,;:]|\s(?:in|into|to|as|inside) (?:a |an |the )?(?:text |new |separate )?(?:file|document|doc|folder)\b|\sand (?:save|put|then|write)\b|"
                     r"\s(?:that|which|with|so that|where|using)\s)", re.I)
_TRAILING = {"a", "an", "the", "of", "for", "and", "to", "in", "on", "with", "about", "at", "from", "by", "or", "that", "which"}


_NAME_IS_QUESTION = re.compile(r"^(?:the\s+)?(?:when|what|where|who|whom|whose|why|how|which|is|are|was|were|do|does|did|can|could|will|would|should)\b", re.I)
_PREPOSITION = {"of", "in", "on", "at", "for", "with", "from", "to", "by", "about", "last", "was", "is", "are", "were"}


def _question_name(said: str) -> str:
    """"When was the pump last serviced?" is "your question about the pump"; with nothing to name it by, "your question"."""
    words = re.sub(r"[^\w\s'-]", " ", said).split()
    for i, word in enumerate(words):
        if word.lower() in ("the", "a", "an", "my", "our", "this", "that") and i + 1 < len(words):
            rest = []
            for w in words[i + 1:i + 4]:
                if w.lower() in _PREPOSITION and rest:
                    break
                rest.append(w)
            if rest:
                return job_name("your question about " + ("the " if word.lower() in ("the", "this", "that") else word.lower() + " ") + " ".join(rest))
    return "your question"


def title_from(text) -> str:
    """The spoken name of a job from its own words, when the speaking model gave none: "Write a short poem about the monsoon in a file called
    Poem." is "the short poem about the monsoon". Empty when nothing sayable is left. A job number is never a name."""
    said = " ".join(re.split(r"(?<=[.!?])\s", " ".join(str(text or "").split()), maxsplit=1)[:1])
    if said.strip().endswith("?") or _NAME_IS_QUESTION.match(said.strip()):
        return _question_name(said)
    said = _LEAD_VERB.sub("", said.strip(" .!?"), count=1)
    said = _LEAD_ARTICLE.sub("", said, count=1)
    cut = _CUT_AT.search(said)
    words = (said[:cut.start()] if cut else said).replace(".", " ").split()[:8]
    while words and words[-1].lower() in _TRAILING:
        words.pop()
    while words:
        name = job_name("the " + " ".join(words))
        if name:
            return name
        words.pop()
    return ""


# "Go and find out": a look back that gave no answer. The model does not reliably write the line for it, so the app does.
_COULD_NOT = re.compile(r"\b(?:could ?n[o']t|couldn't|can't|cannot|did ?n[o']t|didn't|have ?n[o']t|haven't) (?:find|see)\b|\bfound (?:nothing|no )|"
                        r"\bi (?:do not|don't) (?:know|have (?:that|any|a record))|\bnothing (?:in this chat )?(?:about|on|matches)\b", re.I)
_WHAT_WAS_SAID = re.compile(r"\b(?:did|have|had|was|were) (?:i|we)\b.{0,30}\b(?:say|said|ask|asked|mention|mentioned|tell|told|talk|talked)\b|"
                            r"\b(?:i|we) (?:say|said|ask|asked|mention|mentioned|told)\b", re.I)
FINDING_OUT = "I'll find out and tell you."


def must_find_out(utterance: str, answer: str) -> bool:
    """A question, not about what was said earlier, whose looked-up answer says it was not found."""
    said = " ".join((utterance or "").split())
    return is_question(said) and not _WHAT_WAS_SAID.search(said) and bool(_COULD_NOT.search(answer or ""))


def understood(parts: list[dict], after_okay: bool = False) -> str:
    """Said at once when the speaking model gave no words of its own. It says what was heard, and promises nothing yet: the job may
    still be waiting for the owner to finish."""
    names = {kind: list(dict.fromkeys(p["title"] for p in parts if p["kind"] == kind and p["title"])) for kind in ("new", "change", "stop")}
    said = []
    if after_okay:
        # "Okay." was said a moment ago: no second "Got it" or "Okay"; what is true now, and nothing about having started
        if names["new"]:
            said.append("I'm on " + " and ".join(names["new"]) + ".")
        if names["change"]:
            said.append("I'm changing " + " and ".join(names["change"]) + ".")
        if names["stop"]:
            said.append("I'm stopping " + " and ".join(names["stop"]) + ".")
        return " ".join(said) or "I'm on it."
    if names["new"]:
        said.append("Got it, " + " and ".join(names["new"]) + ".")
    if names["change"]:
        said.append("Right, I'll change " + " and ".join(names["change"]) + ".")
    if names["stop"]:
        said.append("Okay, I'll stop " + " and ".join(names["stop"]) + ".")
    return " ".join(said) or "Got it."


# "Got it, the report." said first, with the instruction line behind it. When no valid line follows, the words claimed work that did not start.
_CLAIMS_WORK = re.compile(r"^\W*(?:(?:ok|okay|right|sure|alright)\W+)?(?:got it|on it|i'?m on it|will do|right away|i'?m starting|starting)\b", re.I)
# An order the owner can be taken at their word for: it starts with a verb that asks for work to be done.
_ORDER_START = re.compile(r"^\W*(?:(?:and|also|then|now|just|please|ok|okay|so|can you|could you|would you|will you|i want you to|i need you to|i'd like you to)\b[\s,]*)*"
                          r"(?:make|write|create|add|build|find|search|draw|plan|list|run|prepare|compile|summari[sz]e|look up|open|fix|update|"
                          r"generate|design|calculate|compare|translate|draft|show|read|get|set up|start|check|count|work out|put together|give me|look into|note down|book|sort out|estimate|research|figure out|review|print)\b\s+(?!(?:it|them|that|this|those|these|one|the same|another|more|some more|less)\b)\S", re.I)   # not a change of something earlier
NOT_STARTED = "Sorry, I didn't get that started. Say it again?"
CUT_OFF = "That sounded cut off, so I haven't started anything. Go on."
LONG_TALK_WORDS = 20      # this many words with no order among them is an explanation, not a request


# The made-ready "Okay." (item 357): played when an order has been heard and no word of the model has come 1.2 s after the end of speech.
OPENER = "Okay."
_OPENER_VERB = (r"(?:make|write|create|add|build|find|search|draw|plan|list|run|prepare|compile|summari[sz]e|look up|open|fix|update|generate|design|"
                r"calculate|compare|translate|draft|show|read|get|set up|start|check|count|work out|put together|stop|drop|cancel|forget|change|replace|"
                r"use|put|switch|rename|move|keep|leave|finish|continue|redo|undo|take out|remove the|do)")
_OPENER_START = re.compile(r"^\W*(?:(?:and|also|then|now|just|please|ok|okay|so|actually|no wait|no|wait)\b[\s,]*)*"
                           r"(?:(?:can you|could you|would you|will you|i want you to|i'd like you to)\s+)?" + _OPENER_VERB + r"\b", re.I)
_QUESTION_START = re.compile(r"^\W*(?:what|who|whom|whose|which|when|where|why|how|is|are|was|were|do|does|did|has|have|had|am|will|would|shall|should)\b", re.I)
_LEAD_ACK = re.compile(r"^\W*(got it|okay|ok|sure|right|alright|yes)\b[\s,.!]*", re.I)


def wants_opener(utterance: str, looks_whole: bool = True) -> bool:
    """A clear order (a new job, a change or a stop), not a question, not one of the risky ones that are asked about first."""
    said = " ".join((utterance or "").split())
    if not said or not looks_whole or needs_check(said):
        return False
    polite = re.match(r"^\W*(?:(?:please|ok|okay|and|also|so|now)\b[\s,]*)*(?:can|could|would|will) you\b", said, re.I)
    if (said.endswith("?") and not polite) or _QUESTION_START.match(said):
        return False
    return bool(_OPENER_START.match(said))


def after_opener(words: str) -> str:
    """What the model wrote, once "Okay." has been said: no second "Got it," / "Okay," / "Sure,". "Got it, the report." becomes "I'm on the report."."""
    found = _LEAD_ACK.match(words or "")
    if not found:
        return words
    rest = (words[found.end():]).lstrip()
    if found.group(1).lower() == "got it" and re.match(r"the\b", rest, re.I):
        return "I'm on " + rest
    return rest[:1].upper() + rest[1:]


# A claim about a stop or a change that has not been confirmed: "Dropped the packing list.", "I'll stop it.", "I've cancelled it."
_CLAIMS_PAST = re.compile(r"^\W*(?:(?:ok|okay|right|sure|alright)\W+)?(?:i'?ve |i have )?(?:dropped|stopped|cancell?ed|removed|scrapped|changed|updated)\b", re.I)
_CLAIMS_STOP_CHANGE = re.compile(r"^\W*(?:(?:ok|okay|right|sure|alright)\W+)?(?:(?:i'?ve |i have )?(?:dropped|stopped|cancell?ed|scrapped|changed|updated)\b|"
                                 r"(?:i'?ll|i will|i'?m going to|let me|i'?m) (?:stop|drop|cancel|change|update|scrap|stopping|dropping|cancell?ing|changing|updating)\b)", re.I)
_STOP_INTENT = re.compile(r"\b(?:stop|drop|cancel|never ?mind|forget|leave|scrap|kill|end|abandon)\b", re.I)
_CHANGE_INTENT = re.compile(r"\b(?:instead|rather than|change|make it|use|add|shorter|longer|bigger|smaller|taller|only|not|but)\b|\d+", re.I)
# A half sentence that is only a change: "15 instead of 10", "no, the other one".
_FRAGMENT = re.compile(r"^\W*(?:(?:and|no|ok|okay|so|sorry|wait|actually)\b[\s,]*)*(?:\w+(?:[- ]\w+)? (?:instead of|rather than|not) \w+(?:[- ]\w+)?|"
                       r"(?:the )?(?:other|first|second|last|same|previous) (?:one|job)|that one|this one|the one before)\W*$", re.I)


_Q_START = re.compile(r"^\W*(?:(?:and|so|but|ok|okay|also|now)\b[\s,]*)*(?:what|who|whom|whose|which|when|where|why|how|did|do|does|have|has|had|is|are|was|were|am)\b", re.I)
_POLITE = re.compile(r"^\W*(?:(?:please|ok|okay|and|also|so|now)\b[\s,]*)*(?:can|could|would|will) you\b", re.I)
_ORDER_LIKE = re.compile(r"^\W*(?:(?:no|ok|okay|so|and|please|now|wait|actually)\b[\s,]*)*(?:never ?mind|forget (?:it|that|about)|scrap (?:it|that)|leave (?:it|that)|"
                         r"(?:can|could|would|will) you\b|stop|drop|cancel|scrap|abandon)", re.I)


def is_question(utterance: str) -> bool:
    """A question about something, not an order: a question word or "did / have / are you ..." first, or a question mark; the polite
    "can you / could you / would you / will you ..." is an order."""
    said = " ".join((utterance or "").split())
    if _POLITE.match(said):
        return False
    return said.endswith("?") or bool(_Q_START.match(said))


def is_order_like(utterance: str) -> bool:
    """The words give an order (an order verb first, or stop / drop / never mind ...); a statement or a question does not."""
    said = " ".join((utterance or "").split())
    return bool(_ORDER_LIKE.match(said) or _OPENER_START.match(said))


def unsettled_claim(utterance: str, spoken: str) -> bool:
    """The reply claims a stop or a change that has no line behind it, and the owner's words were an order (not a question or a remark)."""
    return (claims_past(spoken) or claims_stop_or_change(spoken)) and not is_question(utterance) and is_order_like(dedupe_sentences(utterance))


def claims_past(spoken: str) -> bool:
    return bool(_CLAIMS_PAST.match(spoken or ""))


def claims_stop_or_change(spoken: str) -> bool:
    return bool(_CLAIMS_STOP_CHANGE.search(spoken or ""))


def stop_intent(utterance: str) -> bool:
    return bool(_STOP_INTENT.search(utterance or ""))


def change_intent(utterance: str) -> bool:
    return bool(_CHANGE_INTENT.search(utterance or ""))


def is_fragment(utterance: str) -> bool:
    return bool(_FRAGMENT.match(" ".join((utterance or "").split())))


def dedupe_sentences(utterance: str) -> str:
    """The same sentence twice in a row (the recogniser under load) counts once."""
    parts, last = [], None
    for sentence in re.split(r"(?<=[.!?])\s+", " ".join((utterance or "").split())):
        key = re.sub(r"[^a-z0-9 ]+", "", sentence.lower()).strip()
        if sentence and key != last:
            parts.append(sentence)
        last = key
    return " ".join(parts)


_WORD_NUMBERS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen "
                                             "eighteen nineteen twenty".split())}
_WORD_NUMBERS.update({"thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90, "hundred": 100})


def numbers(text: str) -> set:
    """The figures in these words, as numbers: "10" and "ten" are the same."""
    found = {int(n) for n in re.findall(r"\d+", text or "")}
    found |= {_WORD_NUMBERS[w] for w in re.findall(r"[a-z]+", (text or "").lower()) if w in _WORD_NUMBERS}
    return found


# The rest of a sentence that left too early ("in a file called water." after "Write a one page note about saving water at home."): it starts with
# a preposition or a joining word and holds no order verb of its own.
_CONTINUATION = re.compile(r"^\W*(?:(?:and|but|also|then|plus)\b[\s,]*)?(?:in|on|for|with|to|at|by|using|called|named|about|from|into|as|of|under|inside|within|"
                           r"without|than|containing|including|saved|written|titled)\b", re.I)


_SET_PHRASES = re.compile(r"^\W*(?:(?:and|but|so|well|oh|ok|okay)\b[\s,]*)*(?:by the way|on second thoughts?|to be honest|to be fair|to be frank|for now|for example|for instance|for what it'?s worth|"
                          r"for sure|for real|in fact|in general|in any case|in the meantime|in my opinion|in that case|in other words|at the moment|at least|at first|at once|"
                          r"as i said|as i mentioned|as far as i know|as well|with pleasure|of course|on the other hand|on reflection|on top of that)\b", re.I)


def is_set_phrase(utterance: str) -> bool:
    """"By the way, who won yesterday": it begins like a continuation and is not one."""
    return bool(_SET_PHRASES.match(utterance or ""))


# The second half of a sentence that began with its own words and not a joining word ("Make a feasibility report." / "It should cover the Bhubaneshwar plot.",
# "Open the soil report." / "And read the part about water."): "it/they should ..." and "and/then read ...". A remark ("It should be fine.", "It should work now.")
# is none of the job's.
_MODAL_SECOND_HALF = re.compile(r"^\W*(?:(?:and|also|then)\b[\s,]*)*(?:it|they)\s+(?:should|must|has to|have to|needs to|need to|shall)\s+(.+)$", re.I)
_REMARK_AFTER_MODAL = re.compile(r"^(?:(?:also|just|all|really|probably|still|now)\s+)*(?:be\s+(?:(?:all|just|pretty|quite|more than)\s+)*(?:fine|okay|ok|alright|good|enough|done)\b|work\b|works\b)", re.I)
_VERB_SECOND_HALF = re.compile(r"^\W*(?:and|then)\b[\s,]*(?:read|show|include|use|put|save|mark|highlight|compare)\s+\S", re.I)


# "Add two lifts." / "One for goods and one for people.": a share-out of what was just said (one / two / the first / the other / each / both + for, of, is, should ...).
_SHARE_SECOND_HALF = re.compile(r"^\W*(?:(?:and|but)\b[\s,]*)?(?:one|two|three|four|five|six|the first|the second|the third|the other|the last|another|each|both)\s+(?:one\s+|of them\s+|of these\s+|of those\s+)?"
                                r"(?:for|is|are|should|must|to|with)\s+(?P<rest>\S.*)$", re.I)
# "I like the first drawing." / "But change the staircase to the north side.": a but + an order that changes what was just said.
_BUT_SECOND_HALF = re.compile(r"^\W*but\b[\s,]*(?:change|make|move|put|use|leave|swap|replace|add|remove|drop|skip|raise|lower|widen|shorten|turn|paint)\s+\S", re.I)


def _second_half(said: str) -> bool:
    modal = _MODAL_SECOND_HALF.match(said)
    if modal:
        return not _REMARK_AFTER_MODAL.match(modal.group(1).strip())
    share = _SHARE_SECOND_HALF.match(said)
    if share and not _REMARK_AFTER_MODAL.match("be " + share.group("rest").strip()):
        return True                                    # "Both are fine." is a remark, "Both of them for the second tower." is not
    return bool(_VERB_SECOND_HALF.match(said) or _BUT_SECOND_HALF.match(said))


def is_continuation(utterance: str) -> bool:
    said = " ".join((utterance or "").split())
    return (bool(said) and len(said.split()) <= 12 and (bool(_CONTINUATION.match(said)) or _second_half(said)) and not said.endswith("?")
            and not _QUESTION_START.match(said) and not is_set_phrase(said))


# The lines the voice itself puts in front of a message to the model (live.py: HEARD_LINE, NOTHING_LINE, CUT_LINE; bot.py: TWO_THINGS). A model may copy
# them into the text of a job; they are taken out before anything else looks at that text.
_MARKERS = (
    re.compile(r'\(They heard only this of your last answer: ".*?"\)', re.I | re.S),
    re.compile(r"\(They heard nothing of your last answer; forget (?:it\. What follows is the whole of what they said|that answer\. What they said before still stands)\.\)", re.I),
    re.compile(r"\(Your last answer was cut short by what follows\.\)", re.I),
    re.compile(r"They said these two things one after the other, before you could answer the first\. Take each as its own thing, "
               r"unless the second plainly goes on from the first:", re.I),
)


def strip_markers(text: str) -> str:
    """The text without the voice's own marker lines. A text with no marker in it is returned exactly as it is (its line breaks stay); where a marker
    is found it is taken out with the blank space around it, and the other line breaks stay."""
    out = str(text or "")
    found = False
    for marker in _MARKERS:
        spaced = re.compile(r"[ \t]*(?:" + marker.pattern + r")[ \t]*(\r?\n)?", marker.flags)
        out, n = spaced.subn(lambda m: "" if m.group(1) else " ", out)
        found = found or n > 0
    return out.strip() if found else str(text or "")


def plain_words(text: str) -> str:
    """The owner's words without the voice's own marker lines, on one line (for the rules that read words)."""
    return " ".join(strip_markers(text).split())


def is_not_an_order(text: str) -> bool:
    """"No need to do anything." / "There is nothing to do." / "That's all.": said after something was asked for, it asks for nothing. Only a sentence
    that ENDS there counts: "There is nothing to do on the roof, so start with the basement." is a request."""
    return bool(re.match(r"^\W*(?:(?:ok|okay|and|so|well|oh)\b[\s,]*)*(?:no need(?: to (?:do )?(?:anything|that|it|more))?|don'?t do anything|do nothing|"
                         r"nothing (?:else |more )?to do|nothing (?:else|more)|there(?:'s| is| are) nothing (?:else |more )?to do|that'?s (?:all|it|enough)|that is (?:all|it|enough)|"
                         r"that will be all|that'?ll be all)\W*$", plain_words(text), re.I))


NOT_UNDERSTOOD = "Sorry, I didn't get that. Which one do you mean?"


def claims_work(spoken: str) -> bool:
    return bool(_CLAIMS_WORK.match(spoken or ""))


def is_plain_order(utterance: str) -> bool:
    return bool(_ORDER_START.match(utterance or ""))


def job_label(task: dict) -> str:
    """The name the chat gives the job's own agent, by which its end is recognised."""
    return f"Job {task['n']}: {task.get('title') or title_from(task.get('text')) or 'your request'}"


_JOB_LABEL = re.compile(r"\W*job\s*\d+\b", re.I)
# A worker's end as the dock says it, in the words a background agent's end has.
_WORKER_OUTCOME = {"failed": "failed", "unexpected": "failed", "stopped": "cancelled"}


def assistant_jobs(report: dict) -> dict:
    """The Assistant has no background agents: its jobs run as supervised workers, named as the job (job_note asks for it). Those
    workers take the agents' place in the report, marked "worker": a turn's interrupt or a background stop never reaches them."""
    if not report.get("assistant"):
        return report
    jobs, workers = [], []
    for row in report.get("workers") or []:
        label = next((str(row[k]) for k in ("title", "name") if _JOB_LABEL.match(str(row.get(k) or ""))), "") if isinstance(row, dict) else ""
        if not label:
            workers.append(row)
            continue
        ended = bool(row.get("ended"))
        outcome = _WORKER_OUTCOME.get(row.get("outcome"), "completed") if ended else ""
        jobs.append({"id": row.get("id"), "name": label, "activity": str(row.get("state") or ""), "ended": ended, "outcome": outcome,
                     "result": "Its worker finished." if outcome == "completed" else "", "worker": True})
    return {**report, "jobs": [*(report.get("jobs") or []), *jobs], "workers": workers}


def job_note(kind: str, task: dict, others: list[dict], assistant: bool = False) -> str:
    """What the chat's own Claude is told beside the owner's words, never shown and never spoken: which job they are about, and how
    to keep several going. Nothing here gives permission for anything."""
    label = job_label(task)
    going = "; ".join(f'"{job_label(t)}"' for t in others[-8:])
    rows = ["The owner said this in a live voice call and may say the next thing at any moment."]
    if task.get("flaw") and kind != "stop":
        rows.append(voice_history.flaw_rule())
    if assistant and kind == "stop":
        rows.append(f'It is about "{label}" only: stop its worker (assistant_undo for its item) and start nothing new for it.')
    elif assistant and kind == "change":
        rows.append(f'It changes "{label}" and is not a new job: pass the change to the worker or instance that has it. If the job is over, '
                    f'start a worker again with taskTitle exactly "{label}".')
    elif assistant:
        rows.append(f'It is a new job, "{label}". Unless you can answer it at once, hand it over now: make its item and start_worker with '
                    f'taskTitle exactly "{label}", or give it to the instance that has the subject. You have no background agents here.')
    elif kind == "stop":
        rows.append(f'It is about "{label}" only: stop its agent and start nothing new for it.')
    elif kind == "change":
        rows.append(f'It changes "{label}" and is not a new job. If the agent with that description is still running, give it the change now '
                    "with SendMessage, so that it keeps the work that still fits. If you are doing that job yourself, take the change in. If the job is over, "
                    "go on from its result, in a background agent with the same description.")
    else:
        rows.append(f'It is a new job, "{label}". Unless it is only a quick look or a small edit, start it now with the Agent tool as a '
                    f'background agent (run_in_background true) with exactly the description "{label}" and all it needs to know in its prompt, so '
                    "that you stay free for what the owner says next.")
        if task.get("question"):
            rows.append("It is a question of theirs that the call could not answer: find the answer, and write as the report the answer itself, "
                        "or plainly that you could not find it.")
    if going:
        rows.append(f"Still going on: {going}. Do not stop, repeat or wait for them, and carry on with any step of your own that this interrupted. "
                    "Only when two jobs would change the same files does the later one wait for the earlier.")
    rows.append("Say in one short line that you have it. When a job is over, write its report here at once, beginning with its name without the number.")
    return " ".join(rows)[:2000]
