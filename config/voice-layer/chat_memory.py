"""What the voice knows about its chat (item 357). No sound or network in here, except `recall`, which asks the chat bridge.

One Claude session stays open for the whole call (live.py). It is given the chat once, when it opens, and after that only what is new:

    full(brain)     the whole chat as text: the first message of the session. Everything in it counts as given.
    changes(brain)  what the chat has that the session was not given yet, and what is going on now. "" when nothing is new.
    recall(...)     older or longer parts, looked up when the model writes the look_back line ("Let me check.").

What was given is never changed afterwards, only added to, so the start of the session stays the same from reply to reply and is
read from the cache. Every fact comes from the chat's own record: the bridge's `record` (chat-voice-record.ts), or, for a talk whose
page reads the chat, the last messages of its report. Only the chat the talk is in is ever read: a brain belongs to one chat.
"""

import hashlib
import re
from datetime import datetime

import look_back
import plain_step
import prompts

MESSAGE_CHARS = 6000        # a new message is given whole up to this; of a longer one, the start and the end
MESSAGE_END_CHARS = 1500
LOOKED_UP_CHARS = 6000


def _digest(*parts) -> str:
    return hashlib.sha1("\0".join(str(p) for p in parts).encode("utf-8", "replace")).hexdigest()[:16]


def _one_line(text, limit: int = 160) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _fit(text: str) -> str:
    text = str(text or "").strip()
    if len(text) <= MESSAGE_CHARS:
        return text
    return (f"{text[:MESSAGE_CHARS - MESSAGE_END_CHARS].rstrip()}\n[... {len(text) - MESSAGE_CHARS} more characters here: look back for them ...]\n"
            f"{text[-MESSAGE_END_CHARS:].lstrip()}")


def entries(brain) -> list[dict]:
    """The chat's record, oldest first. Each has id, rev (changes with its text), who, text, at (ms) and maybe short or open."""
    snap = brain.snapshot
    record = snap.get("record")
    if isinstance(record, dict):
        return [e for e in record.get("entries", []) if isinstance(e, dict) and e.get("id")]
    # A talk whose page reads the chat: only its last messages are known, and they have no names of their own.
    rows = []
    recent = snap.get("recent") or []
    last = next((i for i in range(len(recent) - 1, -1, -1) if recent[i].get("role") == "assistant"), None)
    for i, m in enumerate(recent):
        text = (snap.get("fullReply") or snap.get("lastReply") or m["text"]) if i == last else m["text"]
        who = "you" if m["role"] == "assistant" else "owner"
        writing = i == len(recent) - 1 and who == "you" and brain.active_run() is not None
        rows.append({"id": "m-" + _digest(who, m["text"][:300]), "rev": _digest(text), "who": who, "text": text, "open": writing})
    return rows


def _when(at, last_day: str) -> tuple[str, str]:
    if not at:
        return "", last_day
    moment = datetime.fromtimestamp(at / 1000)
    day = moment.strftime("%A %d %B")
    return (moment.strftime("%H:%M") if day == last_day else f"{day}, {moment.strftime('%H:%M')}"), day


WROTE = {"owner": "The owner wrote", "you": "You wrote", "mail": "A message from another agent, not from the owner", "step": "You did",
         "steps": "Your work in between", "note": "Note"}


def _rows(items: list[dict]) -> list[str]:
    rows, day = [], ""
    for e in items:
        when, day = _when(e.get("at"), day)
        who = "The owner said in a call" if e["who"] == "owner" and e.get("spoken") else WROTE.get(e["who"], "Note")
        text = _one_line(e["text"], 200) if e["who"] in ("step", "steps", "note") else _fit(e["text"])
        rows.append(f"{f'[{when}] ' if when else ''}{who}{' (shortened)' if e.get('short') else ''}: {text}")
    return rows


def _given(brain) -> dict:
    return brain.__dict__.setdefault("given", {})


def _ready(brain) -> list[dict]:
    """Everything but an answer still being written: that one is given when it is whole."""
    return [e for e in entries(brain) if not e.get("open")]


