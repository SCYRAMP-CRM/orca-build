"""The voice is the chat (item 357): one layer. What it says by itself when a request starts, and which requests it checks first.

The voice speaks as the chat, in the first person, and never names a second one. It never asks whether to send. It asks "Did you say ...?"
only before the few things that are hard to undo or reach other people, because a misheard word there has nothing else to stop it in a
chat with full access."""

import re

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


def needs_check(*texts: str) -> bool:
    """Deleting, publishing or releasing, pushing, paying, and writing to a person. Nothing else is asked about."""
    return any(_checks(s) for text in texts for s in re.split(r"(?<=[.?!;])\s+", text or "") if s.strip())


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
    said = " ".join(text.split()).rstrip(".!? ")
    if len(said) > 1 and said[0].isupper() and said[1].islower() and not said.startswith("I "):
        said = said[0].lower() + said[1:]
    return f"{lead}Did you say {said}?"


def starting(text: str, busy: bool, steer: bool) -> str:
    """Said once, at the moment the work starts or takes its place: never before, so it is always true."""
    if steer:
        return "Got it, I'll take that in."
    asks = bool(_ASKING.match(text or "")) or (text or "").strip().endswith("?")
    if busy:
        return "I'll look at that next." if asks else "I'll do that next."
    return "Let me check." if asks else "I'm on it."

