"""The job board: the one name for the list of this call's jobs (item 357).

The instructions hold the name and what it means (ABOUT, fixed for the whole call). The rows come with the news the voice already gets
(brain.jobs_text, chat_memory.now_text). "What is on the job board?" and "What is job 3 doing?" are answered here from the rows, without the
model, so the answer is right and no job is ever made of the question.
python -B -m unittest test_job_board
"""

import re

import rules

NAME = "job board"

ABOUT = """The job board
The list of the work asked for here is called the job board: use that name and no other, also aloud. It holds each job of this call with its number, name, current step and state (waiting, running, done, stopped or failed), and two sections without numbers: the chat's workers and other running work, and what was asked and not started yet. Its rows are not in this text: they arrive as live news during the call, and the newest news counts. The chat's items come only when you look back.
- Asked what is on it or about a job by its number, answer in few words: number, name, step. Where no step is known, say so; never make one up.
- A question about it never starts a job."""

_NUMBERS = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
_N = r"(?:number )?(\d+|" + "|".join(_NUMBERS) + ")"
_LEAD = r"^(?:(?:and|so|okay|ok|now|please|can you|could you|hey) )*"
_TAIL = r"(?: please| now| right now| again| at the moment)*$"
_BOARD = r"(?:the |my )?job ?board"
_ALL = re.compile(_LEAD + r"(?:(?:read|tell|show|give)(?: me)?(?: out)?(?: what(?:'s| is) on)? " + _BOARD + r"(?: to me| out)?"
                  r"|what(?:'s| is| do you have| have you got)(?: there| now)? on " + _BOARD + r"|what does " + _BOARD + r" say"
                  r"|what jobs are (?:there )?on " + _BOARD + r"|" + _BOARD + r")" + _TAIL)
_ONE = re.compile(_LEAD + r"(?:what(?:'s| is) job " + _N + r" (?:doing|working on|up to|on|at)|how(?:'s| is) job " + _N + r"(?: going| doing| getting on)?"
                  r"|what step is job " + _N + r" (?:on|at)|what(?:'s| is) job " + _N + r")" + _TAIL)
_STATE = {"sending": "waiting", "queued": "waiting", "running": "running", "needs you": "waiting for your answer", "completed": "done",
          "failed": "failed", "cancelled": "stopped"}
_TOOLS = {"Read": "reading", "Edit": "editing", "Write": "writing", "Bash": "running a command", "PowerShell": "running a command",
          "Grep": "searching the files", "Glob": "searching the files", "WebSearch": "searching the web", "WebFetch": "reading a web page"}


def asks_only(utterance: str) -> bool:
    """A question about the job board, or a wish to hear it: never a new job or a change, whatever the model made of it."""
    said = rules.normal(utterance)
    return bool(re.search(r"\bjob ?board\b", said) and re.match(_LEAD + r"(?:what|which|read|tell|show|how|is|are|who)\b", said)
                and not re.search(r"\b(?:and|then) (?:make|write|add|fix|build|create|change|start|stop|send)\b", said))


def without_name(said: str) -> str:
    """A question that says "on the job board" asks the same as one that does not."""
    return re.sub(r" (?:on|from) " + _BOARD + r"(?![a-z])", "", said)


def step_words(step: str) -> str:
    """The current step as it may be said aloud: no paths, addresses, commands or secrets. "" when none is known."""
    step = " ".join(str(step or "").split())
    if not step:
        return ""
    if rules.holds_secret(step):
        return "a step I should not read out"
    step = re.sub(r"https?://\S+", "a web page", step)
    step = re.sub(r"[A-Za-z]:\\[^\"']*\\|(?<![\w])/?(?:[\w.\-]+[\\/])+", "", step)   # a path keeps its last name only
    tool, colon, rest = step.partition(": ")
    if tool in _TOOLS:
        verb = _TOOLS[tool]
        return f"{verb} {rest[:50]}".strip() if colon and tool in ("Read", "Edit", "Write") else verb
    return step[:70].rstrip(" .")


def row(brain, task: dict) -> str:
    state = _STATE.get(task["state"], "waiting")
    row = f"Job {task['n']}, {brain.name_of(task)}, {state}"
    if task["state"] not in ("sending", "queued", "running", "needs you"):
        return row
    return f"{row}, {step_words(brain.activity_of(task)) or 'no step known yet'}" if task["state"] == "running" else f"{row}, no step yet"


def _whole(brain) -> str | None:
    tasks = brain.tasks[-8:]
    open_ones = [t for t in tasks if t["state"] in ("sending", "queued", "running", "needs you")]
    over = [t for t in tasks if t not in open_ones]
    parts = [row(brain, t) for t in (over[-3:] + open_ones)]
    parts.sort(key=lambda line: int(line.split(",")[0].split()[1]))
    if len(over) > 3:
        parts.append(f"{len(over) - 3} more finished earlier")
    held = [p for h in ([brain.held] if brain.held else []) + brain.backlog for p in (h, *h["extra"]) if p["kind"] == "new"]
    parts += [f"About to start: {p.get('title') or 'one more job'}" for p in held]
    own = {t["id"] for t in brain.tasks}
    queued = [q for q in brain.snapshot.get("queued") or [] if q.get("id") not in own]
    if queued:
        parts.append(f"Asked and not started yet: {len(queued)} message{'s' if len(queued) > 1 else ''} waiting for a turn")
    if not brain.snapshot.get("workersKnown"):
        return None     # not read yet is not 'none': the model answers
    workers = [w for w in brain.workers() if not w.get("ended")]
    if workers:
        named = "; ".join(f"{brain._worker_name(w)}, {brain._worker_state(w)}" for w in workers[-4:])
        more = f", and {len(workers) - 4} more" if len(workers) > 4 else ""
        parts.append(f"Without a number, {len(workers)} worker{'s' if len(workers) > 1 else ''}: {named}{more}. I can't stop workers by voice")
    # Nothing to tell from the live rows: the chat may still hold items that were not started, so the model looks back.
    return f"On the job board: {'. '.join(parts)}." if parts else None


def answer(brain, text: str) -> str | None:
    """The spoken answer to a plain question about the job board or about one job by its number; None for anything else."""
    said = rules.normal(text)
    if _ALL.match(said):
        return _whole(brain)
    found = _ONE.match(said)
    if not found:
        return None
    word = next(g for g in found.groups() if g)
    number = int(word) if word.isdigit() else _NUMBERS.index(word) + 1
    task = brain.job(number)
    if task is None:
        return f"There is no job {number} on the job board."
    return row(brain, task) + "."