# ---------------------------------------------------------------------- what is going on now
def now_text(brain) -> str:
    """The present moment, from the chat's own state: what runs, the owner's jobs, what waits for the owner, what is queued."""
    snap = brain.snapshot
    run = brain.active_run()
    step = _one_line((run or {}).get("activity"), 160)
    rows = [f"You are working now{': ' + step if step else ''}." if run else "You are not working on anything now."]
    setup = getattr(brain, "setup", "")
    if setup:
        rows.append(setup)
    writing = next((e for e in reversed(entries(brain)) if e.get("open")), None)
    if writing and writing["text"].strip():
        rows.append(f"You are writing an answer; so far it begins: {_one_line(writing['text'], 300)}")
    jobs = brain.jobs_text() if hasattr(brain, "jobs_text") else ""
    if jobs:
        rows.append("The job board:\n" + jobs)
    running = brain.running_text() if hasattr(brain, "running_text") else ""     # other agents, commands and supervised workers
    if running:
        rows.append(running)
    waiting = [a.get("detail") or a.get("kind") for a in snap.get("approvals") or []]
    if waiting:
        rows.append("You are waiting for the owner's permission: " + " | ".join(_one_line(w, 160) for w in waiting))
    asked = [q for x in snap.get("questions") or [] for q in x.get("questions", [])]
    if asked:
        rows.append("You asked the owner and wait for the answer: " + " | ".join(_one_line(q.get("question"), 200) for q in asked))
    queued = [q for q in snap.get("queued") or [] if q.get("id") not in _own(brain)]
    if queued:
        rows.append("Messages waiting for their turn: " + " | ".join(_one_line(q.get("text"), 120) for q in queued[:5]))
    return "\n".join(rows)


def _own(brain) -> set:
    """Messages this call sent itself: the session heard them said."""
    return {t["id"] for t in brain.tasks}


def _still(text: str) -> str:
    """The same state a minute later is the same state."""
    return re.sub(r"given (?:just now|\d+ minutes ago)|, (?:seen )?for (?:under a minute|\d+ (?:minutes?|hours))", "", text)


# ---------------------------------------------------------------------- the latest, one short line each, newest first
LINES_AT_ONCE = 8
LINE_CHARS = 140
NEWEST_CHARS = 500          # the newest answer may be this long: its start and its end
NEWS_CHARS = 1200           # the news of one turn, about 300 tokens; the rest is looked up
_OUTCOME = {"completed": "finished", "failed": "failed", "cancelled": "was stopped"}


def _said(e: dict, limit: int) -> str:
    who = "The owner said in a call" if e["who"] == "owner" and e.get("spoken") else WROTE.get(e["who"], "Note")
    text = " ".join(str(e["text"]).split())
    if e["who"] in ("step", "steps"):
        text = plain_step.clean(text)
    if len(text) > limit:
        end = limit // 3 if limit > LINE_CHARS else 0
        text = f"{text[:limit - end - 1].rstrip()}…{text[-end:] if end else ''}"
    return f"{who}: {text}"


def _events(brain, items: list[dict]) -> list[tuple]:
    """(waits, at in ms or 0, key, rev, words): what was written, what finished, and what waits for the owner."""
    snap = brain.snapshot
    newest = next((e["id"] for e in reversed(items) if e["who"] == "you"), None)
    out = [(False, e.get("at") or 0, e["id"], "", _said(e, NEWEST_CHARS if e["id"] == newest else LINE_CHARS)) for e in items]
    seen = brain.__dict__.get("ended_seen", {})
    tasks = getattr(brain, "tasks", [])
    for c in snap.get("jobs") or []:
        if not isinstance(c, dict) or not c.get("ended") or any(brain._does(c, t) for t in tasks):
            continue
        result = f": {_one_line(c['result'], LINE_CHARS)}" if c.get("result") else ""
        out.append((False, seen.get(c.get("id")) or 0, f"helper:{c.get('id')}", c.get("outcome") or "",
                    f"helper \"{_one_line(c.get('name'), 80)}\" {_OUTCOME.get(c.get('outcome'), 'ended')}{result}"))
    for w in brain.workers() if hasattr(brain, "workers") else []:
        if w.get("ended"):
            out.append((False, w.get("since") or 0, f"worker:{w.get('id')}", w.get("outcome") or "",
                        f"worker \"{brain._worker_name(w)}\": {brain._worker_state(w)}"))
    for t in tasks[-8:]:
        if t["state"] in ("completed", "failed") and t.get("ended"):
            out.append((False, t["ended"] * 1000, f"job:{t['n']}", t["state"],
                        f"job {t['n']}, {_one_line(t.get('title') or t['text'], 80)}: {_OUTCOME[t['state']]}"))
    out += [(True, 0, f"allow:{a.get('id') or a.get('detail')}", "", f"waits for the owner's permission: {_one_line(a.get('detail') or a.get('kind'), LINE_CHARS)}")
            for a in snap.get("approvals") or []]
    out += [(True, 0, f"asked:{x.get('id')}:{q.get('id') or q.get('question')}", "", f"waits for the owner's answer: {_one_line(q.get('question'), LINE_CHARS)}")
            for x in snap.get("questions") or [] for q in x.get("questions", [])]
    return out


