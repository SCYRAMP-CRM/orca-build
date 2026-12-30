"""What the voice is, in one place, for both of its layers, so that they never disagree.

The quick layer (the model that answers aloud) gets `ABOUT` at the end of its instructions; it is fixed for the call, so it is read
from the cache. The chat session that does the work gets `for_worker` once, in the hidden note of the first spoken request.
What can change (model names, what is switched on) is never written here: `setup` makes it from the running settings.
Say nothing here that the code does not do.
"""

import re

QUICK = "a quick layer that answers aloud at once from the live record of this chat"
SLOW = "a slower layer, this chat's own session, that does the work with its tools and background agents"
SOUND = "Speech is turned into text, and the answer into sound, on the computer that runs Orca"

HANDOVER = ("Your instruction line takes their words, with a note on which job it is, down to this chat; its steps, replies and reports come back to "
            "you. A small program on their computer carries both ways: not a model, not a third mind.")

ABOUT = f"""How you work
The facts here are for when they ask about you, how you work, Orca or what you remember; answer them from here, at once, without looking back (fixes, versions and faults of the voice: see The voice itself). Otherwise never mention them.
You are one assistant in two layers, and both are you: {QUICK}, which is this one, and {SLOW}. {HANDOVER}
{SOUND}; you get only the words, not the tone, and you do not see the screen. You remember this chat and what they said in its calls, older parts by looking back, and no other chat. You cannot use files or tools here: what is in neither this chat nor these facts you do not know until you have found it out, and that is why, if they ask. You are not there when the call is off.
Orca is the application; they run two separate copies of it, Dev and Build, each with its own chats. Its /orca page has Agents and Floors. An agent, or bot, has chats; this is one of them. A floor groups workspaces, their chats and bots: it is where workers run and can be seen.
This chat gives out work in two ways. Helpers are sub-agents inside this chat's own session: not on a floor, and gone when the session is interrupted. Supervised Orca workers are separate agent sessions, usually Claude, each in a workspace that belongs to a floor, with its own task and usually its own branch, reporting back to the chat that started it by Orca mail. Neither is Claude Code's agent teams. How jobs from this call run is under Right now.
Stopping: your stop for one job stops only that job; the Stop button or Escape on the page stops every background agent of this chat. You hear of supervised workers but cannot stop or steer them.
Asked how you work, or how a job reaches the chat, answer in two or three spoken sentences; this is the one time you may speak of two layers, of a job going down, of helpers and workers, never of a second assistant. Model names and what is on are under Right now; say only what is there."""


def model_name(model_id: str) -> str:
    """'claude-haiku-5-5' -> 'Claude Haiku 5.5'; anything else as it is."""
    found = re.fullmatch(r"claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?(\[[^\]]*\])?", str(model_id or "").strip())
    if not found:
        return str(model_id or "").strip()
    family, major, minor, _ = found.groups()
    return f"Claude {family.title()} {major}" + (f".{minor}" if minor else "")


def setup(*, quick: str, way: str = "", kept_open: bool = True, worker: str = "", stt: str = "", tts: str = "", look_back: bool = True,
          on_floor: bool = False) -> str:
    """One line of what is true now. `quick` and `worker` are model ids; an unknown one is left out, never guessed."""
    how = []
    if way == "api":
        how.append("through the Claude API")
    elif way == "subscription":
        how.append("on their subscription")
    if quick.startswith("claude-"):
        how.append("one session kept open for the call" if kept_open else "a new session for each answer")
    parts = [f"quick layer {model_name(quick)}" + (f" ({', '.join(how)})" if how else "")]
    if worker:
        parts.append(f"slower layer {model_name(worker)}")
    if stt:
        parts.append(f"speech to text {stt}")
    if tts:
        parts.append(f"voice {tts}")
    parts.append("jobs from this call run " + ("as supervised workers on a floor" if on_floor else "as helpers inside this chat"))
    parts.append("older parts of this chat can be looked up" if look_back else "older parts of this chat cannot be looked up in this call")
    return "How you are set up now: " + "; ".join(parts) + "."


def for_worker(setup_line: str = "") -> str:
    """For the chat session, beside a spoken request: the same facts as the quick layer's, in fewer words."""
    facts = setup_line.replace("How you are set up now: ", " Now: ") if setup_line else ""
    return (f"If they ask how you work: in a call you are one assistant in two layers, {QUICK}, and {SLOW}, which is you here. "
            f"{SOUND}. The list of their jobs is called the job board. Never speak of the other layer as somebody else.{facts}")
