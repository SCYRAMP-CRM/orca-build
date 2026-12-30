"""Moving the talk to another chat, and answering "what is happening", by fixed rules (no model decides these).

Everything here works on the live chat list the chat bridge keeps: a list of dicts

    {"key": "<host>:<session>", "label": "Home 2 (Voice)", "title": "...", "kind": "home|lead|floor|chat|assistant",
     "number": 2, "name": "Voice", "main": False, "state": "working|needs you|idle"}

and on the spoken words. Nothing in this file reads the text of any chat: titles and states only.
"""

import difflib
import re

import rules

ONE, MANY, NONE = "one", "many", "none"

_NUMBERS = {"zero": 0, "one": 1, "won": 1, "two": 2, "too": 2, "to": 2, "three": 3, "four": 4, "five": 5, "six": 6,
            "seven": 7, "eight": 8, "nine": 9, "ten": 10,
            "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7, "eighth": 8,
            "pehla": 1, "pehle": 1, "dusra": 2, "doosra": 2, "teesra": 3, "chautha": 4,
            "ek": 1, "do": 2, "teen": 3, "char": 4, "paanch": 5}
_UNAMBIGUOUS = {w: n for w, n in _NUMBERS.items() if w not in ("to", "too", "do", "won")}

# Words that carry no name: they never decide which chat is meant.
_FILLER = {"the", "a", "an", "my", "our", "that", "this", "me", "us", "chat", "chats", "conversation", "window", "tab",
           "screen", "page", "session", "please", "pls", "now", "once", "ok", "okay", "thanks", "thank", "you", "kindly",
           "only", "just", "again", "back", "over", "up", "one", "number", "no", "num", "nos", "ji", "yaar", "bhai", "for"}
_CHATWORDS = {"chat", "chats", "home", "lead", "floor", "assistant", "bot", "conversation", "thread"}

_LEAD_IN = (r"(?:(?:ok|okay|hey|so|now|then|well|please|pls|kindly|actually|just|also|and|can you|could you|would you|will you|"
            r"can you please|could you please|do one thing|one thing|let'?s|lets|i want to|i wanna|i would like to|i'd like to|"
            r"i need to|i want you to|you can|you should|you may|shall we|let me|i have to|we can|we should)\s+)*")
_VERB = (r"(?:move|moving|go|going|switch|switching|shift|shifting|jump|change|navigate|take|bring|get|carry on|carry|continue|"
         r"connect|put|come|talk|talking|speak|speaking|chat|open|show|visit|return|back|focus)")
_MOVE = re.compile(
    r"^" + _LEAD_IN + _VERB + r"(?:\s+(?:me|us|myself))?(?:\s+(?:back|over|across|up|out|on|off))?"
    r"(?:\s+(?:to|into|in|with|on|at|onto|for|toward|towards))?\s+(?P<target>.+)$")
# "Home 2 kholo" / "home chat par chalo"
_TRAILING = re.compile(r"^(?P<target>.+?)\s+(?:kholo|khol do|kholiye|dikhao|par chalo|pe chalo|me chalo|mein chalo|par jao|pe jao|"
                       r"par le chalo|pe le chalo|par jaiye|per chalo)$")
_ALREADY = re.compile(r"^(?:ok(?:ay)? )?(?:so )?")

_READ_ALL = re.compile(
    r"^(?:ok(?:ay)? |please |can you |could you |now )*(?:read|say|tell) (?:it|that|this|the (?:whole|full|entire|complete) "
    r"(?:thing|reply|answer|message|text|response)|(?:the )?(?:whole|full|entire|complete) (?:thing|reply|answer|message|text|response)|"
    r"(?:it|that|this|everything|all)(?: of it)?)(?: all| in full| out| out loud| fully| completely| in detail)*(?: please)?$"
    r"|^(?:read|say) (?:it|that|everything|all of it|the lot)(?: out)?(?: please)?$"
    r"|^(?:read|say) (?:all|everything)(?: of it)?$|^(?:read|say) (?:the )?(?:full|whole|entire) (?:reply|answer|text|thing|message)(?: please)?$"
    r"|^(?:sab|poora|pura) (?:padho|sunao|bolo)$")