def latest_lines(brain, items: list[dict], start: bool = False) -> str:
    """The lines not yet given (all of them at the start of a conversation): what waits first, then newest first. What does not fit
    is always the oldest."""
    lined = brain.__dict__.setdefault("lined", {})
    if start:
        lined.clear()
    events = _events(brain, items)
    # An entry of the chat is in `items` only when it is new; what finished or waits is given once.
    fresh = [e for e in events if e[2] in {i["id"] for i in items} or lined.get(e[2]) != e[3]]
    offered = list(fresh)
    over = [e for e in fresh if e[2].startswith(("helper:", "worker:"))]
    if len(over) > 3:     # many at once are one line: they never push the answers out
        names = ", ".join(e[4].split('"')[1] for e in over)
        fresh = [e for e in fresh if e not in over] + [(False, max(e[1] for e in over), "over", "", _one_line(f"{len(over)} helpers and workers ended: {names}", 300))]
    newest = next((i["id"] for i in reversed(items) if i["who"] == "you"), None)
    # What waits first, then the chat's newest answer, then by time.
    fresh.sort(key=lambda e: (e[0], e[2] == newest, e[1]), reverse=True)
    rows, used = [], 0
    for _, at, _, _, words in fresh[:LINES_AT_ONCE]:
        row = f"- {datetime.fromtimestamp(at / 1000).strftime('%H:%M') + ' ' if at else ''}{words}"
        if rows and used + len(row) > NEWS_CHARS:
            break
        rows.append(row)
        used += len(row)
    # Only what is in the text counts as told: what the limits cut off is offered again with the next message.
    shown = {e[2] for e in fresh[:len(rows)]}
    cut = {e[2] for e in offered if e[2] not in shown and not ("over" in shown and e in over)}
    lined.update({e[2]: e[3] for e in events if e[2] not in cut})
    brain.__dict__["cut_news"] = cut
    if len(fresh) > len(rows) and not start:
        rows.append(f"- and {len(fresh) - len(rows)} older: look back for them")
    return "\n".join(rows)


def mark(brain) -> tuple:
    """What the conversation has been given, taken before a message is made: see `rewind`."""
    return (dict(_given(brain)), brain.__dict__.get("given_now"), dict(brain.__dict__.get("lined", {})))


def rewind(brain, marked: tuple) -> None:
    """The message got no word of an answer, so it may never have reached the model: its news is new again."""
    given, now, lined = marked
    _given(brain).clear()
    _given(brain).update(given)
    brain.given_now = now
    brain.__dict__["lined"] = dict(lined)


# ---------------------------------------------------------------------- the two texts
def full(brain) -> str:
    items = _ready(brain)
    given = _given(brain)
    given.clear()
    given.update({e["id"]: e["rev"] for e in items})
    snap = brain.snapshot
    record = snap.get("record") or {}
    older = int(record.get("older") or 0)
    more = bool(record.get("more"))
    head = [f"This is the chat you are in, called {_one_line(snap.get('title'), 120) or 'this chat'}, up to the moment the owner started to talk. It is your own memory."]
    if older or more or any(e.get("short") for e in items):
        head.append((f"{older} older messages are left out, and the" if older else "Older messages may be left out, and the" if more else "The") +
                    " ones marked (shortened) are only their beginnings. Look back for the rest; never guess what was in them.")
    elif "record" not in snap:
        head.append("Only the last messages are here.")
    now = now_text(brain)
    brain.given_now = _still(now)
    body = "\n".join(_rows(items)) or "Nothing has been written in this chat yet."
    top = latest_lines(brain, [e for e in items if e["who"] == "you"][-5:], start=True)
    top = f"\n\nState of now, what waits first, then the newest first:\n{top}" if top else ""
    return "\n".join(head) + "\n" + prompts.framed(f"{body}{top}\n\nRight now:\n{now}")


def changes(brain) -> str:
    given = _given(brain)
    own = _own(brain)
    fresh, before = [], dict(given)
    for e in _ready(brain):
        if given.get(e["id"]) == e["rev"]:
            continue
        known = e["id"] in given
        given[e["id"]] = e["rev"]
        if e["id"] in own or (known and (e.get("short") or e["who"] in ("steps", "owner"))):
            continue
        fresh.append(e)
    top = latest_lines(brain, fresh)
    for key in brain.__dict__.get("cut_news", ()):
        if key in before:
            given[key] = before[key]
        else:
            given.pop(key, None)
    now = now_text(brain)
    moved = _still(now) != getattr(brain, "given_now", None)
    brain.given_now = _still(now)
    if not top and not moved:
        return ""
    parts = ([f"New in this chat since you last spoke, what waits first, then the newest first:\n{top}"] if top else []) \
        + ([f"Right now:\n{now}"] if moved else [])
    return prompts.framed("\n\n".join(parts))


# ---------------------------------------------------------------------- the old way (a new Claude program for every reply)
OLD_WAY_CHARS = 14000       # what the old way's state text may hold of the chat
OLD_WAY_WHOLE = 0.8         # the share of it that the newest messages may take whole
ROW = 50                    # what the time and the name before a line add
OLD_WAY_SHORT = 160         # an older message is only its beginning, this long


