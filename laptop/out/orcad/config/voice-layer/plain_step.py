"""A step of running work as it may be said aloud (item 357). Cleaned where the news comes in (brain.on_state), so that a tool's name,
a command, a path, a branch, a commit or an id never reaches the voice. A description written for people is kept; a bare tool name
becomes a general phrase of its kind; anything else is nothing."""

import re

_TOOL_FORM = re.compile(r"^(?:using\s+(?P<a>[\w.-]+)$|editing\s+(?P<file>\S+)$|(?P<b>Bash|PowerShell|Shell|Read|Edit|MultiEdit|Write|NotebookEdit|Grep|Glob|"
                        r"WebSearch|WebFetch|Agent|Task|TodoWrite|Skill|mcp__[\w-]+)\s*(?::.*)?$)", re.I | re.S)
_GENERAL = (("bash|powershell|shell", "running a check"), ("read", "reading"), ("edit|multiedit|write|notebookedit", "changing a file"),
            ("grep|glob", "searching the files"), ("websearch|webfetch", "looking something up on the web"), ("agent|task", "waiting for a helper"))
_HIDE = (
    (re.compile(r"\b[a-z]+://\S+|\bwww\.\S+", re.I), "a web page"),
    (re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I), "an id"),
    (re.compile(r"(?:\b[A-Za-z]:|(?<![\w.])[~.]{1,2})?(?:[\\/][\w.@~ -]*?[\w@~-](?=[\\/]|\b))+[\\/]?|\b[\w.-]+(?:[\\/][\w.-]+){2,}|\b[\w-]+[\\/][\w-]+\.\w{1,5}\b"), "a file"),
    (re.compile(r"\b[\w-]+\.(?:py|pyc|ts|tsx|js|mjs|cjs|json|md|txt|html|css|ps1|cmd|bat|sh|exe|yml|yaml|toml|log|xlsx?|docx?|pdf|csv|png|jpe?g|dwg|skp)\b", re.I), "a file"),
    (re.compile(r"\b(?:feature|fix|origin|release|hotfix|bugfix)/[\w./-]+|\bi\d{2,4}(?:-[\w.]+)+|\b[a-z]+\d*(?:-[a-z0-9]+){1,}-r\d+\w*\b", re.I), "a branch"),
    (re.compile(r"\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b", re.I), "a commit"),
    (re.compile(r"\b(?:mcp__[\w-]+|PowerShell|Bash|Grep|Glob|WebFetch|WebSearch|NotebookEdit|MultiEdit|TodoWrite)\b"), "a tool"),
)
_COMMAND = re.compile(r"&&|\|\||[|<>`$]|(?:^|\s)--?[a-zA-Z][\w-]*(?=\s|=|$)|^(?:git|npm|pnpm|node|python|py|cd|ls|cat|rg|grep|curl|pwsh|cmd|bun|npx)\s+\S")


_PATH = re.compile(r"(?:\b[A-Za-z]:[\\/]|(?<![\w.])[~.]{0,2}/(?=[\w.-]+/))[^\s\"']*[\w/\\]|\b[\w.-]+(?:[\\/][\w.-]+){2,}")


def aloud(text) -> str:
    """The last step before words become sound, for everything spoken (the model's own words, titles, notices): no tool's name, path, link,
    branch or id. Numbers, fractions, dates and "and/or" stay; what a job was told is not touched."""
    said = str(text or "")
    for pattern, words in (_HIDE[0], _HIDE[1], _HIDE[4], _HIDE[5], _HIDE[6]):
        said = pattern.sub(words, said)
    return _PATH.sub(lambda m: "a file" if re.search(r"[A-Za-z]", m[0]) else m[0], said)


def clean(text) -> str:
    """A title or a description with everything that is not for the ear put in plain words."""
    said = " ".join(str(text or "").split())
    for pattern, words in _HIDE:
        said = pattern.sub(words, said)
    return said


def step(activity) -> str:
    """What is being done, in words: "" when nothing is known."""
    said = " ".join(str(activity or "").split()).rstrip(". ")
    if not said:
        return ""
    tool = _TOOL_FORM.match(said)
    if tool:
        name = "edit" if tool.group("file") else (tool.group("a") or tool.group("b")).lower()
        return next((words for kinds, words in _GENERAL if re.fullmatch(kinds, name)), "working on it")
    if _COMMAND.search(said):
        return "running a check"
    said = clean(said)
    return said


def snapshot(report: dict) -> dict:
    """The chat's report with the steps and titles of its running work made fit to say."""
    def each(rows, fields):
        return [{**row, **{key: change(row[key]) for key, change in fields if row.get(key)}} if isinstance(row, dict) else row for row in rows]

    out = dict(report)
    for part, fields in (("runs", (("activity", step),)), ("jobs", (("activity", step), ("name", clean))), ("workers", (("title", clean), ("name", clean)))):
        if isinstance(out.get(part), list):
            out[part] = each(out[part], fields)
    return out
