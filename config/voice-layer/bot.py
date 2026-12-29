"""The voice call on top of one Orca chat (started by runner.mjs, reached through the Dev connector).

Pipecat does the live sound (WebRTC), voice detection, Smart Turn v3, interruption, RNNoise and Kokoro. Ours:
the speech-to-text connector, the reply connector, and brain.py (tasks, speaking up, approvals). The page is the
bridge to the chat: it sends the chat's state over the data channel and carries out the commands.

    python bot.py --port <port> --data <folder> --stop-file <file> [--mock-speech]
"""

import argparse
import asyncio
import gc
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

from loguru import logger

import card
import chat_memory

card.prepare()  # before anything brings in onnxruntime

import quick_voice_in

quick_voice_in.install()  # the owner's voice leaves aiortc's jitter buffer 0.06 s sooner (falls back to aiortc's own if it looks different)

import haiku
import hold
import one_voice
import plain_step
import live
import loop_guard
import own_voice
import own_words
import prompts
import reply_parser
import rules
import self_view
import services
import understand
import speaking
import voice_history
from brain import Brain
from talk import Talk
import bridge_client
from call_lines import LineKeeper
from stages import Clock, Tap, watch
from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    CancelFrame,
    EndFrame,
    InterruptionFrame,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    TTSSpeakFrame,
    TTSTextFrame,
    UserStartedSpeakingFrame,
    UserStoppedSpeakingFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
    TranscriptionFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair, LLMUserAggregatorParams
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame
from pipecat.transports.base_transport import TransportParams
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.request_handler import (
    SmallWebRTCPatchRequest,
    SmallWebRTCRequest,
    SmallWebRTCRequestHandler,
)
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from pipecat.workers.runner import WorkerRunner

def _tailnet_addresses_only():
    """The call's sound sockets listen on this computer's private-network (Tailscale) addresses and nowhere else, so
    nothing from the local network or the internet can reach them. Set VOICE_ICE_ANY=1 only for a test."""
    import ipaddress
    import aioice.ice as ice

    if os.environ.get("VOICE_ICE_ANY") == "1":
        return
    nets = (ipaddress.ip_network("100.64.0.0/10"), ipaddress.ip_network("fd7a:115c:a1e0::/48"))
    every = ice.get_host_addresses

    def private_only(use_ipv4: bool, use_ipv6: bool) -> list[str]:
        out = []
        for address in every(use_ipv4, use_ipv6):
            try:
                if any(ipaddress.ip_address(address.split("%")[0]) in net for net in nets):
                    out.append(address)
            except ValueError:
                pass
        return out

    ice.get_host_addresses = private_only


_tailnet_addresses_only()

FAST_COMMAND_SECS = 0.5  # a transcript that is a whole command acts this long after it came, if the turn has not ended by then
ACK_LOOK_CHARS = 16  # how much of a reply is read before it is known whether it begins like an acknowledgement
SLOW_MOMENT_SECS = 2.5   # no word of the answer yet this long after the sentence was accepted: "One moment." is said, once
SLOW_FIRST_WORD_SECS = 12.0  # no word at all by now: the conversation is opened again and the question asked once more
SLOW_MOMENT = "One moment."
SLOW_QUESTION = "Let me think."   # the same for a question: the model is still thinking
NOTE_WORDS_SECS = 6.0    # how long the model may take to word a progress note
CANNOT_THINK = "I can't think right now."
THINK_AGAIN = "I can think again now."
STILL_CANNOT = "I still can't think, for the same reason."
RETRY_FIRST_SECS = 5.0   # a conversation that did not open is tried again after this long, then after twice as long each time
RETRY_MAX_SECS = 60.0
# The server's cause (voiceClaude.start) in the voice's own words. A cause not named here is said in the server's words.
CAUSE_WORDS = {
    "subscriptionUnreachable": "The subscription service can't be reached from this network.",
    "subscriptionBlocked": "This network's firewall is blocking the subscription service.",
    "subscriptionSignedOut": "You are signed out. Sign in to Orca, then I can go on.",
    "subscriptionLimit": "The subscription limit is used up, until it resets.",
}
GREET_WAIT_SECS = 6.0    # the greeting waits this long to know that there is a model to listen with
EMPTY_SAID = f"{CANNOT_THINK} Claude gave an empty answer twice."
CARRY_SECS = 8.0         # words of a reply that was cut before it was acted on are carried into the next reply for this long
RETRY_CUT_SECS = 3.0     # and, when nothing more is said, asked again after this long
RETRY_CUT_MAX_SECS = 20.0  # waiting for speech that goes on (it may turn out to be a cough): at most this long in all
WORD_GAP_SECS = 20.0      # an answer that has begun may pause this long between words; then it has stopped
LOOKUP_SECS = 20.0        # looking back in the chat takes at most this long
ERROR_STOPPED = "That failed again, so I've stopped trying. Tap Try again, or ask me once more."
STALLED_SAID = "The answer stopped part way. I'm still listening."
NO_LOOKUP_SAID = "I couldn't look that up just now. I'm still listening."
CUT_SAID = "I got cut off before I could answer. Please ask me again."
SAME_ANSWER = "That's what I just told you. Say repeat to hear it again."
LOOP_SAID = "I keep coming to the same answer, so I'll stop there. Please ask it another way."
CUT_OFF_SAID = "I keep getting cut off before I can answer. If it's noisy, switch on noisy place, or use Listen and Done."
DEAF_SAID = "I can't hear you: speech recognition failed. Pick another one in the voice settings, or end the call and start again."
CHAT_LOST_SAID = "I've lost touch with the chat, so what I know may be old. If this stays, restart Orca."
UNHEARD_TURNS = 4         # this many things said in a row with no sound of an answer: something is going round
CHAT_LOST_AFTER = 8       # failed reads of the chat in a row
DEAF_TURNS = 3            # turns with speech and not one word recognised
OPENER_SECS = 1.2        # an order has been heard and no word of the model has come this long after the end of speech: the made-ready "Okay." is played
OPENER_MOMENT_SECS = 4.0  # "One moment." after "Okay." only when this long has passed with no word
LOST_CONNECTION = f"{CANNOT_THINK} No answer came from Claude, twice. Please say that again in a moment."
SYSTEM_LIMIT = 24000       # what voiceClaude.ask takes for the system text; the old way's text is cut before it, never refused
OLD_WAY_MARGIN = 800       # what the framing of the state adds
LET_ME_CHECK = re.compile(r"^\s*let me check\b[^.!?]*[.!?]?\s*", re.IGNORECASE)  # "Let me check." is said once for a question
LET_ME_THINK = re.compile(r"^\s*let me think\b[^.!?]*[.!?]?\s*", re.IGNORECASE)    # not said again after the app has said it
TWO_THINGS = ("They said these two things one after the other, before you could answer the first. Take each as its own thing, "
              "unless the second plainly goes on from the first:")
HANGUP_GRACE_SECS = 1.0  # how long the page has to hang up by itself after "cut the call"; then this side ends the call, page or no page

def warm_key(state: str) -> str:
    """The chat's state without the seconds that tick by (they must not make a prepared reply useless)."""
    return re.sub(r"sent \d+ seconds ago", "sent N seconds ago", state)


ARGS = argparse.Namespace(mock_speech=False, keep_calls=False, data="data", port=0, host="127.0.0.1")
ACTIVE: dict = {}  # at most one call: {"worker", "connection", "layer"}
# What was waiting to leave when a call ended without it: chat key -> [{"text", "delivery", "at"}]. In memory only, said on return.
ORPHANS: dict[str, list] = {}
# The answer that was being spoken when a call was taken up again, for the call that comes next: chat key -> (words, when).
CUT: dict[str, tuple] = {}
CUT_KEPT_SECS = 600.0
MOVED_SAID = "You started a call somewhere else, so I carry on there."
HANDOVER_SENTENCE_SECS = 8.0  # the running sentence is given this long to end
HANDOVER_SAY_SECS = 6.0
LEAVING: set = set()  # calls still saying where they went


def takeover_kind(old_device: str, new_device: str) -> str:
    if not old_device or not new_device:
        return "unknown-device"
    return "same-device" if old_device == new_device else "other-device"


def route_allows(headers) -> bool:
    """Whether a request that would end a running call came through the server's own route (it alone has this run's key)."""
    key = os.environ.get("VOICE_ROUTE_KEY") or ""
    return not key or headers.get("x-voice-route") == key
END_WAIT_SECS = 20.0  # the owner ended the call right after speaking: the reply may still be written this long
PAGE_END_WAIT_SECS = 2.5  # the page's End button: the page closes the call when the service answers, or after 3 s at the latest
HANGUP_FLUSH_SECS = 6.0  # "cut the call" is quick: a reply still being written is waited for this long, then what waits is kept


def times(event: str, **numbers):
    """Times and numbers only, never words."""
    path = Path(ARGS.data) / "logs" / f"voice-times-{time.strftime('%Y-%m-%d')}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        stamp = round(time.time(), 3)   # both names are read: "t" by the speed bench, "ts" by the Button mode checks
        f.write(json.dumps({"at": time.strftime("%H:%M:%S"), "t": stamp, "ts": stamp, "event": event, **numbers}) + "\n")


def call_file(thread: str) -> Path:
    return Path(ARGS.data) / "calls" / (hashlib.sha256(thread.encode()).hexdigest()[:24] + ".json")