_OVERVIEW = re.compile(
    r"^(?:ok(?:ay)? |hey |so |please |now |and |tell me |give me |can you tell me |could you tell me |can i get |let me know )*"
    r"(?:what(?:'?s| is| are)(?: (?:all|everything))?(?: (?:happening|going on|new|the (?:status|news|update|updates)|up|the situation|the position)"
    r"(?: (?:now|right now|today|at the moment|currently|here|there|with everything|with the chats|in the chats))?)"
    r"|what(?:'?s| is) (?:the )?(?:update|updates|news)"
    r"|(?:any|some|the|an?|all)(?: (?:new|latest|more))? (?:update|updates|news)(?: for me| please| now| here)?"
    r"|(?:an?|the) (?:update|status)(?: please| on everything| now)?"
    r"|update me|updates please|status(?: report| update)?(?: please)?|status of (?:everything|the chats)|any news|anything new"
    r"|anything (?:needs|needing) me|anything waiting for me|what(?:'?s| is) waiting for me|what needs me|what needs my attention"
    r"|how(?:'?s| is) (?:everything|it going|work going|the work)|how are things(?: going)?|where are we(?: now)?"
    r"|kya (?:chal raha|ho raha|hua|haal)(?: hai)?|kya update hai|koi update(?: hai)?)(?: please| now| ji)?$")
_CANCEL_ASK = re.compile(r"^(?:no|nope|nah|none|neither|nothing|cancel|never ?mind|forget it|stay|stay here|stay there|stop|leave it|"
                         r"no thanks|no thank you|don't|dont|rehne do|mat jao)(?: please| thanks| here)?$")

SPOKEN_LIMIT = 12000


# ---------------------------------------------------------------------------------------------- small helpers
def _words(text: str) -> list[str]:
    return rules.words(text)


def _strip_filler(tokens: list[str]) -> list[str]:
    return [t for t in tokens if t not in _FILLER]


def _num(token: str) -> int | None:
    if token.isdigit() and len(token) <= 3:
        return int(token)
    return _UNAMBIGUOUS.get(token)


def spoken_label(chat: dict, with_agent: bool = False) -> str:
    """How the chat is said: "Lead Bot, Home 2, Voice". Brackets and marks are not read out. `with_agent` puts the agent's name first
    when the label does not already carry it (a Floor of the same name in two agents)."""
    label = chat.get("label") or chat.get("title") or "that chat"
    agent = chat.get("agent")
    if with_agent and agent and not label.lower().startswith(str(agent).lower()):
        label = f"{agent}, {label}"
    label = re.sub(r"[()\[\]{}<>·|_*#]+", ", ", label)
    label = re.sub(r"\s+,", ",", label)
    label = re.sub(r"(?:,\s*){2,}", ", ", label)
    return " ".join(label.split()).strip(", ")


def _tokens_of(chat: dict) -> set[str]:
    out: set[str] = set()
    for field in ("label", "title", "name", "floor", "agent"):
        out.update(_words(str(chat.get(field) or "")))
    if chat.get("kind") in ("home", "lead") and chat.get("number"):
        out.update((chat["kind"], str(chat["number"])))
    if chat.get("kind"):
        out.add(chat["kind"])
    return out


def _names_of(chat: dict) -> list[str]:
    names = []
    for field in ("name", "title", "label"):
        value = " ".join(_strip_filler(_words(str(chat.get(field) or ""))))
        if value:
            names.append(value)
    if chat.get("kind") in ("home", "lead") and chat.get("number"):
        names.append(f"{chat['kind']} {chat['number']}")
    return names


