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

import haiku
import hold
import own_voice
import own_words
import prompts
import reply_parser
import rules
import services
from brain import Brain
from talk import Talk
import bridge_client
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
HANGUP_GRACE_SECS = 1.0  # how long the page has to hang up by itself after "cut the call"; then this side ends the call, page or no page

def warm_key(state: str) -> str:
    """The chat's state without the seconds that tick by (they must not make a prepared reply useless)."""
    return re.sub(r"sent \d+ seconds ago", "sent N seconds ago", state)


ARGS = argparse.Namespace(mock_speech=False, keep_calls=False, data="data", port=0, host="127.0.0.1")
ACTIVE: dict = {}  # at most one call: {"worker", "connection", "layer"}
# What was waiting to leave when a call ended without it: chat key -> [{"text", "delivery", "at"}]. In memory only, said on return.
ORPHANS: dict[str, list] = {}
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


class VoiceLayer(FrameProcessor):
    """Sits where the language model would be. Turns what was said into replies and instructions."""

    def __init__(self, thread: str, model: str = "haiku", bridge=None, paused: bool = False, flags=None, stt=None, **kwargs):
        super().__init__(**kwargs)
        self.model = model  # the reply model of the voice: "haiku" or "codex"
        # What can change during the call (the noisy place) and how the owner talks (hands-free or the button), item 350.
        self.flags = flags or services.Flags({"interrupt": "on", "vad": "silero-default"})
        self.stt = stt
        self.only_you = None  # "Only your words" (item 355): own_words.Switch, where the service can do it
        self.button_down = False
        self.button_turn = False  # the turn being taken was opened by the owner's press: its request leaves at Done (hold.py)
        self.mode_sent = False
        # One brain per chat the talk has been in; only the current chat's brain speaks (talk.py).
        self.talk = Talk(thread, self.make_brain)
        # The PC chat bridge (chat_bridge.mjs), when this talk uses it: it reads and writes the chats, the page only follows.
        # Exactly one side carries out a command: with a bridge, commands never go to the page and its reports are ignored.
        self.bridge = bridge
        self.bridge_seq = 0
        self.turn_started: float | None = None
        self.warm: tuple | None = None  # (the chat's state as it was, the system text made from it) for the reply being prepared
        self.warm_at = 0.0
        self.reply_since: float | None = None
        self.generation = 0
        self.pending: tuple | None = None  # (reply still being written, the words it answers)
        self.interrupted = False
        self.tasks: set = set()
        self.panel_sent = ""
        self.saved: dict[str, str] = {}
        self.saved_at = 0.0
        self.speak_asked_at: float | None = None
        self.greeted = paused  # a call that comes back paused (item 352) is not greeted
        self.marker = reply_parser.new_marker()
        self.clock = Clock(times)
        # Item 352: paused = silent and deaf except to "resume listening", "cut the call" and "end the call". hung_up = the call is
        # being ended by voice: nothing more is said. The state belongs to the call, so it stays through moves between chats.
        self.paused = paused
        self.hung_up = False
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
        now = time.monotonic()
        brain = self.brain
        state = brain.state_text()
        key = warm_key(state)
        if now - self.warm_at < 4 or (self.warm and self.warm[0] == key and now - self.warm_at < 12):
            return
        messages = prompts.turn_messages(self.marker, state, brain.lines)
        self.warm, self.warm_at = (key, messages[0]["content"]), now
        times("prewarm")
        await haiku.prepare(messages)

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
        elif isinstance(frame, InterruptionFrame):
            self.interrupted = True
            self.generation += 1  # words still arriving from an older reply are not spoken
        elif isinstance(frame, BotStartedSpeakingFrame):
            if not brain.bot_speaking:
                times("voice_started", afterSayMs=self.clock.since(self.clock.said))
                self.interrupted, self.speak_asked_at = False, None
                brain.bot_started()
        elif isinstance(frame, BotStoppedSpeakingFrame):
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
        self.stash()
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
        if self.hung_up or (self.paused and not force):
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
                if report and report.get("snapshot"):
                    await self.client("state", report["snapshot"], from_bridge=True)
            except asyncio.CancelledError:
                raise
            except Exception as error:
                failures += 1
                if failures == 1:
                    logger.warning("chat bridge: {}", type(error).__name__)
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
        command = rules.call_command(text)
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
                await self.run(self.brain.resume())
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
            text = await asyncio.wait_for(haiku.complete(
                prompts.event_messages(item["kind"], item["title"], item["result"]), model=self.model),
                45 if self.model == "codex" else 25)
            text = text.split(reply_parser.PREFIX)[0]  # an event report never carries instructions
        except Exception as error:
            logger.warning("Haiku did not report: {}", type(error).__name__)
            text = None
        times("event_report", ms=round((time.monotonic() - started) * 1000))
        self.brain.item_ready(item, text)

    async def heard(self, text: str, started: float):
        # The sentence belongs to the chat that was open when the owner began to speak.
        brain = self.talk.brain_for_turn()
        self.generation += 1
        brain.words_arrived()   # its words are here: nothing is still being recognised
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
        times("heard", words=len(text.split()))
        dropped = False
        if rules.is_bare_stop(text):
            # "stop" also stops a request that has not left yet, being written or waiting in the gate
            dropped = bool(self.drop_pending()) | brain.drop_held()
        outputs = brain.on_user_turn(text, started)
        if outputs is not None:
            brain.reply_pending = False
            await self.run(self.talk.outputs_of(brain, brain.said_dropped(dropped, outputs)))
            return
        brain.reply_pending, self.reply_since = True, time.monotonic()
        # A pause can cut one sentence in two. A reply not yet finished, or a request still waiting in the gate, is
        # cancelled and one new reply answers all the words in order, so a request reaches the chat once, whole.
        # Button mode: Done ends a request, a new press is a new one: nothing is cancelled and nothing is joined.
        earlier = "" if brain.button else self.drop_pending()
        text = brain.join_with_waiting(earlier, text)
        self.pending = (self.spawn(self.reply(text, self.generation, brain)), text)

    def drop_pending(self) -> str:
        pending, self.pending = self.pending, None
        if not pending or pending[0].done():
            return ""
        pending[0].cancel()
        return pending[1]

    async def reply(self, utterance: str, generation: int, brain: Brain):
        parser = reply_parser.ReplyParser(self.marker)
        began, first, opened = time.monotonic(), None, False

        async def speak(words: str):
            nonlocal opened
            if not words or generation != self.generation or brain is not self.brain or self.paused or self.hung_up \
                    or brain.voice_must_wait():
                return  # an older reply, a pause, or the owner is speaking: nothing is said over them
            if not opened:
                opened, self.speak_asked_at = True, time.monotonic()
                self.clock.said = self.speak_asked_at
                times("reply_to_voice")
                await self.push_frame(LLMFullResponseStartFrame())
            await self.push_frame(LLMTextFrame(words))

        # "Checking that, I'll get back to you" is a promise that the request is on its way: it is not said before the request has left.
        # The words that begin like an acknowledgement are held until the reply is over: a reply that hands a request down drops them
        # (the voice says "Passing it on" at the moment the request leaves); any other reply says them after all.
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
                mode = "hold" if hold.begins_like_acknowledgement(head) else "speak"
                if mode == "speak":
                    held_words, out = "", held_words
                    return await speak(out)
            if final:
                return await release_held()

        async def release_held():
            nonlocal held_words
            words, held_words = held_words, ""
            if words and not any(a.get("name") == "send_to_agent" for a in parser.actions):
                await speak(words)
            elif words:
                parser.spoken = parser.spoken.replace(words, "").strip()

        try:
            state = brain.state_text()
            warm = self.warm[1] if self.warm and self.warm[0] == warm_key(state) and time.monotonic() - self.warm_at < 14 else None
            self.warm = None  # a prepared reply is used once
            async for piece in haiku.stream(prompts.turn_messages(self.marker, state, brain.lines, system=warm), model=self.model):
                first = first or time.monotonic()
                await hear(parser.push(piece))
            await hear(parser.end(), final=True)
        except haiku.ReplyRefused as error:
            logger.warning("Haiku refused: {}", error)
            await speak(f"{error} The talk cannot go on.")
        except Exception as error:
            logger.warning("Haiku did not answer: {}", type(error).__name__)
            await speak("Sorry, I couldn't get an answer just now.")
        self.pending = None  # from here the instructions are carried out
        if opened:
            await self.push_frame(LLMFullResponseEndFrame())
        times("reply", firstMs=round(((first or time.monotonic()) - began) * 1000), totalMs=round((time.monotonic() - began) * 1000),
              actions=len(parser.actions))
        brain.reply_pending = False
        brain.last_activity = time.monotonic()
        # A reply written for a chat the owner has since left still goes to that chat, and says nothing.
        await self.run(self.talk.outputs_of(brain, brain.on_reply(parser.spoken.strip(), parser.actions, utterance)))
        if brain.button:
            await self.run(self.talk.outputs_of(brain, brain.gate_tick()))  # Done was said: the request leaves now, not at the next tick
        if self.paused and brain.asked and brain.asked.get("kind") == "confirm":
            # A read-back that could not be said in a pause is not asked later: the instruction is not sent.
            brain.line("note", f"Not sent: {brain.asked['text']}")
            brain.asked = None

    async def client(self, kind: str, data: dict, from_bridge: bool = False):
        brain = self.brain
        if not self.mode_sent and not from_bridge:
            if self.only_you:
                await self.message({"type": "own_words", **self.only_you.state})
            self.mode_sent = True  # the page learns the way of taking turns as soon as it speaks to us, so a reconnect shows the truth
            await self.message({"type": "mode", "mode": self.flags.mode})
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
                if brain.reply_pending and not brain.user_speaking and self.reply_since and now - self.reply_since > 20:
                    brain.reply_pending = False  # nothing was heard after all
                if self.speak_asked_at and not brain.bot_speaking and now - self.speak_asked_at > 12:
                    self.speak_asked_at = None
                    brain.bot_stopped(False)
                await self.run(brain.tick())
                for other in list(self.talk.brains.values()):
                    if other is not brain:
                        # a chat the owner has left still sends what was waiting, on the owner's speech in this one
                        other.floor_from(brain)
                        await self.run(self.talk.outputs_of(other, other.gate_tick()))
                    while other.metrics:
                        name, numbers = other.metrics.pop(0)
                        times("gate_" + name, **numbers)
                if not self.speak_asked_at and not self.paused and not self.hung_up:
                    text = brain.next_to_say()
                    if text:
                        times("speaks_up", chars=len(text))
                        await self.say(text)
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
    return services.stt_service(choice), services.tts_service(choice)