def chat_so_far(brain, limit: int = OLD_WAY_CHARS) -> str:
    """The chat for a reply that has no open session behind it: the newest messages whole, older ones as short lines, at most `limit`
    characters. Made once and kept: the same record gives the same text; a new record (the chat changed) makes it again. Cut here, on our
    side: nothing longer is ever handed to the server."""
    record = brain.snapshot.get("record")
    kept = brain.__dict__.get("old_way")
    if kept and kept[0] is not None and kept[0] is record and kept[1] == limit:
        return kept[2]
    text = _chat_so_far(brain, limit)
    brain.__dict__["old_way"] = (record if isinstance(record, dict) else None, limit, text)
    return text


def _chat_so_far(brain, limit: int) -> str:
    items = entries(brain)
    snap = brain.snapshot
    record = snap.get("record") or {}
    older = int(record.get("older") or 0)
    head_room = 600                      # the heading
    room = max(0, limit - head_room)
    whole_room = int(room * OLD_WAY_WHOLE)
    choice: dict[int, bool] = {}         # index -> whole
    used = 0
    # messages first, newest first: whole while the share lasts, then as short lines
    for i in range(len(items) - 1, -1, -1):
        e = items[i]
        if e["who"] not in ("owner", "you", "mail"):
            continue
        whole = len(_fit(e["text"])) + ROW
        short = min(len(str(e["text"])), OLD_WAY_SHORT) + ROW
        if used + whole <= whole_room:
            choice[i], used = True, used + whole
        elif used + short <= room:
            choice[i], used = False, used + short
    # then the steps and notes, newest first, one line each, with what room is left
    for i in range(len(items) - 1, -1, -1):
        e = items[i]
        if e["who"] in ("owner", "you", "mail"):
            continue
        row = min(len(str(e["text"])), OLD_WAY_SHORT) + ROW
        if used + row <= room:
            choice[i], used = False, used + row
    rows_in = [({**e, "text": _one_line(e["text"], OLD_WAY_SHORT), "short": True} if not choice[i] and e["who"] in ("owner", "you", "mail") else e)
               for i, e in enumerate(items) if i in choice]
    left = len(items) - len(choice) + older
    head = [f"This is the chat you are in, called {_one_line(snap.get('title'), 120) or 'this chat'}. It is your own memory of it."]
    if left or any(e.get("short") for e in rows_in):
        head.append((f"{left} older entries are left out, and the" if left else "The") + " ones marked (shortened) are only their beginnings. "
                    "If the owner asks for a detail that is not here, say \"Let me check.\" and look back for it; never guess.")
    body = "\n".join(_rows(rows_in)) or "Nothing has been written in this chat yet."
    return "\n".join(head) + "\n" + body


# ---------------------------------------------------------------------- looking back
NOTHING = ("Nothing in this chat's record matches. Say so in a few words and never offer or ask to look into it: start work to look for it only if "
           "they need it found, not when they only asked what was said.")


async def recall(bridge, brain, words: str, what: str = "", since: str = "", asking: str = "") -> str:
    """Looks up `words` in everything this chat holds, long answers and results of steps included, and in what the owner said in its
    calls. `what`: "asked" = their own requests (`since` "today" or ""), "open" = what they asked for and where it stands.
    `asking` is the question being answered now, which is not an earlier one. Always returns something to say."""
    what = what if what in ("asked", "open") else ""
    held = {}
    if bridge is None:
        if what != "open":
            return "This call cannot look back in the chat. Say that you cannot check it from here, in a few words. Do not guess."
    else:
        try:
            start = look_back.day_start() if since == "today" else 0
            held = await bridge.recall(brain.key, _one_line(words, 300), **({"what": what, "since": start} if what else {}))
        except Exception:
            if what != "open":
                return "The look-up did not work just now. Say that you could not check it, in a few words. Do not guess."
    if isinstance(held, list):
        held = {"found": held}
    if what == "open":
        return look_back.answer(look_back.open_rows(brain, held.get("items")), look_back.OPEN_HOW)
    said = look_back.said_rows(held, words, asking)
    if what == "asked":
        return look_back.answer(look_back.asked_rows(held, words, said, since, asking), look_back.ASKED_HOW)
    rows, used = [], 0
    for e in held.get("found") or []:
        when, _ = _when(e.get("at"), "")
        who = "Result of a step" if e["who"] == "step" else WROTE.get(e["who"], "Note")
        row = f"{f'[{when}] ' if when else ''}{who}: {str(e.get('text') or '').strip()}"
        if used + len(row) > LOOKED_UP_CHARS:
            break
        rows.append(row)
        used += len(row)
    rows += said[-5:]
    if not rows:
        return NOTHING
    return look_back.answer(rows, look_back.FOUND_HOW)