def _similar(a: str, b: str) -> bool:
    return len(a) >= 4 and len(b) >= 4 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.82


# ---------------------------------------------------------------------------------------------- matching
def clean_target(target: str) -> list[str]:
    """The spoken name without lead-in and filler words, with "home number two" and "home to" turned into "home 2"."""
    # "Lead Bot's home chat": the possessive is not part of the name
    tokens = [t[:-2] if t.endswith("'s") and len(t) > 3 else t for t in _words(target)]
    # drop trailing politeness, then leading filler
    while tokens and tokens[-1] in ("please", "pls", "now", "once", "ok", "okay", "thanks", "ji", "yaar", "na", "bhai"):
        tokens.pop()
    out: list[str] = []
    for i, token in enumerate(tokens):
        out.append(token)
    # "home number two" / "home no 2" / "home chat two" / "home to" (heard for "home two")
    joined: list[str] = []
    i = 0
    while i < len(out):
        token = out[i]
        if token in ("home", "lead") and i + 1 < len(out):
            j = i + 1
            while j < len(out) and out[j] in ("number", "no", "num", "nos", "chat", "chats", "#", "the"):
                j += 1
            if j < len(out):
                n = _num(out[j])
                if n is None and out[j] in ("to", "too") and j == len(out) - 1:
                    n = 2
                if n is not None:
                    joined += [token, str(n)]
                    i = j + 1
                    continue
        joined.append(token)
        i += 1
    return joined


def _ordinal_home(tokens: list[str]) -> list[str]:
    """"first home chat" / "second home" -> "home 1" / "home 2"."""
    for i, token in enumerate(tokens):
        if token in ("first", "second", "third", "fourth", "fifth", "pehla", "pehle", "dusra", "doosra", "teesra"):
            rest = tokens[:i] + tokens[i + 1:]
            if "home" in rest or "lead" in rest:
                kind = "home" if "home" in rest else "lead"
                return [t for t in rest if t not in ("home", "lead", "chat", "chats")] + [kind, str(_NUMBERS[token])]
    return tokens


def _agent_in(tokens: list[str], chats: list[dict]) -> tuple[str, ...] | None:
    """The agent a request names ("lead bot home chat"): the longest agent name whose words are all spoken."""
    names = {tuple(_words(str(c["agent"]))) for c in chats if c.get("agent")}
    for name in sorted((n for n in names if n), key=len, reverse=True):
        if all(t in tokens for t in name):
            return name
    return None