def load(thread: str) -> dict:
    if not ARGS.keep_calls:
        return {}  # nothing of a call is kept after it, unless this computer was set to keep calls
    try:
        return json.loads(call_file(thread).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


PAGE_KEYS = ("playing", "blocked", "packets", "energy", "playedMs", "hidden", "micOn", "micLevel",
             "micPackets", "micEnded", "micSilenced", "rttMs")


class Slow(Exception):
    """No word of an answer came in time."""


class Empty(Exception):
    """The answer ended without a single word, twice."""


def why_refused(error) -> str:
    return CAUSE_WORDS.get(getattr(error, "cause", ""), str(error))


def carried_floor(carried) -> float:
    return carried[1] if carried else 0.0


class Stalled(Exception):
    """The answer began and then no more of it came."""


class NoLookUp(Exception):
    """The look-up, or the answer made from it, gave nothing."""


class VoiceLayer(FrameProcessor):
    """Sits where the language model would be. Turns what was said into replies and instructions."""

    def __init__(self, thread: str, model: str = "haiku", bridge=None, paused: bool = False, flags=None, stt=None, **kwargs):
        super().__init__(**kwargs)
        self.model = model  # the reply model of the voice: "haiku" or "codex"
        # What can change during the call (the noisy place) and how the owner talks (hands-free or the button), item 350.
        self.flags = flags or services.Flags({"interrupt": "on", "vad": "silero-default"})
        self.stt = stt
        self.speech: tuple = ("", "")  # the names of the speech to text and voice in use (run_call), for self_view
        self.only_you = None  # "Only your words" (item 355): own_words.Switch, where the service can do it
        self.button_down = False
        self.button_turn = False  # the turn being taken was opened by the owner's press: its request leaves at Done (hold.py)
        self.mode_sent = False
        # One brain per chat the talk has been in; only the current chat's brain speaks (talk.py).
        self.talk = Talk(thread, self.make_brain)
        # The PC chat bridge (chat_bridge.mjs), when this talk uses it: it reads and writes the chats, the page only follows.
        # Exactly one side carries out a command: with a bridge, commands never go to the page and its reports are ignored.
        self.bridge = bridge
        self.keepers: dict[str, LineKeeper] = {}  # per chat: which call lines the Orca server already keeps (call_lines.py)
        self.keeping = None
        self.bridge_seq = 0
        self.turn_started: float | None = None
        self.turn_words = False  # the turn being heard has given words
        self.warm: tuple | None = None  # (the chat's state as it was, the system text made from it) for the reply being prepared
        self.warm_at = 0.0
        self.reply_first_at: float | None = None  # when the first word of the answer being written came; None until it has
        # The call's one open conversation with the model (live.py, item 357); None while the old way (haiku.stream) is used.
        self.live: live.Live | None = None
        self.live_key: str | None = None      # the chat it was opened for
        self.live_opening: asyncio.Task | None = None
        self.live_off = False                 # the connector or the server cannot keep it open: the old way for the rest of the call
        self.live_retry_at = 0.0
        self.live_pause = 0.0                 # the wait before the next try to open, growing while it fails
        self.greeting = False                 # the call's first words are waiting to know whether it can think
        self.cannot_think = ""                # why no answer can be had just now, in words that can be said; empty when it can
        self.said_cannot = False              # the owner was told so, and not yet that it works again
        self.last_reply_bare: str | None = None  # the owner's words of a last answer that had no instruction line
        self.live_told: dict = {}             # what the conversation was told of the chat: {"state": key, "line": last line}
        self.live_own: set[str] = set()       # the words the conversation itself wrote (the rest of the voice's lines came from the app)
        self.live_heard_due = False           # an answer of the conversation is being spoken: a cut says what was heard
        self.voice_family = os.environ.get("VOICE_MODEL", "haiku") if os.environ.get("VOICE_MODEL", "haiku") in self.voice_models() else "haiku"
        self.live_retry: list = []            # reports cut short by the owner's words, told again after their turn
        self.reply_since: float | None = None
        self.generation = 0
        self.pending: tuple | None = None  # (reply still being written, the words it answers)
        self.unanswered: tuple | None = None  # (words, when, generation): asked of the model and not yet acted on; a reply that was cut loses nothing
        self.interrupted = False
        self.tasks: set = set()
        self.panel_sent = ""
        self.saved: dict[str, str] = {}
        self.saved_at = 0.0
        self.speak_asked_at: float | None = None
        self.greeted = paused  # a call that comes back paused (item 352) is not greeted
        self.marker = reply_parser.new_marker()
        # No loops: how often each failure happened since something worked, what "Try again" asks again, and the counts that show
        # the call going round without getting anywhere.
        self.faults = loop_guard.Faults()
        self.failed_words = ""
        self.cut_asked: int | None = None
        self.got_words = False
        self.deaf_turns = 0
        self.unheard_turns = 0
        self.clock = Clock(times)
        # Item 352: paused = silent and deaf except to "resume listening", "cut the call" and "end the call". hung_up = the call is
        # being ended by voice: nothing more is said. The state belongs to the call, so it stays through moves between chats.
        self.paused = paused
        self.hung_up = False
        self.stepped_down = False      # another call has taken over: this one only finishes its sentence
        self.ended_by_owner = False
        self.cut_before: dict[str, str] = {}
        self.talk.brain.paused = paused
        self.fast: asyncio.Task | None = None  # a command waiting out its short silence (see command_seen)
        self.fast_done: tuple | None = None    # (command, when) acted on before the turn ended: the turn's own end is then ignored
        self.speaking_now = False              # the owner is speaking (voice detection), so no transcript is the end of a sentence

    def make_brain(self, thread: str) -> Brain:
        saved = load(thread)
        saved["unsent"] = [*saved.get("unsent", []), *ORPHANS.pop(thread, [])][-hold.KEEP_UNSENT:]
        brain = Brain(saved)
        brain.key = thread
        return brain

    @property
    def brain(self) -> Brain:
        return self.talk.brain

    @property
    def thread(self) -> str:
        return self.talk.thread

    async def prewarm(self):
        """While the person is still speaking: tell the reply connector what the next reply will be told, so that the Claude process is
        already started when the words arrive. The same text is used for the reply if the chat's state has not changed meanwhile."""
        if self.model != "haiku" or self.paused or self.hung_up:
            return
        if await self.ensure_live():
            return  # the conversation is open: nothing is prepared, the words go straight into it
        now = time.monotonic()
        brain = self.brain
        state = self.old_state(brain)
        key = warm_key(state)
        if now - self.warm_at < 4 or (self.warm and self.warm[0] == key and now - self.warm_at < 12):
            return
        messages = prompts.turn_messages(self.marker, state, brain.lines)
        self.warm, self.warm_at = (key, messages[0]["content"]), now
        times("prewarm")
        await haiku.prepare(messages)

    # --- the call's open conversation (live.py): opened when the call has its chat, each turn adds only what is new -----------------

    def describe(self, brain: Brain) -> None:
        """Puts on the brain what is true of the voice now, from the running settings, for both layers (self_view.py)."""
        codex = self.model != "haiku"
        worker = str(brain.snapshot.get("model") or "")
        brain.setup = self_view.setup(
            quick="Codex" if codex else self.voice_models()[self.voice_family], way="" if codex else os.environ.get("VOICE_WAY", "subscription"),
            kept_open=self.live_wanted(), worker=worker if any(c.isdigit() for c in worker) else "",   # never a name that is only guessed
            stt=self.speech[0], tts=self.speech[1], look_back=self.bridge is not None,
            on_floor=os.environ.get("VOICE_JOBS") == "floor")

    def old_state(self, brain: Brain) -> str:
        """What a reply of the old way (a new Claude program for every reply) is told of the chat: the state as before, and the chat itself
        from part 2's record, at most 14,000 characters (the newest messages whole, older ones as short lines). Cut so that the system text
        stays under what the server takes (24,000 characters) and is never refused for its length; kept ready until the chat changes."""
        if hasattr(self, "speech"):
            self.describe(brain)
        base = brain.state_text()
        try:
            import chat_memory
        except ImportError:
            return base
        fixed = len(prompts.INSTRUCTIONS) + len(prompts.ACTIONS.format(marker=self.marker)) + len(base) + OLD_WAY_MARGIN
        room = min(chat_memory.OLD_WAY_CHARS, SYSTEM_LIMIT - fixed)
        if room < 1500:
            return base
        return base + "\n\n" + chat_memory.chat_so_far(brain, room)

    def old_messages(self, brain: Brain, state: str, warm, extra: list | None = None) -> list:
        """The messages of a reply of the old way; `extra` is what follows the owner's last words (the answer to a look-up)."""
        return [*prompts.turn_messages(self.marker, state, brain.lines, system=warm), *(extra or [])]

    def voice_models(self) -> dict:
        """The families the page may choose (name -> model id); never Fable. From voice.json through the runner."""
        try:
            found = json.loads(os.environ.get("VOICE_MODELS") or "{}")
        except ValueError:
            found = {}
        models = {k: v for k, v in found.items() if isinstance(v, str) and re.fullmatch(r"claude-(haiku|sonnet|opus)-[0-9-]+", v)}
        return models or {"haiku": "claude-haiku-5-5", "sonnet": "claude-sonnet-5-6", "opus": "claude-opus-5-6"}

    async def tell_voice_model(self):
        """What answers now, and from when a change applies: the page shows this, so it must be the truth."""
        await self.message({"type": "voice_model", "model": self.voice_family, "way": os.environ.get("VOICE_WAY", "subscription"),
                            "applies": "next reply"})

    async def set_voice_model(self, family: str):
        """The page chose Haiku, Sonnet or Opus: from the next reply on, with the conversation kept. A switch that fails keeps the old
        model, and the old name is what the page is told."""
        ids = self.voice_models()
        if family in ids and family != self.voice_family:
            conversation = self.live if self.live is not None and self.live.is_open else None
            if conversation is None:
                self.voice_family = family  # not open yet: it opens on this one
            else:
                try:
                    done = await asyncio.wait_for(conversation.set_model(ids[family]), 12)
                    if done.get("changed") or done.get("model") == ids[family]:
                        self.voice_family = family
                except Exception as error:
                    logger.warning("The voice model was not changed: {}", type(error).__name__)
            times("voice_model", changed=self.voice_family == family)
        await self.tell_voice_model()

    def live_wanted(self) -> bool:
        return (self.model == "haiku" and not self.live_off and not self.hung_up and not self.stepped_down and os.environ.get("VOICE_LIVE", "1") != "0"
                and "ADAPTER_URL" in os.environ and "ADAPTER_TOKEN" in os.environ)

    def chat_first(self, brain: Brain) -> str:
        """The chat as text, the first message of a conversation. Part 2's chat_memory.full(brain) replaces the plain fallback."""
        try:
            import chat_memory
        except ImportError:
            chat_memory = None
        self.live_own.clear()
        self.live_told = {"line": brain.lines[-1] if brain.lines else None}
        self.describe(brain)
        if chat_memory is not None:
            return chat_memory.full(brain) + self.cut_note(brain)
        state = brain.state_text()
        self.live_told["state"] = warm_key(state)
        return "This chat, right now:\n" + prompts.framed(state) + self.cut_note(brain)

    def cut_note(self, brain: Brain) -> str:
        words, at = CUT.pop(brain.key, ("", 0.0))
        if words and time.monotonic() - at < CUT_KEPT_SECS:
            self.cut_before[brain.key] = words
        words = self.cut_before.get(brain.key)
        if not words:
            return ""
        return ("\n\nYour last answer in the call before this one was cut off when the call was taken up again. "
                f'Do not repeat it unless they ask. It was: "{words}"')

    def keep_cut(self):
        """An answer still being written or spoken stays in the chat, and the next call of this chat is told it."""
        brain = self.brain
        writing = self.pending is not None and not self.pending[0].done()
        if self.ended_by_owner or not (writing or brain.bot_speaking):
            return
        if writing:
            words = brain.heard.strip()       # not yet a line of the chat: what was handed to the voice becomes one
            brain.line("voice", words)
        else:
            words = next((line["text"] for line in reversed(brain.lines) if line["who"] == "voice"), "")
        if words:
            CUT[brain.key] = (words, time.monotonic())

    def step_down(self):
        """Another call takes over. At once, before that call reads anything: what was cut off and what still waited are kept."""
        self.keep_cut()
        self.stepped_down = True
        self.stash()

    async def quiet_within(self, seconds: float, begins: float = 0.0):
        started = time.monotonic()
        while not self.brain.bot_speaking and time.monotonic() - started < begins:
            await asyncio.sleep(0.05)
        while self.brain.bot_speaking and time.monotonic() - started < seconds:
            await asyncio.sleep(0.05)

    async def hand_over(self, kind: str):
        """The older call's goodbye. Another device: its page stops listening, the running sentence ends, and it is told where the call
        went. The same device coming back hears nothing."""
        elsewhere = kind == "other-device"
        await self.message({"type": "taken_over", "elsewhere": elsewhere})
        if elsewhere and not self.hung_up:
            await self.quiet_within(HANDOVER_SENTENCE_SECS)
            self.brain.line("voice", MOVED_SAID)
            times("say", chars=len(MOVED_SAID))
            await self.push_frame(TTSSpeakFrame(MOVED_SAID, append_to_context=False))
            await self.quiet_within(HANDOVER_SAY_SECS, begins=2.0)
        if self.bridge:
            try:
                await self.keepers.setdefault(self.brain.key, LineKeeper()).flush(self.bridge, self.brain)
            except Exception:
                pass
        self.close()

    def chat_changes(self, brain: Brain) -> str:
        """Only what is new in the chat since the conversation last heard of it: part 2's chat_memory.changes(brain), or, until it is
        there, the whole state again when it differs."""
        try:
            import chat_memory
        except ImportError:
            chat_memory = None
        if chat_memory is not None:
            return chat_memory.changes(brain) or ""
        state = brain.state_text()
        key = warm_key(state)
        if key == self.live_told.get("state"):
            return ""
        self.live_told["state"] = key
        return "The chat has changed. It is now:\n" + prompts.framed(state)

    def app_said(self, brain: Brain) -> str:
        """What the app itself said aloud for the voice since the conversation's last turn (the conversation did not write it)."""
        lines = brain.lines
        told = self.live_told.get("line")
        at = next((i for i in range(len(lines) - 1, -1, -1) if lines[i] is told), -1) if told is not None else -1
        said = [l["text"] for l in lines[at + 1:] if l.get("who") == "voice" and l["text"] not in self.live_own][-4:]
        self.live_told["line"] = lines[-1] if lines else None
        return ("What was said aloud for you meanwhile, by the app: " + " / ".join(said)) if said else ""

    def live_message(self, brain: Brain, utterance: str, parts: list[str] | None = None) -> str:
        """One turn: what is new in the chat, then the owner's words (and what the library adds to them). `parts`: two or more sentences
        said one after the other before a word of the answer came: they go in as separate lines with a mark, not as one run of words."""
        try:
            import library
        except ImportError:
            library = None
        extra = library.note(utterance) if library is not None and hasattr(library, "note") else ""
        said = self.app_said(brain)
        record = self.record_note(brain)
        self.describe(brain)
        changes = self.chat_changes(brain)
        words = utterance
        if parts and len([p for p in parts if p.strip()]) > 1:
            words = TWO_THINGS + "\n" + "\n".join(f"- {p.strip()}" for p in parts if p.strip())
        return "\n\n".join(p for p in (prompts.framed(said) if said else "", changes, prompts.framed(record) if record else "", words, extra or "") if p)

    def record_note(self, brain: Brain) -> str:
        """What really left for the chat since the model last spoke. When nothing did after an answer without a line, and it could have been
        taken for one (there are jobs, or an order was given), that is said too."""
        bare, self.last_reply_bare = self.last_reply_bare, None
        done, unasked, brain.unasked = brain.take_done(), brain.unasked, False
        if done:
            return ("Record from the app, not the owner's words. Since you last spoke this really left: " + "; ".join(done)
                    + ". Sent, not finished.")
        if unasked:
            return "Record from the app, not the owner's words: they asked for no work, so your instruction line was not sent."
        if bare is not None and not brain.held and (brain.tasks or one_voice.is_order_like(bare)):
            return ("Record from the app, not the owner's words: your last answer had no instruction line, so nothing was sent, added or "
                    "changed by it.")
        return ""

    async def say_cannot(self, brain: Brain):
        words = f"{CANNOT_THINK} {self.cannot_think}"
        self.show_cannot(brain)
        brain.line("voice", words)
        self.said_cannot = True
        await self.say(words)

    def show_cannot(self, brain: Brain):
        brain.fail("refused", f"{CANNOT_THINK} {self.cannot_think}", "needs_you" if "signed out" in self.cannot_think else "carries_on")

    def wait_longer(self):
        self.live_pause = min(RETRY_MAX_SECS, self.live_pause * 2 or RETRY_FIRST_SECS)
        self.live_retry_at = time.monotonic() + self.live_pause

    async def probe(self):
        """Opens the conversation when nothing was said (the call's start, or the next try after a failure). That it cannot be had is
        said by itself once."""
        brain = self.brain
        await self.ensure_live()
        if self.cannot_think and not self.said_cannot and not self.greeting and brain is self.brain:
            self.said_cannot = True
            self.show_cannot(brain)
            brain.enqueue("notice")["text"] = f"{CANNOT_THINK} {self.cannot_think}"

    async def greet(self, brain: Brain, words: str):
        """The first words of a call. "I'm listening." is said only when there is something to listen with."""
        try:
            await asyncio.wait_for(self.ensure_live(), GREET_WAIT_SECS)
        except asyncio.TimeoutError:
            pass
        finally:
            self.greeting = False
        if brain is not self.brain or brain.user_turns or brain.user_speaking or self.paused:
            return  # the owner is already talking: their words get the answer, or the reason there is none
        if self.cannot_think:
            await self.say_cannot(brain)
            return
        brain.line("voice", words)
        await self.say(words)

    async def ensure_live(self) -> "live.Live | None":
        """The open conversation for the chat the call is in, opened now if it is not (and the chat has been read); None when this call
        uses the old way. Safe to call from anywhere: one opening at a time."""
        if not self.live_wanted():
            return None
        brain = self.brain
        if self.live is not None and self.live_key == brain.key and self.live.is_open:
            return self.live
        if not brain.snapshot or time.monotonic() < self.live_retry_at:
            return None
        task = self.live_opening
        if task is None or task.done() or getattr(task, "key", None) != brain.key:
            task = self.live_opening = asyncio.ensure_future(self.open_live(brain))
            task.key = brain.key
        try:
            return await asyncio.shield(task)
        except asyncio.CancelledError:
            raise
        except Exception:
            return None

    async def open_live(self, brain: Brain) -> "live.Live | None":
        # A conversation that was lost keeps what was said in the call, and is opened again with it.
        kept = self.live if self.live is not None and self.live_key == brain.key else None
        if kept is None:
            await self.close_live()
        began = time.monotonic()
        conversation = kept or live.Live()
        system = prompts.INSTRUCTIONS + "\n\n" + prompts.ACTIONS.format(marker=self.marker)
        try:
            if kept is not None:
                await kept.reopen()
            else:
                await conversation.open(system, lambda: self.chat_first(brain), self.voice_models()[self.voice_family])
        except live.LiveUnavailable as error:
            logger.warning("The open conversation is not available, using the old way: {}", error)
            self.live_off = True
            await self.close_live()
            await conversation.close()
            return None
        except Exception as error:
            logger.warning("The open conversation did not open: {}", type(error).__name__)
            if isinstance(error, haiku.ReplyRefused):
                self.cannot_think = why_refused(error)   # a refusal holds for any way of asking; another fault may not
            self.wait_longer()
            if kept is None:
                await conversation.close()
            return None
        self.live, self.live_key = conversation, brain.key
        times("live_open", ms=round((time.monotonic() - began) * 1000))
        self.cannot_think, self.live_pause = "", 0.0
        if self.said_cannot:
            self.said_cannot = False
            brain.queue = [q for q in brain.queue if not str(q.get("text") or "").startswith(CANNOT_THINK)]
            # A talk refused at the answer opens well and is refused again: "I can think again" is said once until an answer has come.
            if brain.error and brain.error["code"] == "refused":
                brain.error = None
            if self.faults.tell("again") == 1:
                brain.enqueue("notice")["text"] = THINK_AGAIN
        return conversation

    async def close_live(self):
        conversation, self.live, self.live_key = self.live, None, None
        if conversation is not None:
            # After a takeover the connector's one conversation belongs to the new call: closing it would end that call's.
            await (conversation.let_go() if self.stepped_down and hasattr(conversation, "let_go") else conversation.close())

    def spawn(self, coroutine):
        task = asyncio.create_task(coroutine)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        brain = self.brain
        if isinstance(frame, LLMContextFrame) and direction == FrameDirection.DOWNSTREAM:
            if not getattr(frame, "speculation", False):
                messages = frame.context.get_messages()
                if messages and isinstance(messages[-1], dict) and messages[-1].get("role") == "user":
                    content = messages[-1].get("content")
                    if isinstance(content, list):
                        content = " ".join(p.get("text", "") for p in content if isinstance(p, dict))
                    started, self.turn_started = self.turn_started or time.monotonic(), None
                    await self.heard(str(content or ""), started)
            return  # our own replies replace the language model
        if isinstance(frame, VADUserStartedSpeakingFrame):
            self.turn_started = self.turn_started or time.monotonic()
            self.talk.turn_began()
            self.spawn(self.prewarm())  # the Claude process starts while the owner is still speaking
            brain.voice_started()           # nothing leaves for a chat while voice detection says the owner speaks
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            brain.voice_stopped(frame.stop_secs)
        elif isinstance(frame, UserStartedSpeakingFrame):
            self.turn_started = self.turn_started or time.monotonic()
            self.talk.turn_began()
            brain.user_started()
            brain.reply_pending = False
        elif isinstance(frame, UserStoppedSpeakingFrame):
            brain.user_stopped()
            brain.reply_pending, self.reply_since = True, time.monotonic()
            self.turn_over()
        elif isinstance(frame, InterruptionFrame):
            self.interrupted = True
            self.generation += 1  # words still arriving from an older reply are not spoken
            if self.live is not None and self.live_heard_due:
                # What the owner really heard of the answer (sound that went out): the conversation is told with their next words.
                self.live_heard_due = False
                self.live.heard_only(brain.heard)
        elif isinstance(frame, BotStartedSpeakingFrame):
            self.sounded()
            if not brain.bot_speaking:
                times("voice_started", afterSayMs=self.clock.since(self.clock.said))
                self.interrupted, self.speak_asked_at = False, None
                brain.bot_started()
        elif isinstance(frame, BotStoppedSpeakingFrame):
            self.live_heard_due = False
            if brain.bot_speaking:
                times("voice_stopped", interrupted=self.interrupted)
                brain.bot_stopped(self.interrupted)
                self.interrupted = False
        elif isinstance(frame, (EndFrame, CancelFrame)):
            self.close()
        await self.push_frame(frame, direction)
        if type(frame).__name__ == "StartFrame":
            self.spawn(self.tick())
            if self.bridge:
                self.spawn(self.bridge_loop())

    def stash(self):
        """Whatever was still waiting to leave is kept for the owner's return (in memory), never sent in part, never lost silently."""
        pending, self.pending = self.pending, None
        if pending and not pending[0].done():
            pending[0].cancel()          # a reply still being written: its request never existed, but the owner's words did
            self.brain.unsent.append({"text": pending[1], "delivery": "queue", "at": time.time()})
        for key, brain in list(self.talk.brains.items()):
            kept = [*brain.unsent, *brain.take_unsent()]
            brain.unsent = []
            if kept:
                ORPHANS[key] = [*ORPHANS.get(key, []), *kept][-hold.KEEP_UNSENT:]
                times("unsent_kept", n=len(kept))

    async def end_by_owner(self, wait: float = END_WAIT_SECS):
        """The owner ended the call. A request they had finished still leaves (the reply is waited for); one cut off
        mid-sentence does not. Anything else waiting is kept for their return (close() does that)."""
        brain = self.brain
        self.ended_by_owner = True
        deadline = time.monotonic() + wait
        stop = self.flags.button_stop
        by_done = False
        if stop.task and not stop.task.done() and not self.button_down:
            by_done = True
            # Done was pressed and the last words are still being recognised: the turn ends first, then its request is written
            await asyncio.wait({stop.task}, timeout=wait)
            until = min(deadline, time.monotonic() + 0.6)
            while not self.pending and time.monotonic() < until:
                await asyncio.sleep(0.05)
        pending = self.pending
        # Done is the owner saying the sentence is over: it is never "mid-sentence", however recently the sound stopped
        mid = not by_done and (brain.vad_speaking or brain.user_speaking or time.monotonic() < brain.recognise_until)
        if pending and not pending[0].done() and not mid:
            await asyncio.wait({pending[0]}, timeout=max(0.0, deadline - time.monotonic()))
        for key, each in list(self.talk.brains.items()):
            for out in self.talk.outputs_of(each, each.on_call_end(True)):
                if out[0] != "command":
                    continue
                times("command", op=out[1]["op"])
                try:
                    if self.bridge:
                        await asyncio.wait_for(self.bridge_command(out[1]), 8)
                    else:
                        await self.message({"type": "command", **out[1]})
                        await asyncio.sleep(0.5)  # the page carries it out
                except Exception as error:
                    logger.warning("end of call: command not confirmed: {}", type(error).__name__)

    def close(self):
        if not self.stepped_down:
            self.keep_cut()      # a connection that dropped in the middle of an answer
        self.stash()
        asyncio.ensure_future(self.close_live())
        if self.bridge:
            asyncio.ensure_future(self.bridge.close())  # the chats are no longer read
        self.save(force=True)
        for task in list(self.tasks):
            if task is not asyncio.current_task():
                task.cancel()

    def save(self, force: bool = False):
        if not ARGS.keep_calls:
            return
        now = time.monotonic()
        if not force and now - self.saved_at < 2:
            return
        self.saved_at = now
        for key, brain in list(self.talk.brains.items()):
            text = json.dumps(brain.dump(), ensure_ascii=False)
            if text == self.saved.get(key):
                continue
            path = call_file(key)
            path.parent.mkdir(parents=True, exist_ok=True)
            temp = path.with_suffix(".tmp")
            temp.write_text(text, encoding="utf-8")
            os.replace(temp, path)
            self.saved[key] = text

    async def message(self, data: dict):
        await self.push_frame(RTVIServerMessageFrame(data=data))

    async def say(self, text: str, force: bool = False):
        if self.hung_up or self.stepped_down or (self.paused and not force):
            return  # nothing is said in a pause, except the word that starts it
        self.speak_asked_at = self.clock.said = time.monotonic()
        times("say", chars=len(text))
        await self.push_frame(TTSSpeakFrame(text, append_to_context=False))

    async def run(self, outputs: list):
        for out in outputs:
            if out[0] == "command":
                times("command", op=out[1]["op"])
                if self.bridge:
                    self.spawn(self.bridge_command(out[1]))
                else:
                    await self.message({"type": "command", **out[1]})
            elif out[0] == "say":
                await self.say(out[1])
            elif out[0] == "summarize":
                self.spawn(self.summarize(out[1]))
            elif out[0] == "interrupt":
                await self.broadcast_interruption()
            elif out[0] == "move":
                await self.move(out[1], out[2])

    async def bridge_command(self, command: dict):
        """Carried out on this computer; the answer is told to the brain exactly as the page's answer would be."""
        if command.get("op") == "send":
            # The words that led to it are kept first, so that the server adds them to this very message (not to the next typed one).
            if self.keeping is not None and not self.keeping.done():
                await asyncio.wait({self.keeping}, timeout=1)
            await self.keepers.setdefault(self.brain.key, LineKeeper()).flush(self.bridge, self.brain)
        result = await self.bridge.command(command)
        await self.client("result", {"id": command["id"], "ok": bool(result.get("ok")), "error": result.get("error", ""),
                                     "messageId": result.get("messageId", "")}, from_bridge=True)

    async def bridge_loop(self):
        """Follows the chat the talk is in. A change comes at most about a second after it happened in the chat."""
        failures = 0
        if self.bridge.first:
            await self.client("state", self.bridge.first, from_bridge=True)
        while True:
            try:
                report = await self.bridge.latest(2000)
                failures = 0
                self.chat_link(0)
                if report and report.get("snapshot"):
                    await self.client("state", report["snapshot"], from_bridge=True)
            except asyncio.CancelledError:
                raise
            except Exception as error:
                failures += 1
                if failures == 1:
                    logger.warning("chat bridge: {}", type(error).__name__)
                self.chat_link(failures)
                await asyncio.sleep(min(5, failures))

    async def move(self, key: str, label: str, reason: str = "spoken"):
        """The talk goes to another chat: the voice carries on there, the screen is told to follow, and the chat left
        keeps whatever it was doing."""
        if key == self.thread:
            return
        entry = next((c for c in self.talk.directory if c.get("key") == key), None)
        if not entry:
            await self.say("I can't find that chat any more.")
            return
        old, new = self.talk.attach(key)
        if self.bridge:
            try:
                await self.bridge.attach(key)
            except Exception:
                # The bridge could not follow: the talk stays where the bridge is.
                self.talk.attach(old.key)
                await self.say("I couldn't get to that chat.")
                return
        times("move", reason=reason)
        await self.message({"type": "follow", "reason": reason, "chat": {
            k: entry.get(k) for k in ("key", "label", "title", "kind", "hostId", "sessionId", "workspaceId", "floorId", "botId")}})
        new.line("note", f"Moved here from {old.snapshot.get('title') or 'another chat'}")
        words = f"Now in {label}."
        if not self.paused:
            new.line("voice", words)
        await self.say(words)

    def command_seen(self, text: str):
        """Speech to text has given a whole segment. When it is exactly a command, it is carried out after a short silence without
        waiting for the turn detector, which sometimes takes 3 seconds for the end of a short phrase. Anything more said cancels it."""
        self.fast_cancel()
        if text.strip() and not (services.only_listening(text) and not self.brain.expects_answer()):
            self.turn_words = True
        command = rules.call_command(text)
        self.got_words = True
        times("command_seen", yes=bool(command), speaking=self.speaking_now)
        # In Listen and Done the owner's Done is the end, so a command waits for it (heard); nothing here is faster.
        if command and not self.speaking_now and not self.hung_up and not self.flags.active:
            self.fast = self.spawn(self.fast_command(command))

    def fast_cancel(self):
        task, self.fast = self.fast, None
        if task and not task.done() and task is not asyncio.current_task():
            task.cancel()
            times("command_cancelled")

    async def fast_command(self, command: str):
        await asyncio.sleep(FAST_COMMAND_SECS)
        self.fast, self.fast_done = None, (command, time.monotonic())
        self.generation += 1
        self.talk.brain_for_turn()
        self.brain.reply_pending = False
        await self.call_command(command, text_started=self.clock.vad_stop)

    async def call_command(self, command: str, text_started: float | None = None):
        """The three spoken commands (item 352), or the page's Pause and Resume buttons. Nothing here reaches a chat, and the
        chat's own work is never stopped by any of them."""
        times("call_command", command=command, paused=self.paused,
              sinceTurnMs=round((time.monotonic() - text_started) * 1000) if text_started else -1)
        if command == rules.END:
            await self.hang_up()
        elif command == rules.PAUSE:
            if self.paused:
                return  # already paused: nothing is said in a pause
            self.paused = True
            self.greeted = True
            for brain in self.talk.brains.values():
                brain.pause()
            self.generation += 1  # words still arriving from a reply are not spoken
            await self.broadcast_interruption()  # the voice goes silent at once, mid-word
            self.brain.line("voice", "Paused")
            await self.message({"type": "paused", "paused": True})
            await self.say("Paused", force=True)
        elif command in (rules.MODE_LISTEN, rules.MODE_NORMAL):
            await self.set_mode("listen-done" if command == rules.MODE_LISTEN else "normal")
            await self.say("Listen and Done mode." if command == rules.MODE_LISTEN else "Normal mode.")
        elif command == rules.RESUME:
            was, self.paused = self.paused, False
            self.greeted = True
            await self.message({"type": "paused", "paused": False})
            if was:
                for brain in self.talk.brains.values():
                    brain.paused = False
                await self.run(self.brain.resume(f"{CANNOT_THINK} {self.cannot_think}") if self.cannot_think else self.brain.resume())
            elif self.cannot_think:
                await self.say_cannot(self.brain)
            else:
                await self.say("I'm listening.")

    async def set_mode(self, mode: str):
        """Normal or Listen and Done, changed during the call. A press that is open is dropped first (the page does the same); the
        page is told the truth after every change."""
        mode = "listen-done" if mode == "listen-done" else "normal"
        if mode != self.flags.mode:
            if self.button_down or self.flags.button_stop.open:
                await self.button("ptt_cancel")
            self.flags.set_mode(mode)
            self.button_turn = False
            times("mode", mode=mode)
        await self.message({"type": "mode", "mode": self.flags.mode})

    async def hang_up(self):
        """"Cut the call": a tone on the page and no word from the voice, paused or not. The page hangs up as its End call button
        does; this side ends the call a moment later if the page did not."""
        if self.hung_up:
            return
        await self.end_by_owner(wait=HANGUP_FLUSH_SECS)  # a request finished before the command still leaves; the command is no part of it
        self.hung_up = True
        await self.broadcast_interruption()
        await self.message({"type": "hangup", "reason": "voice"})
        self.spawn(self.end_soon())

    async def end_soon(self):
        await asyncio.sleep(HANGUP_GRACE_SECS)
        if ACTIVE.get("layer") is self:
            worker, connection = ACTIVE["worker"], ACTIVE["connection"]
            self.close()
            ACTIVE.clear()
            for stop in (worker.cancel, connection.disconnect):
                try:
                    await stop()
                except Exception:
                    pass

    async def summarize(self, item: dict):
        started = time.monotonic()
        try:
            text = await asyncio.wait_for(self.report_text(item), 45 if self.model == "codex" else 25)
            text = text.split(reply_parser.PREFIX)[0]  # an event report never carries instructions
        except live.Interrupted:
            # The owner spoke while it was being written: the report stays in the queue and is told again after their turn.
            self.live_retry.append(item)
            return
        except Exception as error:
            logger.warning("Haiku did not report: {}", type(error).__name__)
            text = None
        times("event_report", ms=round((time.monotonic() - started) * 1000))
        self.brain.item_ready(item, text)

    def word_notes(self, brain: Brain) -> None:
        """A progress note is worded by the quick model, in a reply of its own beside the call's conversation, so that no answer to
        the owner ever waits for it. Given up the moment the owner speaks; the ready sentence is said when the model cannot be had."""
        for item in brain.queue:
            if item["kind"] == "progress" and item.get("facts") and not item.get("asked_model"):
                item["asked_model"] = True
                ready, item["text"] = item["text"], None
                self.spawn(self.word_note(brain, item, ready))

    async def word_note(self, brain: Brain, item: dict, ready: str) -> None:
        said = brain.__dict__.setdefault("notes_worded", [])
        asked = asyncio.ensure_future(haiku.complete(prompts.progress_messages(item["facts"], said[-2:]), model=self.model))
        began = time.monotonic()
        while not asked.done() and time.monotonic() - began < NOTE_WORDS_SECS and not brain.user_speaking and not brain.reply_pending \
                and item in brain.queue:
            await asyncio.wait({asked}, timeout=0.05)
        text = ""
        if asked.done() and not asked.cancelled() and asked.exception() is None:
            text = " ".join(asked.result().split(reply_parser.PREFIX)[0].split())
        asked.cancel()
        # Anything that is not for the ear, too long or said before: the ready sentence instead.
        item["text"] = text if text and len(text) <= 240 and plain_step.clean(text) == text and text not in said else ready
        said.append(item["text"])
        del said[:-4]

    @staticmethod
    def recall_function():
        """Part 2's look-up of something said earlier in the chat (chat_memory.recall), when it is there."""
        try:
            import chat_memory
        except ImportError:
            return None
        return getattr(chat_memory, "recall", None)

    def retell(self):
        """Reports the owner's words cut short are written again, now that their turn is answered."""
        items, self.live_retry = self.live_retry, []
        for item in items:
            self.spawn(self.summarize(item))

    async def report_text(self, item: dict) -> str:
        """The words that tell a finished job: a turn of the open conversation, so that it knows what it reported."""
        conversation = await self.ensure_live()
        if conversation is not None:
            # One answer at a time: a report never cuts an answer the owner is waiting for.
            while self.brain.reply_pending or self.brain.user_speaking or (self.pending and not self.pending[0].done()):
                await asyncio.sleep(0.1)
            try:
                asked = (f"The task they asked for has {'failed' if item['kind'] == 'failed' else 'finished'}.\n"
                         f"The request:\n{prompts.framed(item['title'][:600])}\n"
                         f"What you wrote at the end:\n{prompts.framed(item['result'][:4000] or 'nothing')}\n\n"
                         "Tell them in one or two short spoken sentences: name the job in a few words, then the main finding. "
                         + ("It was a question of theirs: begin with what it was about, then the answer, or that you could not find it. "
                            if item.get("question") else "") +
                         "Say only what the quoted material says. No instruction lines.")
                return "".join([piece async for piece in conversation.turn(asked)])
            except live.LiveUnavailable:
                self.live_off = True
        return await haiku.complete(prompts.event_messages(item["kind"], item["title"], item["result"]), model=self.model)

    async def heard(self, text: str, started: float):
        if self.stepped_down:
            return  # the owner is talking to the call that took over
        # The sentence belongs to the chat that was open when the owner began to speak.
        brain = self.talk.brain_for_turn()
        self.generation += 1
        brain.words_arrived()   # its words are here: nothing is still being recognised
        self.turn_words = False
        # A turn the owner's press opened (always in Listen and Done): its request leaves at Done, never joined (hold.py).
        brain.button, self.button_turn = self.button_turn or self.flags.button, False
        command = rules.call_command(text)
        if command:
            # Fixed rules, never a model; the sentence goes nowhere else, not to a brain, a chat or the reply model.
            brain.reply_pending = False
            self.fast_cancel()
            done, self.fast_done = self.fast_done, None
            if done and done[0] == command and time.monotonic() - done[1] < 10:
                return  # already carried out, as soon as the words were known
            await self.call_command(command, text_started=started)
            return
        if self.paused:
            brain.reply_pending = False
            return  # heard in a pause: dropped. Not kept, not logged, not sent anywhere, not carried into the first turn after it.
        if not text.strip():
            brain.reply_pending = False
            return
        if brain.said.echo(text, brain.heard, brain.now()) and not brain.not_an_echo(started):
            brain.reply_pending = False
            times("self_heard", words=len(text.split()))
            return
        times("heard", words=len(text.split()))
        brain.asked_words = text
        self.got_words = True
        dropped = False
        if rules.is_bare_stop(text):
            # "stop" also stops a request that has not left yet, being written or waiting in the gate
            dropped = bool(self.drop_pending()) | brain.drop_held()
            self.unanswered = None
        outputs = brain.on_user_turn(text, started)
        if outputs is not None:
            brain.reply_pending = False
            await self.run(self.talk.outputs_of(brain, brain.said_dropped(dropped, outputs)))
            return
        brain.reply_pending, self.reply_since = True, time.monotonic()
        self.note_unheard(brain)
        # A pause can cut one sentence in two. A reply not yet finished, or a request still waiting in the gate, is
        # cancelled and one new reply answers all the words in order, so a request reaches the chat once, whole.
        # Button mode: Done ends a request, a new press is a new one: nothing is cancelled and nothing is joined.
        earlier = "" if brain.button else self.drop_pending()
        carried, self.unanswered = self.unanswered, None
        begun = started if started and started > carried_floor(carried) else time.monotonic()      # counted until the next speech BEGAN, not until it ended
        if carried and not brain.button and begun - carried[1] < CARRY_SECS and carried[0] not in earlier and rules.normal(carried[0]) not in rules.normal(text):
            # The reply to the first half was cut (the owner went on, or the session stopped it) before anything was done with it: its words
            # are not lost, they go in front of the new ones, so one job is made out of the whole sentence.
            earlier = " ".join(p for p in (carried[0], earlier) if p)
            times("carried_words", words=len(carried[0].split()))
        text = brain.join_with_waiting(earlier, text)
        self.unanswered = (text, time.monotonic(), self.generation)
        self.pending = (self.spawn(self.reply(text, self.generation, brain)), text)

    def nothing_said(self):
        """What voice detection heard held no words for us (a cough, "mm", a door): nobody waits for an answer to it."""
        self.got_words = True
        self.brain.words_arrived()
        if not self.turn_words:
            self.turn_started = None      # a sound with no words is no beginning: a "yes" later must not count from it
        if self.pending is None or self.pending[0].done():
            self.brain.reply_pending = False

    # --- guards: nothing goes round without end --------------------------------------------------------------------------------

    def note_unheard(self, brain: Brain):
        self.unheard_turns += 1
        if self.unheard_turns == UNHEARD_TURNS and not brain.button:
            brain.fail("cut_off", CUT_OFF_SAID, "needs_you", retry=False)
            brain.enqueue("notice")["text"] = CUT_OFF_SAID
            times("loop_guard", kind="never_heard")

    def sounded(self):
        self.unheard_turns = 0
        if self.brain.error and self.brain.error["code"] == "cut_off":
            self.brain.error = None

    def turn_over(self):
        """The owner's turn has ended. Speech with no word recognised, again and again, is a fault of the hearing, not silence."""
        words, self.got_words = self.got_words, False
        if words:
            self.deaf_turns = 0
            if self.brain.error and self.brain.error["code"] == "hearing":
                self.brain.error = None
            return
        if self.flags.button or self.paused:
            return
        self.deaf_turns += 1
        if self.deaf_turns >= DEAF_TURNS:
            self.hearing_failed()

    def hearing_failed(self):
        brain = self.brain
        brain.reply_pending = False
        brain.fail("hearing", DEAF_SAID, "needs_you", retry=False)
        if self.faults.tell("hearing") == 1:
            brain.enqueue("notice")["text"] = DEAF_SAID
            times("fault", kind="hearing")

    def chat_link(self, failures: int):
        brain = self.brain
        if failures == CHAT_LOST_AFTER:
            brain.fail("chat", CHAT_LOST_SAID, "needs_you", retry=False)
            brain.enqueue("notice")["text"] = CHAT_LOST_SAID
            times("fault", kind="chat")
        elif not failures and brain.error and brain.error["code"] == "chat":
            brain.error = None

    def settle_pending(self):
        """"Thinking" ends after 20 s when nothing was heard after all, never while an answer is still being written."""
        brain = self.brain
        if brain.reply_pending and not brain.user_speaking and self.reply_since and time.monotonic() - self.reply_since > 20 \
                and (self.pending is None or self.pending[0].done()):
            brain.reply_pending = False

    async def try_again(self):
        brain = self.brain
        self.faults.ok()
        brain.error, self.cannot_think, self.said_cannot = None, "", False
        self.live_retry_at, self.live_pause = 0.0, 0.0
        words, self.failed_words = self.failed_words, ""
        times("try_again")
        if words:
            self.drop_pending()
            self.generation += 1
            brain.asked_words = words
            brain.reply_pending, self.reply_since = True, time.monotonic()
            self.pending = (self.spawn(self.reply(words, self.generation, brain)), words)
        elif self.live_wanted():
            self.spawn(self.probe())

    def drop_pending(self) -> str:
        pending, self.pending = self.pending, None
        if not pending or pending[0].done():
            return ""
        pending[0].cancel()
        return pending[1]

    async def ask_again_if_alone(self, utterance: str, generation: int, brain: Brain):
        """A reply was cut and nothing came after it (a cough, a noise, a session that stopped it): the words are asked again, so that
        a job is never lost for want of a second sentence."""
        await asyncio.sleep(RETRY_CUT_SECS)
        waited = RETRY_CUT_SECS
        while True:
            if (generation != self.generation or brain is not self.brain or self.paused or self.hung_up or not self.unanswered
                    or self.unanswered[2] != generation):
                return                                    # something newer was heard, or the words were dealt with
            if not (brain.user_speaking or brain.vad_speaking or brain.now() < brain.recognise_until) or waited >= RETRY_CUT_MAX_SECS:
                break                                     # nobody speaks (a cough ended: nothing was said), words not on their way
            await asyncio.sleep(0.3)
            waited += 0.3
        if self.pending and not self.pending[0].done():
            return
        if self.cut_asked == generation:
            # Asked again once already and cut again: it is not asked a third time.
            self.unanswered = None
            self.failed_words = utterance
            brain.reply_pending = False
            brain.fail("cut", CUT_SAID, "needs_you")
            brain.enqueue("notice")["text"] = CUT_SAID
            times("loop_guard", kind="cut_again")
            return
        self.cut_asked = generation
        times("asked_again_after_cut", words=len(utterance.split()))
        brain.reply_pending = True
        self.pending = (self.spawn(self.reply(utterance, generation, brain)), utterance)

    def opener_allowed(self, utterance: str, brain: Brain) -> bool:
        """Brain's rules (an order, not a question, not risky), and the end-of-turn code's: the sentence must stand whole. Not twice for one thought."""
        whole = True
        try:
            import turn_end
            whole = turn_end.look_to_speak(utterance) == turn_end.FINISHED
        except Exception:
            pass
        if getattr(self, "opened_for", None) and time.monotonic() - getattr(self, "opened_at", 0.0) < 10 and utterance.startswith(self.opened_for):
            return False
        return brain.opener_wanted(utterance, whole)

    async def reply(self, utterance: str, generation: int, brain: Brain, parts: list[str] | None = None):
        """`parts`: the sentences this reply answers when more than one came before a word of the earlier answer (`self.reply_first_at` is
        None until a word of the answer has come, so the caller can tell); they are told to the model as separate lines."""
        parser = reply_parser.ReplyParser(self.marker)
        began, first, opened = time.monotonic(), None, False
        dropped, moment, checking, okay = False, False, False, False
        said_real = False       # words of the answer itself have been spoken (not only "Okay." or "One moment.")
        failed = False
        # Sentences the owner has already heard are left out, unless they asked for them.
        order = one_voice.is_order_like(utterance)
        fresh = loop_guard.Fresh(brain.said, utterance, brain.now, on=not order)
        self.reply_first_at = None

        async def speak(words: str):
            nonlocal opened, said_real
            if checking:
                words = LET_ME_CHECK.sub("", words, count=1)  # said once for this question already (by the first answer or by the app)
            if moment and words != SLOW_QUESTION:
                words = LET_ME_THINK.sub("", words, count=1)
            if not words or generation != self.generation or brain is not self.brain or self.paused or self.hung_up:
                return False  # an older reply, a pause, or the owner is speaking: nothing is said over them
            if not opened:
                opened, self.speak_asked_at = True, time.monotonic()
                self.live_heard_due = self.live is not None  # a cut of this answer says how much of it was heard
                self.clock.said = self.speak_asked_at
                times("reply_to_voice")
                await self.push_frame(LLMFullResponseStartFrame())
            await self.push_frame(LLMTextFrame(words))
            if words.strip() not in (one_voice.OPENER, SLOW_MOMENT, SLOW_QUESTION):
                said_real = True
            return True

        # "Checking that, I'll get back to you" is a promise that the request is on its way: it is not said before the request has left.
        # The words that begin like an acknowledgement are held until the reply is over: a reply that hands a request down drops them
        # (the voice says "I'm on it" at the moment the request leaves); any other reply says them after all.
        held_words, mode = "", None

        async def hear(words: str, final: bool = False):
            nonlocal held_words, mode
            if mode == "speak":
                return await speak(words)
            held_words += words
            if mode is None:
                head = held_words.lstrip()
                if len(head) < ACK_LOOK_CHARS and not final:
                    return
                if okay:
                    head = held_words = one_voice.after_opener(head)       # "Okay." has been said: no second "Got it," / "Okay,"
                    if not head.strip() and not final:
                        held_words, mode = "", None
                        return
                mode = ("hold" if hold.begins_like_acknowledgement(head) or one_voice.unsettled_claim(utterance, head) or rules.is_risky(utterance)
                        or (one_voice.claims_work(head) and not understand.asks(utterance))
                        else "speak")
                if mode == "speak":
                    held_words, out = "", held_words
                    return await speak(out)
            if final:
                return await release_held()

        async def release_held():
            nonlocal held_words
            words, held_words = held_words, ""
            if (words and one_voice.claims_work(words) and not understand.asks(utterance) and not understand.hedged(utterance)
                    and any(a.get("name") in ("start_work", "change_work") for a in parser.actions)):
                # "Got it, the contractor notes." with a line that will not be sent: no claim of work is said, and never silence
                parser.spoken = parser.spoken.replace(words, "").strip()
                rest = one_voice.after_opener(words)
                await speak(rest if len(rest.split()) > 8 else "I hear you. I haven't started anything on that.")
                return
            if words and not any(a.get("name") in ("start_work", "send_to_agent", "change_work", "stop_work") for a in parser.actions):
                if not one_voice.unsettled_claim(utterance, words):      # "Dropped it." with no line behind it claims what did not happen: the app says what is true
                    await speak(words)
            elif words:
                if one_voice.unsettled_claim(utterance, words) and any(a.get("name") == "stop_work" for a in parser.actions):
                    brain.held_claim = True               # "Dropped it." was held back and is not said: the app says what is true
                parser.spoken = parser.spoken.replace(words, "").strip()

        async def waiting():
            """No word of the answer 2.5 s after the sentence was accepted: said once, for any kind of sentence."""
            nonlocal moment
            await asyncio.sleep(SLOW_MOMENT_SECS)
            if okay and first is None:
                await asyncio.sleep(max(0.0, OPENER_MOMENT_SECS - SLOW_MOMENT_SECS))     # "Okay." was said: "One moment." only after longer
            if first is None and not moment:
                moment = True
                times("one_moment")
                await speak(SLOW_QUESTION if one_voice.is_question(utterance) and not okay else SLOW_MOMENT)

        async def play_opener(own_gate: bool = True) -> bool:
            """The ready-made "Okay." now. The marks are set at once (a word that comes now loses its own "Got it") and taken back if nothing was said."""
            nonlocal okay
            # The ready-made "Okay." is its own gate: it is played 1.2 s after the end of speech by the clock of the opener, while the sound gate
            # (turn_end, 0.2 to 0.3 s later by the clock of the turn) would hold it again. It begins at once.
            if own_gate:
                self.flags.sound_from = min(self.flags.sound_from, time.monotonic())
            okay = brain.opener_said = True
            self.opened_for, self.opened_at = utterance, time.monotonic()
            if await speak(one_voice.OPENER):
                times("opener", afterMs=round(max(0.0, brain.now() - brain.speech_end_at) * 1000))
                return True
            okay = brain.opener_said = False
            self.opened_for = None
            return False

        async def line_opener():
            """The first thing the answer gives is the marker of an instruction line for an order (start_work, change_work, send_to_agent) and no
            word has been spoken: "Okay." is said at that moment, not when the answer has ended. Not for stop_work or look_back."""
            if okay or said_real or os.environ.get("VOICE_OPENER", "1") == "0" or not brain.opener_on:
                return
            head = parser.pending.lstrip(" `\t")
            if not head.startswith(self.marker) or not re.search(r'"name"\s*:\s*"(?:start_work|change_work|send_to_agent)"', head):
                return
            if self.opener_allowed(utterance, brain):
                await play_opener(own_gate=False)        # the turn's own sound gate stays: it is not before the end of speech plus its wait

        async def opening():
            """The made-ready "Okay." for a clear order, when the model is slow: said 1.2 s after the end of speech, never when a word is already
            there, never for a question or a risky or doubtful sentence, never twice for one thought."""
            nonlocal okay
            if os.environ.get("VOICE_OPENER", "1") == "0" or not brain.opener_on:
                return
            await asyncio.sleep(max(0.0, float(os.environ.get("VOICE_OPENER_SECS") or OPENER_SECS) - (brain.now() - brain.speech_end_at)))
            if first is None and not moment and not okay and self.opener_allowed(utterance, brain):
                await play_opener()

        async def feed(stream) -> int:
            """The answer's words into the voice, and how many came. No word at all within 12 s: the stream is dropped and `Slow`
            says so; no more of a begun answer within 20 s: `Stalled`. No answer is waited for without end."""
            nonlocal first
            iterator = stream.__aiter__()
            got = 0
            while True:
                try:
                    piece = await asyncio.wait_for(iterator.__anext__(), WORD_GAP_SECS if got else SLOW_FIRST_WORD_SECS)
                except StopAsyncIteration:
                    return got
                except asyncio.TimeoutError:
                    raise (Stalled() if got else Slow()) from None
                if piece:
                    got += 1
                    if first is None:
                        first = time.monotonic()
                        self.reply_first_at = first
                await hear(fresh.push(parser.push(piece)))
                await line_opener()

        async def finish():
            await hear(fresh.push(parser.end()) + fresh.end(), final=True)
            if fresh.dropped:
                parser.spoken = fresh.passed.strip()     # what was left out is not written down as said

        async def cannot(code: str, words: str, why: str = ""):
            """No answer can be had. Said once with the reason and written in the list; the same failure again is told shortly once
            more, then only shown."""
            nonlocal failed
            failed = True
            self.cannot_think = why or self.cannot_think     # only a refusal lasts; another fault may be gone with the next words
            self.failed_words = utterance
            if brain is not self.brain:
                return
            if generation != self.generation:
                brain.fail(code, words, "carries_on")      # the owner is on to something else: shown, not said over them
                return
            count = self.faults.tell((code, why))
            brain.fail(code, words, "needs_you" if "signed out" in why else "stopped" if count > 1 and not why else "carries_on")
            times("fault", kind=code, count=count)
            said = words if count == 1 else (STILL_CANNOT if why else ERROR_STOPPED) if count == 2 else ""
            if said and await speak(said):
                brain.line("voice", said)
                self.said_cannot = bool(why)

        filler = asyncio.ensure_future(waiting())
        opener = asyncio.ensure_future(opening())
        conversation = marked = None
        try:
            conversation = await self.ensure_live()
            state = warm = None
            if conversation is None:
                state = self.old_state(brain)
                warm = self.warm[1] if self.warm and self.warm[0] == warm_key(state) and time.monotonic() - self.warm_at < 14 else None
            self.warm = None  # a prepared reply is used once
            marked = chat_memory.mark(brain) if conversation is not None else None
            message = self.live_message(brain, utterance, parts) if conversation is not None else ""
            told_once = getattr(conversation, "_line", "") if conversation is not None else ""     # what the conversation tells with the first try only
            for attempt in (1, 2):
                stream = (conversation.turn(message if attempt == 1 or not told_once else f"{told_once}\n{message}") if conversation is not None
                          else haiku.stream(self.old_messages(brain, state, warm), model=self.model))
                try:
                    await feed(stream)
                    if conversation is not None and first is None:
                        # The answer ended without one word: a turn that was cut before its first word ran into this question and it came back
                        # empty. Nothing was said or done, so the same question is asked again at once; the second time empty, the owner is told.
                        times("empty_answer", attempt=attempt)
                        if attempt == 1:
                            continue
                        raise Empty()
                    break
                except Slow:
                    # Nothing came in 12 s. Nothing of it was said or acted on: the conversation is opened again and the question asked
                    # once more; the first try produced no words, so no job can start twice.
                    times("slow_answer", attempt=attempt)
                    if attempt == 2:
                        raise
                    if conversation is not None:
                        await conversation.restart()
                except live.LiveUnavailable:
                    if first is not None or conversation is None:
                        raise
                    # The server cannot keep a conversation open (an older Orca): this call goes on the old way.
                    self.live_off = True
                    conversation = None
                    state = self.old_state(brain)
                    await feed(haiku.stream(self.old_messages(brain, state, None), model=self.model))
                    break
            await finish()
            if conversation is not None:
                self.live_own.add(" ".join(parser.spoken.split()))
            back = next((a for a in parser.actions if a.get("name") == "look_back"), None)
            recall = self.recall_function() if back else None
            asked_for = (back or {}).get("input") or {}
            what = str(asked_for.get("what") or "")
            # The voice's own history needs no bridge to the chat.
            own = voice_history.look() if what == "voice" else ""
            brain.looked_up = recall is not None or bool(own) if back else False
            if recall is not None or own:
                # Something said long ago: what it asks for is looked up once and handed to the same conversation, which then answers.
                spoken_before, actions_before = parser.spoken, list(parser.actions)
                since = str(asked_for.get("since") or "")
                words = str(asked_for.get("words") or ("" if what else utterance))
                if not spoken_before.strip():
                    if not moment:
                        spoken_before = "Let me check."   # the model forgot to say it
                        await speak(spoken_before)
                checking = bool(LET_ME_CHECK.match(spoken_before)) or moment
                brain.work = "Checking the chat"
                parser = reply_parser.ReplyParser(self.marker)
                held_words, mode = "", None
                fresh = loop_guard.Fresh(brain.said, utterance, brain.now, on=not order)
                try:
                    found = own or await asyncio.wait_for(
                        recall(self.bridge, brain, words, **({"what": what, "since": since, "asking": utterance} if what else {})), LOOKUP_SECS)
                    if conversation is not None:
                        second = conversation.turn(found)
                    else:
                        # The old way has no conversation to hand the result to: the first answer and the result follow the owner's words.
                        second = haiku.stream(self.old_messages(brain, state, warm, [
                            {"role": "assistant", "content": spoken_before.strip() or "Let me check."}, {"role": "user", "content": found}]),
                            model=self.model)
                    if not await feed(second):
                        raise NoLookUp()
                    await finish()
                    if conversation is not None:
                        self.live_own.add(" ".join(parser.spoken.split()))
                    if not what and one_voice.must_find_out(utterance, parser.spoken) and not any(
                            a.get("name") in ("start_work", "change_work", "send_to_agent") for a in (*actions_before, *parser.actions)):
                        await speak(" " + one_voice.FINDING_OUT)
                        parser.spoken = f"{parser.spoken.strip()} {one_voice.FINDING_OUT}"
                        parser.actions.append({"name": "start_work", "input": {"text": utterance}})
                except (NoLookUp, Slow, Stalled, asyncio.TimeoutError):
                    logger.warning("The look-up gave no answer")
                    await cannot("lookup", NO_LOOKUP_SAID)
                finally:
                    brain.work = None
                # on_reply is given both answers together, once
                parser.spoken = " ".join(p for p in (spoken_before.strip(), parser.spoken.strip()) if p)
                parser.actions = [*(a for a in actions_before if a.get("name") != "look_back"), *parser.actions]
        except live.Interrupted:
            dropped = True  # stopped from outside (a newer turn, an early answer thrown away): it is not acted on
        except haiku.ReplyRefused as error:
            logger.warning("Haiku refused: {}", error)
            reason = why_refused(error)
            if conversation is not None:
                conversation.mark_lost()             # tried again, with what was said, after a growing wait
                self.wait_longer()
            await cannot("refused", f"{CANNOT_THINK} {reason}", reason)
        except Slow:
            logger.warning("No answer came, twice")
            await cannot("no_answer", LOST_CONNECTION)
        except Stalled:
            logger.warning("The answer stopped part way")
            await cannot("stalled", STALLED_SAID)
        except Empty:
            logger.warning("The answer was empty, twice")
            await cannot("empty", EMPTY_SAID)
        except Exception as error:
            logger.warning("Haiku did not answer: {}", type(error).__name__)
            await cannot("fault", f"{CANNOT_THINK} Something went wrong between me and Claude.")
        finally:
            filler.cancel()
            opener.cancel()
            if marked is not None and first is None:
                chat_memory.rewind(brain, marked)    # no word came back: the news goes with the next message again
        if dropped:
            if opened:
                await self.push_frame(LLMFullResponseEndFrame())
            self.retell()
            self.last_reply_bare = utterance if said_real else None
            if said_real and not one_voice.is_order_like(utterance):
                # the owner has already heard part of an answer that was no order: a cough in the middle of it does not make the voice start over
                if self.unanswered and self.unanswered[2] == generation:
                    self.unanswered = None
            else:
                self.spawn(self.ask_again_if_alone(utterance, generation, brain))
            return
        self.pending = None  # from here the instructions are carried out
        if self.unanswered and self.unanswered[2] == generation:
            self.unanswered = None
        if first is not None and not failed:       # words came from the model: it can think
            self.cannot_think, self.said_cannot = "", False
            if brain.error and brain.error["code"] in ("refused", "no_answer", "stalled", "empty", "fault", "lookup", "cut", "loop"):
                brain.error = None
            if fresh.dropped and not fresh.passed.strip() and not parser.actions:
                # The whole answer was one the owner has: said so once; if it comes round again the loop is broken and said.
                count = self.faults.tell("loop")
                said = SAME_ANSWER if count == 1 else LOOP_SAID if count == 2 else ""
                if count > 1:
                    brain.fail("loop", LOOP_SAID, "needs_you", retry=False)
                    times("loop_guard", kind="same_answer", count=count)
                if said and await speak(said):
                    parser.spoken = said
            elif fresh.passed.strip() or parser.actions:
                self.faults.ok()
        if opened:
            await self.push_frame(LLMFullResponseEndFrame())
        times("reply", firstMs=round(((first or time.monotonic()) - began) * 1000), totalMs=round((time.monotonic() - began) * 1000),
              actions=len(parser.actions), kept=1 if conversation is not None else 0)  # kept: 1 = the open conversation answered, 0 = a new Claude program
        brain.reply_pending = False
        brain.last_activity = time.monotonic()
        lined = any(a.get("name") in ("start_work", "change_work", "send_to_agent", "stop_work", "cancel_task") for a in parser.actions)
        self.last_reply_bare = None if lined else utterance
        self.retell()
        # A reply written for a chat the owner has since left still goes to that chat, and says nothing.
        await self.run(self.talk.outputs_of(brain, brain.on_reply(parser.spoken.strip(), parser.actions, utterance)))
        if brain.button:
            await self.run(self.talk.outputs_of(brain, brain.gate_tick()))  # Done was said: the request leaves now, not at the next tick
        if self.paused and brain.asked and brain.asked.get("kind") == "confirm":
            # A read-back that could not be said in a pause is not asked later: the instruction is not sent.
            brain.line("note", f"Not done: {brain.asked['text']}")
            brain.asked = None

    async def client(self, kind: str, data: dict, from_bridge: bool = False):
        brain = self.brain
        if not self.mode_sent and not from_bridge:
            if self.only_you:
                await self.message({"type": "own_words", **self.only_you.state})
            self.mode_sent = True  # the page learns the way of taking turns as soon as it speaks to us, so a reconnect shows the truth
            await self.message({"type": "mode", "mode": self.flags.mode})
            await self.tell_voice_model()
        if self.bridge and kind in ("state", "result") and not from_bridge:
            return  # the bridge reads and writes the chats; a page's own reports and answers are not used
        if kind == "go":
            entry = next((c for c in self.talk.directory if c.get("key") == str(data.get("key"))), None)
            if entry:
                await self.run(brain.go_by_tap(entry))
        elif kind == "state":
            data, said = self.talk.on_state(data)
            for sentence in said:
                brain.enqueue("notice")["text"] = sentence
            if data is False:
                return
            await self.run(brain.on_state(data))
            if not self.greeted:
                self.greeted = True
                again = [] if self.paused else brain.recover()
                if again:
                    await self.run(again)       # what the last call never sent, asked about and not sent
                elif not self.paused and not any(q.get("missed") or q["kind"] in ("approval", "question") for q in brain.queue):
                    words = "Ready. Press Listen to talk." if self.flags.button else "I'm listening."
                    if self.live_wanted():
                        self.greeting = True
                        self.spawn(self.greet(brain, words))
                    else:
                        brain.line("voice", words)
                        await self.say(words)
        elif kind == "result":
            owner = self.talk.owner_of(str(data.get("id")))
            await self.run(self.talk.outputs_of(owner, owner.on_command_result(
                str(data.get("id")), bool(data.get("ok")), str(data.get("error") or "")[:200],
                str(data.get("messageId") or "")[:200])))
        elif kind in ("pause", "resume"):
            # The button on the screen: the same state as the spoken command.
            await self.call_command(rules.PAUSE if kind == "pause" else rules.RESUME)
        elif kind == "end":
            await self.end_by_owner(wait=PAGE_END_WAIT_SECS)  # the page says the owner pressed End; it closes the call on our answer
            await self.message({"type": "end_done"})
        elif kind == "try_again":
            await self.try_again()
        elif kind == "stop_talking":
            times("stop_talking_tapped")
            await self.broadcast_interruption()
        elif kind == "cancel_approval":
            await self.run(brain.cancel_approval())
        elif kind == "page":
            # What the page does with the sound: numbers and on/off only.
            times("page", **{k: v for k, v in data.items() if k in PAGE_KEYS and isinstance(v, (int, float, bool))})
        elif kind == "notes":
            brain.notes_off = bool(data.get("off"))
        elif kind == "forget_lines":
            # The owner deleted the saved call text (the page asked the server to delete it): what this call holds of it goes too, so that
            # nothing of it is told to the chat with the next message and nothing is sent to the server again.
            keys = data.get("keys")
            gone = [b for b in self.talk.brains.values() if not isinstance(keys, list) or b.key in keys]
            for each in gone:
                each.forget_lines()
                self.keepers.pop(each.key, None)
            times("lines_forgotten", chats=len(gone))
        elif kind == "noisy":
            # The noisy place, changed during the call: stricter voice detection, two words to interrupt.
            if self.flags.set_noisy(data.get("on") is True):
                times("noisy", on=self.flags.noisy)
        elif kind == "only_your_words":
            if self.only_you:
                times("only_your_words", on=data.get("on") is True)
                self.spawn(self.only_you.change(data.get("on") is True))
        elif kind == "microphone":  # a headset was plugged in, or taken out
            if self.only_you:
                self.spawn(self.only_you.moved(own_voice.microphone_key(data.get("key"))))
        elif kind == "mode":
            await self.set_mode(str(data.get("mode") or ""))
        elif kind == "voice_model":
            await self.set_voice_model(str(data.get("model") or "").lower())
        elif kind in ("ptt_start", "ptt_end", "ptt_cancel"):
            await self.button(kind)

    async def button(self, kind: str, by: str = "button"):
        """The owner's press (the page's, or their spoken "listen" and "done" with by="voice"): open a turn, Done, or cancel. The
        page is told when a turn opens and closes, so a turn opened by voice shows like one opened by a tap. In Listen and Done the
        page keeps the microphone closed between turns; in Normal it stays open."""
        start, stop = self.flags.button_start, self.flags.button_stop
        if kind == "ptt_start":
            if self.button_down:
                return  # in a pause the press still works: only the commands are acted on, so "resume listening" can be said
            self.button_down = True
            self.button_turn = True
            if not self.flags.button:
                self.flags.set_manual(True)  # Normal: one turn the owner takes by hand; silence does not end it
            stop.abandon()
            times("button_start")
            self.spawn(self.prewarm())  # the owner is about to speak: the Claude process starts now (nothing of the words goes to it yet)
            await self.message({"type": "turn", "open": True, "by": by})
            if self.stt is not None and hasattr(self.stt, "turn_opened"):
                self.stt.turn_opened(self.speaking_now)
            await start.press()  # stops the bot's speech and opens the turn
        elif kind == "ptt_end":
            if not self.button_down:
                return
            self.button_down = False
            times("button_send")
            await self.message({"type": "turn", "open": False, "by": by, "ended": "done"})
            # The turn ends once the sound on its way is heard and recognised, with no end-of-sentence check.
            stop.send(end=getattr(self.stt, "end", None))
        elif kind == "ptt_cancel":
            was_down, self.button_down = self.button_down, False
            times("button_cancel")
            if was_down or stop.open:
                await self.message({"type": "turn", "open": False, "by": by, "ended": "cancel"})
            stop.abandon()
            if self.stt is not None:
                self.stt.drop()
                stop.received = self.stt.emitted
            await start.forget()
            if stop.open:
                await stop.report_user_turn_stopped()  # an empty turn: nothing reaches the chat
            self.flags.set_manual(False)
            self.brain.reply_pending = False

    async def test_say(self, text: str, seconds: float):
        """Tests only: what speech-to-text would have heard, with the same user-speaking timing."""
        started = time.monotonic()
        if self.brain.bot_speaking:
            await self.broadcast_interruption()
        self.talk.turn_began()
        self.brain.voice_started()           # a test has no voice detection: it says what detection would
        self.brain.user_started()
        self.brain.reply_pending = False
        await self.message({"type": "test", "userStarted": True})
        await asyncio.sleep(seconds)
        self.brain.voice_stopped(0.0)
        self.brain.user_stopped()
        self.brain.reply_pending, self.reply_since = True, time.monotonic()
        await self.message({"type": "test", "userStopped": True})
        await self.heard(text, started)

    async def tick(self):
        while True:
            await asyncio.sleep(0.2)
            try:
                brain, now = self.brain, time.monotonic()
                self.settle_pending()
                if self.speak_asked_at and not brain.bot_speaking and now - self.speak_asked_at > 12:
                    self.speak_asked_at = None
                    brain.bot_stopped(False)
                await self.run(brain.tick())
                self.word_notes(brain)
                if (self.live_wanted() and not self.paused and brain.snapshot and now >= self.live_retry_at
                        and (self.live is None or self.live_key != brain.key or not self.live.is_open)
                        and (self.live_opening is None or self.live_opening.done())):
                    self.spawn(self.probe())  # the conversation is open before the first word is said
                for other in list(self.talk.brains.values()):
                    if other is not brain:
                        # a chat the owner has left still sends what was waiting, on the owner's speech in this one
                        other.floor_from(brain)
                        await self.run(self.talk.outputs_of(other, other.gate_tick()))
                    while other.metrics:
                        name, numbers = other.metrics.pop(0)
                        times("gate_" + name, **numbers)
                if not self.speak_asked_at and not self.paused and not self.hung_up and not self.stepped_down:
                    text = brain.next_to_say()
                    if text:
                        times("speaks_up", chars=len(text))
                        await self.say(text)
                if self.bridge and (self.keeping is None or self.keeping.done()):
                    self.keeping = asyncio.ensure_future(self.keepers.setdefault(brain.key, LineKeeper()).flush(self.bridge, brain))
                panel = json.dumps({**brain.panel(), "mode": self.flags.mode}, ensure_ascii=False)
                if panel != self.panel_sent:
                    self.panel_sent = panel
                    await self.message({"type": "panel", **json.loads(panel)})
                self.save()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("tick")


class FastCommands(FrameProcessor):
    """Between speech to text and the turn detector: tells the layer what each segment said, and when the owner speaks again."""

    def __init__(self, layer: VoiceLayer, **kwargs):
        super().__init__(**kwargs)
        self.layer = layer

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, VADUserStartedSpeakingFrame):
            self.layer.speaking_now = True
            self.layer.fast_cancel()
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            self.layer.speaking_now = False
        elif isinstance(frame, TranscriptionFrame):
            self.layer.command_seen(frame.text)
        await self.push_frame(frame, direction)


