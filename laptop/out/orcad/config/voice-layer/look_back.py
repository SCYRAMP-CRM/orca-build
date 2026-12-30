"""The rows of a look back (item 357): what the owner asked or said earlier, and what of it is still open. No network in here.

Built only from what the chat already keeps: its record, the lines of its calls, its items, and the call's own job list."""

import re
from datetime import datetime

import job_board
import prompts

CHARS = 6000            # what one look back hands the conversation
FIRST_KEPT = 3          # of a long list of requests the first ones stay, then the newest

FOUND_HOW = ("This is what you found when you looked back. Answer the owner's last question from it now, in one or two short sentences, without saying again "
             "that you are checking. If the answer is not in it, say you could not find it. Do not guess.")
ASKED_HOW = ("These are their own earlier words in this chat. Answer the last question from them now, without saying that you are checking: when, and their "
             "words in short; at most three of them aloud, and say that the rest are on screen. Never add a request that is not here. If what they "
             "mean is not here, say you did not find it.")
OPEN_HOW = ("This is the job board of this chat: what they asked for and where it stands. Answer now, without "
            "saying that you are checking: what waits for them first, then what is running, then what has not started, in one to three short sentences.")

NOT_STARTED = ("sending", "queued")
ITEM_STATES = {"planned": "asked, not started", "working": "running", "waiting": "waiting on something else", "needs_you": "waiting for them",
               "done": "done", "canceled": "stopped"}


def day_start() -> int:
    return int(datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)


def _line(text, limit: int = 200) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _plain(text) -> str:
    return " ".join(re.findall(r"[^\W_]+", str(text or "").lower()))


def _words(text) -> set:
    filler = {"the", "and", "did", "say", "said", "about", "what", "ask", "asked", "you", "for", "that", "earlier", "today"}
    return {w[:-1] if len(w) > 3 and w.endswith("s") else w for w in _plain(text).split() if len(w) > 2 and w not in filler}


def _when(at) -> str:
    return datetime.fromtimestamp(at / 1000).strftime("%A %d %B, %H:%M") if at else "no time"


def _about(rows: list, words: str) -> list:
    """The rows (at, how, text) that share a word with `words`; all of them when no word is asked for."""
    wanted = _words(words)
    return [r for r in rows if wanted & _words(r[2])] if wanted else rows


def _row(at, how: str, text: str) -> str:
    return f"[{_when(at)}] {how}: {text}"


def _said(held: dict, asking: str) -> list:
    """(at, how, text) of the owner's words in calls that are not also a message of the chat, the present question left out."""
    lines = [s for s in held.get("said") or [] if _plain(s.get("text"))]
    if lines and asking and _plain(lines[-1]["text"]) in _plain(asking):
        lines = lines[:-1]
    typed = " | ".join(_plain(m.get("text")) for m in (held.get("asked") or {}).get("messages", []))
    return [(s.get("at") or 0, "They said in a call", _line(s["text"])) for s in lines if _plain(s["text"]) not in typed]


def said_rows(held: dict, words: str, asking: str) -> list[str]:
    found = " | ".join(_plain(e.get("text")) for e in held.get("found") or [])   # a line that is also a message is shown once
    return [_row(*r) for r in _about(_said(held, asking), words) if _plain(r[2]) not in found]


def _fit(rows: list[str]) -> list[str]:
    """At most CHARS: the first few and then the newest, with how many are left out between."""
    if sum(len(r) + 1 for r in rows) <= CHARS:
        return rows
    head = rows[:FIRST_KEPT]
    room, tail = CHARS - sum(len(r) + 1 for r in head), []
    for r in reversed(rows[FIRST_KEPT:]):
        if len(r) + 1 > room:
            break
        room -= len(r) + 1
        tail.insert(0, r)
    return [*head, f"[{len(rows) - len(head) - len(tail)} more between these are not listed here; name a subject to find one]", *tail]


def asked_rows(held: dict, words: str, said: list[str], since: str, asking: str) -> list[str]:
    asked = held.get("asked") or {}
    typed = [(m.get("at") or 0, "They said in a call" if m.get("spoken") else "They wrote", _line(m.get("text"))) for m in asked.get("messages", [])]
    rows = [_row(*r) for r in sorted(_about(typed, words) + _about(_said(held, asking), words), key=lambda r: r[0])]
    notes = []
    if asked.get("left"):
        notes.append(f"{asked['left']} messages in the middle are not listed.")
    if held.get("partial"):
        notes.append("The older part of the chat is still being read, so earlier requests may be missing: say so.")
    if held.get("said") is None and "said" in held:
        notes.append("What they said in earlier calls could not be read: say so if it matters.")
    if not rows:
        about = f" about \"{_line(words, 80)}\"" if words.strip() else ""
        rows = [f"Nothing they wrote or said{about}{' today' if since == 'today' else ''} was found in this chat. Say plainly that you did not find it."]
    return _fit(rows) + notes


def open_rows(brain, items) -> list[str]:
    """The job board as a look back gives it: this call's jobs, the other work running for the chat, what waits for them and the
    chat's items; what was asked and has not started is its own section, never a second list."""
    snap = brain.snapshot
    run = brain.active_run()
    rows = [f"Running now in this chat: {_line(run.get('activity') or 'an answer is being worked on', 120)}"] if run else []
    later = []
    for t in brain.tasks[-12:]:
        row = f"{job_board.row(brain, t)} (asked by voice at {_when(t['at'] * 1000)})"
        (later if t["state"] in NOT_STARTED else rows).append(row)
    agents = {(brain.child_of(t) or {}).get("id") for t in brain.tasks} - {None}     # a job's own agent is the job, not a second entry
    others = []
    for j in [j for j in snap.get("jobs") or [] if j.get("id") not in agents][-12:]:
        state = {"completed": "done", "failed": "failed", "cancelled": "stopped"}.get(j.get("outcome"), "ended") if j.get("ended") else "running"
        others.append(f"Background work: {_line(j.get('name'), 120)}: {state}")
    others += [f"Supervised worker: {brain._worker_name(w)}: {brain._worker_state(w)}" for w in brain.workers()[-12:]]
    if others:
        rows += ["Workers and other work, without a number:", *others]
    rows += [f"Waiting for them, a permission: {_line(a.get('detail') or a.get('kind'), 160)}" for a in snap.get("approvals") or []]
    rows += [f"Waiting for them, a question: {_line(q.get('question'))}" for x in snap.get("questions") or [] for q in x.get("questions", [])]
    own = {t["id"] for t in brain.tasks}
    later += [f"Waiting for its turn: {_line(q.get('text'), 120)}" for q in (snap.get("queued") or [])[:5] if q.get("id") not in own]
    for i in items or []:
        row = f"Item: {_line(i.get('title'), 120)}: {ITEM_STATES.get(i.get('status'), i.get('status'))}"
        (later if i.get("status") == "planned" else rows).append(row)
    if later:
        rows += ["Asked, not started yet:", *later]
    if not rows:
        rows = ["Nothing is on the job board: nothing they asked for is listed as running, waiting or open in this chat."]
    if items is None:
        rows.append("The chat's items could not be read.")
    return _fit(rows)


def answer(rows: list[str], how: str) -> str:
    return how + "\n" + prompts.framed("\n".join(rows))