def match(target: str, chats: list[dict], here: dict | None = None) -> tuple[str, list[dict]]:
    """(ONE|MANY|NONE, the chats that fit). An agent named in the request narrows everything to its chats. Without one, "home 2"
    and "home chat" mean the agent of the present talk (`here`) when it has such a chat, else any agent's. Then exact names first, then
    every spoken word being part of one chat's name; a close spelling (a speech recognition slip) counts last. Never guesses."""
    tokens = _ordinal_home(clean_target(target))
    chats = [c for c in chats if c.get("key")]
    agent = _agent_in(tokens, chats)
    if agent:
        tokens = [t for t in tokens if t not in agent]
        chats = [c for c in chats if tuple(_words(str(c.get("agent") or ""))) == agent]
        # only the agent's name (or with "home"/"chat"): its main Home chat
        if not _strip_filler(tokens) or _strip_filler(tokens) == ["home"]:
            if len(chats) == 1:
                return ONE, chats  # only one of the agent's chats was in question (an answer to "which one?")
            tokens = ["home"]
    core = _strip_filler(tokens)
    present = here.get("agent") if here and not agent else None

    def mine(items: list[dict]) -> list[dict]:
        """The present agent's own, when it has any: "home 2" alone is that agent's."""
        own = [c for c in items if present and c.get("agent") == present]
        return own or items

    if not core and "home" not in tokens:
        return NONE, []

    # "home 2", "lead 1"
    for kind in ("home", "lead"):
        if kind in core:
            rest = [t for t in core if t != kind]
            numbers = [n for n in (_num(t) for t in rest) if n is not None]
            if len(numbers) == 1 and len(rest) == 1:
                hits = mine([c for c in chats if c.get("kind") == kind and c.get("number") == numbers[0]])
                if hits:
                    return (ONE if len(hits) == 1 else MANY), hits
                return NONE, []
            if not rest:
                # plain "home chat": the owner's main Home chat
                homes = mine([c for c in chats if c.get("kind") == kind])
                main = [c for c in homes if c.get("main")] or [c for c in homes if c.get("number") == 1]
                if len(main) == 1:
                    return ONE, main
                if len(homes) == 1:
                    return ONE, homes
                if homes:
                    return MANY, homes if not main else main
                return NONE, []

    if "assistant" in core and len(core) == 1:
        found = [c for c in chats if c.get("kind") == "assistant"]
        if found:
            return (ONE if len(found) == 1 else MANY), found

    spoken = " ".join(core)
    # the "home" word narrows a name to Home chats ("voice home chat" = the Home chat called Voice)
    narrow = "home" in tokens
    pool = [c for c in chats if c.get("kind") == "home"] if narrow else chats
    if narrow:
        core = [t for t in core if t != "home"]
        spoken = " ".join(core)
        if not core:
            return NONE, []

    def tier(chat: dict) -> int:
        names = _names_of(chat)
        if spoken in names:
            return 4
        have = _tokens_of(chat)
        if core and all(t in have for t in core):
            return 3
        # every spoken word is, or is spelt like, a word of the name
        if core and all(t in have or any(_similar(t, h) for h in have) for t in core):
            return 2
        return 0

    scored = [(tier(c), c) for c in pool]
    best = max((s for s, _ in scored), default=0)
    if best == 0:
        return NONE, []
    hits = [c for s, c in scored if s == best]
    return (ONE if len(hits) == 1 else MANY), hits


# ---------------------------------------------------------------------------------------------- what was said
def move_target(text: str) -> str | None:
    """The part of a request to move that names the chat, or None when it is not a request to move."""
    said = rules.normal(text)
    if not said or len(said.split()) > 14:
        return None
    m = _MOVE.match(said)
    if m:
        verb = said[: m.start("target")]
        target = m.group("target")
        # "talk to me about the build" is a task, not a move; "go ahead", "go on" are not moves.
        if re.match(r"^(?:ahead|on|away|home soon)\b", target) or re.search(r"\b(?:chat|chats)\b.*\b(?:about|regarding)\b", target):
            return None
        if re.search(r"\b(?:get|take|put|bring|show)\b", verb) and not re.search(r"\b(?:me|us)\b", verb) and "open" not in verb:
            return None
        return target
    m = _TRAILING.match(said)
    return m.group("target") if m else None


def looks_like_a_chat(target: str) -> bool:
    return any(t in _CHATWORDS for t in _words(target))


def is_read_all(text: str) -> bool:
    return bool(_READ_ALL.match(rules.normal(text)))


def is_overview(text: str) -> bool:
    return bool(_OVERVIEW.match(rules.normal(text)))


def is_cancel(text: str) -> bool:
    return bool(_CANCEL_ASK.match(rules.normal(text)))


def pick_from(text: str, options: list[dict]) -> tuple[str, list[dict]]:
    """The answer to "Which one: A or B?": a place in the list, or part of a name."""
    said = rules.normal(text)
    tokens = _strip_filler(_words(said))
    if len(tokens) == 1:
        n = _num(tokens[0])
        if n is not None and 1 <= n <= len(options):
            return ONE, [options[n - 1]]
        if tokens[0] in ("last", "latter"):
            return ONE, [options[-1]]
    if tokens and tokens[0] in ("first", "former", "pehla"):
        return ONE, [options[0]]
    if re.match(r"^(?:the )?(?:first|second|third|fourth|last)(?: one)?$", said):
        order = {"first": 0, "second": 1, "third": 2, "fourth": 3, "last": -1}
        word = said.replace("the ", "").split()[0]
        index = order[word]
        if -len(options) <= index < len(options):
            return ONE, [options[index]]
    found, hits = match(said, options)
    return found, hits