class SpokenWords(FrameProcessor):
    """Tells the brain which words the voice has been given, so a question counts as asked only once it has all played."""

    def __init__(self, layer: VoiceLayer, **kwargs):
        super().__init__(**kwargs)
        self.layer = layer

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, TTSTextFrame):
            self.layer.brain.tts_text(frame.text)
        await self.push_frame(frame, direction)


def speech_services(choice: dict):
    if ARGS.mock_speech:
        from mock_speech import MockTTSService

        return None, MockTTSService()
    return services.stt_service(choice), services.tts_service(choice, times)


async def leave(old: dict, kind: str):
    """Ends a call that another one took over, once it has said what it has to say."""
    try:
        await old["layer"].hand_over(kind)
    finally:
        for stop in (old["worker"].cancel, old["connection"].disconnect):
            try:
                await stop()
            except Exception:
                pass


async def run_call(connection: SmallWebRTCConnection, thread: str, choice: dict, bridge=None, paused: bool = False, person: str = "default",
                   microphone: str = "", owner: bool = False, device: str = ""):
    voice_history.owner_call = owner
    old = dict(ACTIVE)  # one call at a time: a new one ends the earlier one before loading anything
    ACTIVE.clear()
    if old:
        kind = takeover_kind(old.get("device", ""), device)
        times("takeover", kind=kind)
        old["layer"].step_down()
        if kind == "other-device":
            # Said over the old connection while the new call starts: the new one does not wait for it.
            task = asyncio.create_task(leave(old, kind))
            LEAVING.add(task)
            task.add_done_callback(LEAVING.discard)
        else:
            await leave(old, kind)
        gc.collect()
    noise = None
    vad = None
    flags = services.Flags(choice)
    if not ARGS.mock_speech:
        noise, vad = services.noise(choice), services.vad(choice, flags)
    transport = SmallWebRTCTransport(webrtc_connection=connection, params=TransportParams(
        audio_in_enabled=True, audio_out_enabled=True, audio_in_filter=noise))
    stt, tts = speech_services(choice)
    context = LLMContext()
    # Turns as chosen; the default is Pipecat's own. No other stages.
    # In button mode a turn lasts as long as the button is down, so the aggregator's own turn timer must not end it.
    user, assistant = LLMContextAggregatorPair(context, user_params=LLMUserAggregatorParams(
        vad_analyzer=vad, user_turn_strategies=services.strategies(choice, flags),
        user_turn_strategies_params=services.TURN_PARAMS,
        **({"user_turn_stop_timeout": 3600.0} if flags.button else {})))
    # While the owner's press is the turn (Listen and Done, or a manual turn in Normal) the aggregator's own turn timer must not end it.
    flags.on_active = lambda active: setattr(user._user_turn_controller, "_user_turn_stop_timeout", 3600.0 if active else 5.0)
    if stt is not None:
        flags.button_stop.busy = lambda: stt.busy() or stt.emitted > flags.button_stop.received
        stt.gate = lambda: not flags.active or flags.button_stop.open  # words count only while a press is open, when presses are the turns
    layer = VoiceLayer(thread, model=choice["llm"], bridge=bridge, paused=paused, flags=flags, stt=stt)
    layer.speech = (services.label("stt", choice.get("stt")), services.label("tts", choice.get("tts")))
    clock = layer.clock
    flags.gate = gate = speaking.SoundGate(flags, times)
    flags.log = times
    flags.replying = lambda: layer.pending is not None and not layer.pending[0].done()
    flags.asking = lambda: layer.brain.expects_answer()
    flags.on_nothing = layer.nothing_said
    if stt is not None and hasattr(stt, "on_nothing"):
        async def on_nothing():
            if flags.active:
                return
            if gate.paused_at is not None:
                gate.resume()  # a cough over the voice
                layer.nothing_said()
            if flags.no_words:
                await flags.no_words()
        stt.on_nothing = on_nothing
    flags.button_stop.on_closed = getattr(stt, "hear", None)
    if stt is not None and hasattr(stt, "turn_opened"):
        # Item 355: in a turn the owner opens and closes, other voices are taken out of the sound before it becomes text.
        stt.own_open = lambda: flags.active and flags.button_stop.open
        if own_words.available():
            aside = lambda: services.noise_aside(noise, flags.active and stt.own is not None)
            told = flags.on_active
            flags.on_active = lambda active: (told(active), aside())
            layer.only_you = own_words.Switch(
                stt, lambda mic: own_words.for_call(ARGS.data, person, times, layer.message, mic), aside, layer.message, microphone)
            if choice.get("ownVoice") == "on":
                await layer.only_you.set(True)
    stages = [transport.input(), Tap("mic", clock), stt, Tap("stt", clock), FastCommands(layer), user, Tap("turns", clock), layer, tts,
              Tap("tts", clock), gate, SpokenWords(layer), transport.output(), Tap("out", clock), assistant]
    # A call never ends for being quiet: a task may take longer than Pipecat's 5 minute default.
    worker = PipelineWorker(Pipeline([s for s in stages if s is not None]),
                            params=PipelineParams(enable_metrics=False),
                            idle_timeout_secs=None, cancel_on_idle_timeout=False)

    @worker.event_handler("on_pipeline_error")
    async def on_pipeline_error(worker, frame):
        times("error", where=str(getattr(frame, "processor", ""))[:40], kind=type(getattr(frame, "exception", None)).__name__,
              about=str(frame.error).split(":")[0][:60])
        if "STT" in str(getattr(frame, "processor", "")):
            layer.hearing_failed()

    @worker.rtvi.event_handler("on_client_message")
    async def on_client_message(rtvi, message):
        data = message.data if isinstance(message.data, dict) else {}
        await layer.client(message.type, data)

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport, client):
        layer.close()
        times("call_ended")
        if ACTIVE.get("worker") is worker:
            ACTIVE.clear()
        await worker.cancel()

    ACTIVE.update(worker=worker, connection=connection, layer=layer, person=person, device=device)
    times("call_started", **{k: choice[k] for k in ("stt", "tts", "llm", "turn", "vad", "interrupt", "noise", "input", "noisy")})
    runner = WorkerRunner(handle_sigint=False)
    await runner.add_workers(worker)
    watcher = asyncio.create_task(watch(clock, connection.pc))
    stalls = asyncio.create_task(stall_watch())
    card.priority(True)  # the voice goes before the PC's other work while a call is open
    try:
        await runner.run()
    finally:
        watcher.cancel()
        stalls.cancel()
        if ACTIVE.get("layer") in (None, layer):
            card.priority(False)
        if layer.only_you:
            layer.only_you.shut()
        gc.collect()