async def run_call(connection: SmallWebRTCConnection, thread: str, choice: dict, bridge=None, paused: bool = False, person: str = "default",
                   microphone: str = ""):
    old = dict(ACTIVE)  # one call at a time: a new one ends the earlier one before loading anything
    ACTIVE.clear()
    if old:
        old["layer"].close()
        for stop in (old["worker"].cancel, old["connection"].disconnect):
            try:
                await stop()
            except Exception:
                pass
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
    clock = layer.clock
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
              Tap("tts", clock), SpokenWords(layer), transport.output(), Tap("out", clock), assistant]
    # A call never ends for being quiet: a task may take longer than Pipecat's 5 minute default.
    worker = PipelineWorker(Pipeline([s for s in stages if s is not None]),
                            params=PipelineParams(enable_metrics=False),
                            idle_timeout_secs=None, cancel_on_idle_timeout=False)

    @worker.event_handler("on_pipeline_error")
    async def on_pipeline_error(worker, frame):
        times("error", where=str(getattr(frame, "processor", ""))[:40], kind=type(getattr(frame, "exception", None)).__name__,
              about=str(frame.error).split(":")[0][:60])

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

    ACTIVE.update(worker=worker, connection=connection, layer=layer, person=person)
    times("call_started", **{k: choice[k] for k in ("stt", "tts", "llm", "turn", "vad", "interrupt", "noise", "input", "noisy")})
    runner = WorkerRunner(handle_sigint=False)
    await runner.add_workers(worker)
    watcher = asyncio.create_task(watch(clock, connection.pc))
    try:
        await runner.run()
    finally:
        watcher.cancel()
        if layer.only_you:
            layer.only_you.shut()
        gc.collect()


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
        requested = body.get("requestData") or body.get("request_data") or {}
        thread = str(requested.get("chat") or requested.get("threadKey") or "")[:200]
        choice = services.choose(requested.get("settings"))
        person = own_voice.person_key(request.headers.get("x-voice-person"))
        microphone = own_voice.microphone_key(requested.get("microphone"))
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
            task = asyncio.create_task(run_call(connection, thread, choice, bridge, paused, person, microphone))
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