# ---------------------------------------------------------------------------------------------- spoken answers
def _names(items: list[dict], limit: int = 3) -> str:
    names = [spoken_label(c) for c in items[:limit]]
    extra = len(items) - limit
    if extra > 0:
        names.append(f"{extra} more")
    if len(names) <= 1:
        return "".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]


def overview(here: dict | None, activity: str, waiting: int, chats: list[dict]) -> str:
    """One or two short sentences from what the page/bridge already has. Titles and states only for other chats."""
    first = ""
    if here:
        name = spoken_label(here)
        if here.get("state") == "needs you" or waiting:
            first = f"{name} is waiting for you" + (f", {waiting} thing{'s' if waiting != 1 else ''}" if waiting else "") + "."
        elif here.get("state") == "working":
            first = f"{name} is working" + (f": {activity.rstrip('.')}." if activity else ".")
        else:
            first = f"{name} is quiet."
    others = [c for c in chats if not (here and c.get("key") == here.get("key"))]
    needs = [c for c in others if c.get("state") == "needs you"]
    working = [c for c in others if c.get("state") == "working"]
    parts = []
    if needs:
        parts.append(f"{_names(needs)} {'needs' if len(needs) == 1 else 'need'} you")
    if working:
        parts.append(f"{_names(working)} {'is' if len(working) == 1 else 'are'} working")
    second = ""
    if parts:
        second = "Elsewhere, " + ", and ".join(parts) + "."
    elif others:
        second = "Nothing else is happening."
    return " ".join(x for x in (first, second) if x) or "I have no chats to report on yet."


def speech_text(reply: str) -> str:
    """A reply as speakable words, whole: code blocks and links are said as what they are, marks are dropped."""
    text = reply or ""
    text = re.sub(r"```.*?```", " (a code block is on screen) ", text, flags=re.S)
    text = re.sub(r"`([^`]*)`", r"\1", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://\S+", " a link ", text)
    text = re.sub(r"^\s{0,3}#{1,6}\s*", "", text, flags=re.M)
    text = re.sub(r"^\s*[-*+]\s+", "", text, flags=re.M)
    text = re.sub(r"^\s*\d+[.)]\s+", "", text, flags=re.M)
    text = re.sub(r"[*_~>|]+", " ", text)
    text = " ".join(text.split())
    if len(text) > SPOKEN_LIMIT:
        cut = text[:SPOKEN_LIMIT].rsplit(". ", 1)[0]
        text = cut + ". The rest is on screen."
    return text


# ---------------------------------------------------------------------------------------------- chats left behind
class Away:
    """Notices when a chat the owner has left finishes or needs them. One short sentence with the chat's name."""

    def __init__(self):
        self.states: dict[str, str] = {}
        self.watch: dict[str, str] = {}   # key -> label, chats left while busy or with work handed down

    def left(self, key: str, label: str, busy: bool):
        if key and busy:
            self.watch[key] = label

    def returned(self, key: str):
        self.watch.pop(key, None)

    def update(self, chats: list[dict], current: str) -> list[str]:
        said: list[str] = []
        for chat in chats:
            key, state = chat.get("key"), chat.get("state", "idle")
            before = self.states.get(key)
            self.states[key] = state
            if key == current or key not in self.watch or before is None or before == state:
                continue
            name = spoken_label(chat)
            if state == "needs you":
                said.append(f"{name} needs you.")
            elif state == "idle" and before == "working":
                self.watch.pop(key, None)
                said.append(f"{name} has finished.")
        return said