async def stall_watch():
    """Numbers only: when the voice service did not get its turn for a quarter of a second or more (the whole call stops with it), how long."""
    last = time.monotonic()
    while True:
        await asyncio.sleep(0.05)
        now = time.monotonic()
        late, last = now - last - 0.05, now
        if late > 0.25:
            times("loop_stall", ms=round(late * 1000))


def forget_voice(person: str):
    """The owner deleted their sample or recorded a new one: a running call of theirs forgets the old one at once."""
    layer = ACTIVE.get("layer")
    if layer is not None and ACTIVE.get("person") == person and layer.only_you:
        layer.only_you.forget()


def make_app():
    from fastapi import FastAPI, HTTPException, Request
    from fastapi.responses import JSONResponse, Response
    from pipecat.transports.smallwebrtc.request_handler import IceCandidate

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    handler = SmallWebRTCRequestHandler()
    running: set = set()
    origins = {o for o in (os.environ.get("VOICE_ORIGINS") or "").split(",") if o}

    def cors(request: Request) -> dict:
        origin = request.headers.get("origin")
        return {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type, x-voice-microphone",
                "Access-Control-Allow-Methods": "POST, PATCH, GET, OPTIONS", "Vary": "Origin"} if origin in origins else {}

    def check_origin(request: Request):
        # Another web page in the browser must not be able to open a call: the origin must be ours.
        origin = request.headers.get("origin")
        if origin is not None and origin not in origins:
            raise HTTPException(403, "origin")

    @app.options("/orca-voice/api/offer")
    async def preflight(request: Request):
        check_origin(request)
        return JSONResponse({}, headers=cors(request))

    @app.post("/orca-voice/api/offer")
    async def offer(request: Request):
        check_origin(request)
        if not (request.headers.get("content-type") or "").startswith("application/json"):
            raise HTTPException(415, "json only")
        body = await request.json()
        if ACTIVE and not route_allows(request.headers):
            times("takeover", kind="refused-not-the-route")
            raise HTTPException(409, "a call is open")
        requested = body.get("requestData") or body.get("request_data") or {}
        device = str(requested.get("device") or "")[:64]
        thread = str(requested.get("chat") or requested.get("threadKey") or "")[:200]
        choice = services.choose(requested.get("settings"))
        person = own_voice.person_key(request.headers.get("x-voice-person"))
        microphone = own_voice.microphone_key(requested.get("microphone"))
        owner = request.headers.get("x-voice-owner") == "1"   # set by the route only for the owner's own sign-in, never by a page
        pc = requested.get("bridge") == "pc"
        paused = requested.get("paused") is True  # a call that comes back after a drop during a pause is still paused
        # With the computer's chat bridge an empty chat means the default one (the assistant, else the owner's main Home chat).
        if not thread and not pc:
            raise HTTPException(400, "no chat")

        # The page says who reads the chats: "pc" (this computer's bridge) or "page" (the open page, as before).
        bridge = None
        if requested.get("bridge") == "pc":
            if not bridge_client.configured():
                raise HTTPException(503, "no chat bridge")
            bridge = bridge_client.PcBridge()
            try:
                first = await bridge.open(thread, str(requested.get("title") or "")[:120])
                thread = first.get("current") or thread
            except bridge_client.BridgeError as error:
                raise HTTPException(404 if error.status == 404 else 503, "chat bridge")
            except Exception:
                raise HTTPException(503, "chat bridge")

        async def start(connection):
            task = asyncio.create_task(run_call(connection, thread, choice, bridge, paused, person, microphone, owner, device))
            running.add(task)
            task.add_done_callback(running.discard)

        answer = await handler.handle_web_request(
            SmallWebRTCRequest(sdp=body["sdp"], type=body["type"], pc_id=body.get("pc_id"), restart_pc=body.get("restart_pc")), start)
        # The talk's name, for ending it: the peer connection's id.
        return JSONResponse({**answer, "callId": answer.get("pc_id")}, headers=cors(request))

    @app.options("/orca-voice/api/end")
    @app.options("/orca-voice/api/chats")
    async def preflight_more(request: Request):
        check_origin(request)
        return JSONResponse({}, headers=cors(request))

    @app.patch("/orca-voice/api/offer")
    async def candidates(request: Request):
        # A native client sends its connection candidates after the offer, one request each.
        check_origin(request)
        body = await request.json()
        try:
            patch = SmallWebRTCPatchRequest(pc_id=str(body["pc_id"]), candidates=[
                IceCandidate(candidate=c.get("candidate", ""), sdp_mid=c.get("sdp_mid", ""),
                             sdp_mline_index=int(c.get("sdp_mline_index", 0))) for c in body.get("candidates", [])[:40]])
        except (KeyError, TypeError, ValueError):
            raise HTTPException(400, "candidates")
        await handler.handle_patch_request(patch)
        return JSONResponse({"status": "success"}, headers=cors(request))

    @app.post("/orca-voice/api/end")
    async def end(request: Request):
        check_origin(request)
        if ACTIVE and not route_allows(request.headers):
            raise HTTPException(409, "a call is open")
        body = await request.json()
        layer, connection = ACTIVE.get("layer"), ACTIVE.get("connection")
        if layer and connection and (body.get("all") is True or str(body.get("callId") or "") == str(getattr(connection, "pc_id", ""))):
            await layer.end_by_owner()
            layer.close()
            await ACTIVE["worker"].cancel()
            ACTIVE.clear()
        return Response(status_code=204, headers=cors(request))

    @app.get("/orca-voice/api/chats")
    async def chat_list(request: Request):
        check_origin(request)
        layer = ACTIVE.get("layer")
        talk = layer.talk if layer else None
        directory, current = (talk.directory, talk.thread) if talk else ([], None)
        if not talk and bridge_client.configured():
            # No talk yet: the computer's bridge reads the list once, for a screen that shows it before the owner talks.
            try:
                listed = await bridge_client.PcBridge().list()
                directory, current = listed["chats"], listed["current"]
            except Exception:
                directory, current = [], None
        # Titles and states only.
        chats = [{k: c.get(k) for k in ("key", "label", "title", "kind", "number", "name", "main", "state")} for c in directory]
        return JSONResponse({"chats": chats, "current": current}, headers=cors(request))

    @app.get("/orca-voice/api/options")
    async def options(request: Request):
        check_origin(request)
        return JSONResponse(services.options(), headers=cors(request))

    own_voice.add_routes(app, ARGS.data, check_origin, cors, times, changed=forget_voice)  # item 350

    @app.get("/orca-voice/api/health")
    async def health(request: Request):
        return JSONResponse({"ok": True, "call": bool(ACTIVE), "mockSpeech": ARGS.mock_speech}, headers=cors(request))

    if ARGS.mock_speech:
        # Fake speech for tests. Not under /orca-voice, so the Dev connector never reaches it.
        @app.post("/test/say")
        async def say(request: Request):
            check_origin(request)
            body = await request.json()
            layer = ACTIVE.get("layer")
            if not layer:
                raise HTTPException(409, "no call")
            layer.spawn(layer.test_say(str(body.get("text") or ""), float(body.get("seconds") or 0.6)))
            return {"ok": True}

    return app


def main():
    global ARGS
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1", choices=["127.0.0.1"])
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--data", required=True)
    parser.add_argument("--mock-speech", action="store_true")
    parser.add_argument("--keep-calls", action="store_true")
    parser.add_argument("--stop-file")
    ARGS = parser.parse_args()
    logger.remove()
    logger.add(sys.stderr, level="WARNING")  # Pipecat logs words at DEBUG and INFO
    import uvicorn

    if not ARGS.mock_speech and services.KOKORO:
        card.start(services.KOKORO, log=times)  # stays loaded and warm; until it is ready the processor speaks
    app = make_app()
    server = uvicorn.Server(uvicorn.Config(app, host=ARGS.host, port=ARGS.port, log_level="warning"))

    async def serve():
        async def watch():
            while not (ARGS.stop_file and os.path.exists(ARGS.stop_file)):
                await asyncio.sleep(1)
            if ACTIVE:
                ACTIVE["layer"].close()
                await ACTIVE["worker"].cancel()
            server.should_exit = True

        watcher = asyncio.create_task(watch())
        await server.serve()
        watcher.cancel()

    asyncio.run(serve())


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    main()
