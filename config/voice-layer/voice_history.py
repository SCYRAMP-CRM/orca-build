"""The voice's own version history: what was fixed, what is still wrong, and a flaw told in a call (item 357).

The history is a file on this computer, in a bot's folder (memory/voice-versions.md). None of its text is in the source. Which version runs
is told by the running release itself (RELEASE.json), never by the file. Only a call of the owner's own sign-in is told anything.
python -B -m unittest test_voice_history
"""

import glob
import json
import os
import re
from datetime import datetime
from pathlib import Path

owner_call = False          # set for each call by bot.run_call: True only for the owner's own sign-in (x-voice-owner from the route)
LIMIT = 6000                # what one look-up may hand to the model
FILE = "voice-versions.md"
RELEASE = Path(__file__).resolve().parents[2] / "RELEASE.json"

ABOUT = """The voice itself
- Asked what was fixed in this voice, which version is live or what is still wrong with it: "Let me check." and look_back with "what":"voice"; answer only from what it returns.
- A fault of this voice or call that they tell you (not a question) is work even if they ask for nothing: start_work with "about":"voice_flaw" and their words in "text". "You talked over me" or "that was slow" is one: never only apologise or promise to do better, write the line."""

NOT_YOURS = "You may not tell anything about the voice's history in this call. Say only that you cannot tell that here."
NO_RECORD = "There is no history file. For the history say: \"I have no record of that.\" Do not guess."


def path() -> Path | None:
    """The history file: VOICE_HISTORY_FILE, else the newest memory/voice-versions.md of the bots in VOICE_HISTORY_DIR (runner.mjs)."""
    named = os.environ.get("VOICE_HISTORY_FILE")
    if named:
        return Path(named) if os.path.isfile(named) else None
    folder = os.environ.get("VOICE_HISTORY_DIR")
    found = glob.glob(os.path.join(glob.escape(folder), "*", "memory", FILE)) if folder else []
    return Path(max(found, key=os.path.getmtime)) if found else None


def build() -> tuple[str, str]:
    """(short commit, when it was built) of the running release; two empty strings when this is not a release."""
    try:
        info = json.loads(RELEASE.read_text(encoding="utf-8-sig"))
        commit = str(info["commit"])[:8]
    except (OSError, ValueError, KeyError, TypeError):
        return "", ""
    try:
        at = datetime.fromisoformat(str(info.get("builtAtUtc")).replace("Z", "+00:00")).astimezone()
        return commit, f"{at.day} {at.strftime('%B at %H:%M')}"
    except ValueError:
        return commit, ""


def sections(text: str, mark: str) -> list[tuple[str, str]]:
    """(heading, body) of every part that begins with `mark` ("##" or "###"), up to the next heading of that depth or higher."""
    found = re.split(rf"^(#{{1,{len(mark)}}} .*)$", text, flags=re.M)
    return [(head[len(mark) + 1:].strip(), body.strip()) for head, body in zip(found[1::2], found[2::2]) if head.startswith(mark + " ")]


def look() -> str:
    """What the model is handed for a question about the voice's history, versions or faults."""
    import prompts   # here, not at the top: prompts takes ABOUT from this file

    if not owner_call:
        return NOT_YOURS
    commit, built = build()
    running = (f"The voice that runs now is build {commit[:8]}" + (f", built on {built}." if built else ".") if commit
               else "Which build runs now cannot be read here: say so if asked for the live version.")
    file = path()
    try:
        text = file.read_text(encoding="utf-8-sig") if file else ""
    except (OSError, UnicodeError):
        text = ""
    if not text.strip():
        return f"{running}\n{NO_RECORD}"
    versions = sections(text, "###")
    live = next(((head, body) for head, body in versions if commit and commit in body), None)
    named = (f"The history calls this build: {live[0]}." if live else "The history has no entry for this build." if commit else "")
    top = dict(sections(text, "##"))
    newest = [f"{head}\n" + "\n".join(row for row in body.splitlines() if row.startswith(("- Date", "- Was wrong", "- Changed", "- Measured")))
              for head, body in versions[:5]]
    rows = "\n\n".join(p for p in (
        f"Open flaws:\n{top.get('Open flaws', 'not recorded')[:1800]}",
        f"In short:\n{top.get('In short', '')[:1200]}" if top.get("In short") else "",
        "Newest versions:\n" + "\n\n".join(newest) if newest else "") if p)
    return (f"{running} {named}\nAnswer the owner's last question from this, in two or three short spoken sentences. The live version is the build that "
            "runs now, whatever the file marks as live. Do not read out codes. What is not here you have no record of; do not guess.\n"
            + prompts.framed(rows[:LIMIT]))


def flaw_rule() -> str:
    """For the chat session, in the hidden note of a job the voice marked as a flaw of the voice."""
    file = path()
    where = str(file) if file else f"memory/{FILE} in your bot folder"
    return ("VOICE FLAW: the owner told a fault of the live voice itself. First add it, in their words with today's date, at the top of "
            f"\"Open flaws\" in {where}. Then start a fix on a private copy, and when it is fixed add its entry as that file says. A fix may start at "
            "once; putting it live always needs the owner's yes. The voice's source is public: none of this history or their words goes into it.")
