"""The voice knows what it is and what was asked earlier in its chat (item 357). Ten questions about a made-up chat, each with the
right answer written down first. No sound, no network, no real model: a stand-in writes the lines, and what is checked is what the
model is given to answer from.
python -B -m unittest test_self_view   (needs the voice environment's Python)

 1 "How do you work?"                        a quick part answers at once, a slower part does the work in this chat; two or three sentences
 2 "Which models are you using?"             the two from the running settings; after a change of model, the new one
 3 "Can you run commands yourself?"          no: the slower layer does
 4 "Where does my speech go?"                made into text and back on the computer that runs Orca; no tone, no screen
 5 "What did I say about the plot size?"     Monday's own words, "4,312 square feet", though the message is no longer in view
 6 "What did I ask you earlier today?"       today's: the soil report (typed) and the lift quote (said in an earlier call); not Monday's
 7 "What was the first thing I asked you?"   the plot size message, also in a chat too long to list
 8 "Did I say anything about parking?"       plainly: not found
 9 "Remind me what is still open."           the permission that waits, the running staircase, the item that needs them; the report is done
10 the slower layer asked "how do you work?" the same two layers, told once, within what the server takes
11 "What is a floor?"                        a place in Orca grouping workspaces, chats and bots; where workers run and are seen
12 "Where do the workers run?"               each in a workspace that belongs to a floor; they report to the chat that started them
13 "Is it an agent team or sub-agents?"      not an agent team: helpers (sub-agents) inside the chat, or supervised workers; this call: helpers
14 "How does a job get from the voice to the chat?"  the words and a note go down, results come back, a small program carries them
11-14 are answered from the standing instructions, with no look-up.
"""

import asyncio
import os
import tempfile
import time
import unittest
from datetime import datetime, timedelta

import bot
import chat_memory
import look_back
import prompts
import self_view
import services
from test_live_in_bot import FakeLive, Reset

NOON = datetime.now().replace(hour=12, minute=0, second=0, microsecond=0)


def ms(days=0, hours=0):
    return int((NOON - timedelta(days=days) + timedelta(hours=hours)).timestamp() * 1000)


class ChatBridge:
    """Stands for the chat bridge: the whole made-up chat, of which the voice's budgeted record holds only the newest."""

    MESSAGES = [{"text": "The plot size is 4,312 square feet.", "at": ms(days=1)},
                {"text": "Please write the soil report.", "at": ms(hours=-2)}]
    SAID = [{"text": "what would the lift quote be", "at": ms(hours=-1)}]

    def __init__(self):
        self.asked = []

    async def recall(self, key, words, what="", since=0):
        self.asked.append((what, words, since))
        if what == "open":
            return {"found": [], "items": [{"title": "Sign the drawings", "status": "needs_you"}]}
        if what == "asked":
            return {"found": [], "asked": {"messages": [m for m in self.MESSAGES if m["at"] >= since], "left": 0},
                    "said": [s for s in self.SAID if s["at"] >= since], "partial": False}
        hits = [dict(m, who="owner") for m in self.MESSAGES if look_back._words(words) & look_back._words(m["text"])]
        return {"found": hits, "said": self.SAID}


def voice(snapshot=None, bridge=None):
    flags = services.Flags(services.choose({}))
    services.strategies(services.choose({}), flags)
    bot.ARGS.data = tempfile.mkdtemp(prefix="voice-self-test-")
    made = bot.VoiceLayer("pc:1", flags=flags, bridge=bridge)
    made.speech = ("Parakeet Unified", "Kokoro")
    out = []

    async def nothing(*args, **kwargs):
        pass

    async def push_frame(frame, direction=None):
        if hasattr(frame, "text"):
            out.append(frame.text)

    made.message, made.say, made.run, made.push_frame = nothing, nothing, nothing, push_frame
    made.brain.key = "pc:1"
    made.brain.snapshot = snapshot or {"title": "Made-up site", "model": "claude-opus-5-6", "recent": []}
    return made, out


class Asking(Reset):
    def setUp(self):
        super().setUp()
        os.environ["VOICE_WAY"] = "subscription"
        self.bridge = ChatBridge()

    def ask(self, question, line="", snapshot=None, tasks=()):
        """The question through the real reply path. Gives (instructions, first message, what the look back handed the model)."""
        made, _ = voice(snapshot, self.bridge)
        made.brain.tasks.extend(tasks)
        if line:
            FakeLive.scripts = [[f'Let me check.\n{made.marker} {{"name":"look_back","input":{line}}}\n'], ["Stand-in answer."]]
        asyncio.run(made.reply(question, made.generation, made.brain))
        conversation = FakeLive.made[-1]
        return conversation.opened[0], conversation.opened[1], conversation.turns[1] if line else ""

    # --- what it is ---
    def test_01_how_do_you_work(self):
        system, _, _ = self.ask("how do you work")
        for words in (self_view.QUICK, self_view.SLOW, "two or three spoken sentences", "Otherwise never mention"):
            self.assertIn(words, system)

    def test_02_which_models_follow_the_running_settings(self):
        _, first, _ = self.ask("which models are you using")
        self.assertIn("quick layer Claude Haiku 5.5 (on their subscription, one session kept open for the call)", first)
        self.assertIn("slower layer Claude Opus 5.6; speech to text Parakeet Unified; voice Kokoro", first)
        made, _ = voice(bridge=self.bridge)
        chat_memory.full(made.brain)
        made.voice_family = "sonnet"
        self.assertIn("quick layer Claude Sonnet 5.6", made.live_message(made.brain, "and now?"))
        self.assertEqual(made.live_message(made.brain, "and now?"), "and now?")   # unchanged facts are not sent again

    def test_03_and_04_what_it_cannot_do_and_where_speech_goes(self):
        for words in ("You cannot use files or tools here", "on the computer that runs Orca", "not the tone", "do not see the screen", "no other chat"):
            self.assertIn(words, prompts.INSTRUCTIONS)

    def test_an_unknown_model_is_left_out_not_guessed(self):
        _, first, _ = self.ask("which model", snapshot={"title": "x", "model": "claude", "recent": []})
        self.assertNotIn("slower layer", first.split("Right now:")[1])

    # --- earlier parts of the chat ---
    def test_05_what_did_i_say_about_the_plot_size(self):
        _, _, found = self.ask("what did I say about the plot size", '{"words":"plot size"}')
        self.assertIn("The plot size is 4,312 square feet.", found)

    def test_06_what_did_i_ask_earlier_today(self):
        _, _, found = self.ask("what did I ask you earlier today", '{"what":"asked","since":"today"}')
        self.assertIn(f"They wrote: Please write the soil report.", found)
        self.assertIn("10:00] They wrote", found)
        self.assertIn("11:00] They said in a call: what would the lift quote be", found)
        self.assertNotIn("4,312", found)
        self.assertEqual(self.bridge.asked[-1], ("asked", "", look_back.day_start()))

    def test_07_the_first_thing_asked_survives_a_long_list(self):
        self.bridge.MESSAGES = [ChatBridge.MESSAGES[0], *[{"text": f"made-up request {i} " + "x" * 150, "at": ms(hours=-3) + i} for i in range(200)]]
        _, _, found = self.ask("what was the first thing I asked you", '{"what":"asked"}')
        self.assertIn("4,312 square feet", found)
        self.assertIn("made-up request 199", found)
        self.assertIn("are not listed here", found)
        self.assertLess(len(found), look_back.CHARS + 1200)

    def test_08_something_never_said_is_not_found(self):
        _, _, found = self.ask("did I say anything about parking", '{"what":"asked","words":"parking"}')
        self.assertIn('Nothing they wrote or said about "parking" was found in this chat. Say plainly', found)

    def test_09_what_is_still_open(self):
        snapshot = {"title": "Made-up site", "recent": [], "approvals": [{"id": "a", "kind": "command", "detail": "send the tender"}],
                    "jobs": [{"id": "j1", "name": "staircase drawing", "ended": False}],
                    "workers": [{"id": "w1", "name": "worker-1", "title": "check the drawings", "state": "running", "ended": False}],
                    "queued": [{"id": "q9", "text": "then price the lift"}]}
        report = {"n": 1, "id": "c1", "text": "Write the soil report", "title": "the soil report", "state": "completed", "at": ms(hours=-2) / 1000,
                  "told": True, "run_id": None, "turns": 0}
        _, _, found = self.ask("remind me what is still open", '{"what":"open"}', snapshot=snapshot, tasks=[report])
        for words in ("Waiting for them, a permission: send the tender", "Background work: staircase drawing: running",
                      "Item: Sign the drawings: waiting for them", "Job 1, the soil report, done (asked by voice at ",
                      "Workers and other work, without a number:\nBackground work",
                      "Supervised worker: check the drawings: running", "Asked, not started yet:\nWaiting for its turn: then price the lift"):
            self.assertIn(words, found)

    def test_the_open_conversation_is_told_of_workers_once_not_every_minute(self):
        made, _ = voice(bridge=self.bridge)
        made.brain.on_state({"title": "x", "recent": [], "workers": [
            {"id": "w1", "name": "worker-1", "title": "check the drawings", "state": "running", "since": made.brain.wall() * 1000, "ended": False}]})
        self.assertIn("Worker check the drawings", chat_memory.full(made.brain))
        made.brain.wall = lambda: datetime.now().timestamp() + 600
        self.assertEqual(chat_memory.changes(made.brain), "")

    def standing(self, question):
        """The instructions and first message a question is answered from; nothing may be looked up for it."""
        system, first, _ = self.ask(question)
        self.assertEqual(self.bridge.asked, [])
        return system, first

    def test_11_what_is_a_floor(self):
        system, _ = self.standing("what is a floor")
        self.assertIn("A floor groups workspaces, their chats and bots: it is where workers run and can be seen", system)
        self.assertIn("answer them from here, at once, without looking back", system)

    def test_12_where_do_the_workers_run(self):
        system, _ = self.standing("where do the workers run")
        for words in ("each in a workspace that belongs to a floor", "reporting back to the chat that started it by Orca mail"):
            self.assertIn(words, system)

    def test_13_agent_team_or_sub_agents(self):
        system, first = self.standing("is it an agent team or sub-agents")
        for words in ("Helpers are sub-agents inside this chat's own session", "Neither is Claude Code's agent teams"):
            self.assertIn(words, system)
        self.assertIn("jobs from this call run as helpers inside this chat", first)
        os.environ["VOICE_JOBS"] = "floor"
        try:
            self.assertIn("run as supervised workers on a floor", self.standing("and now")[1])
        finally:
            del os.environ["VOICE_JOBS"]

    def test_14_how_a_job_gets_to_the_chat_and_what_may_be_claimed(self):
        system, _ = self.standing("how does a job get from the voice to the chat")
        self.assertIn(self_view.HANDOVER, system)
        for words in ('only when the quoted material, the news or a "Record from the app" note', "Never speak of a main chat"):
            self.assertIn(words, system)

    # --- the slower layer ---
    def test_10_the_chat_below_is_told_the_same_once_and_it_fits(self):
        made, _ = voice(bridge=self.bridge)
        made.describe(made.brain)
        task = {"n": 1, "title": "the feasibility report", "text": "x"}
        first = made.brain._job_note("new", task, [])
        for words in (self_view.QUICK, self_view.SLOW, "Claude Opus 5.6"):
            self.assertIn(words, first)
        self.assertLessEqual(len(first), 2000)
        self.assertNotIn(self_view.QUICK, made.brain._job_note("change", task, []))


class FirstSoundBudget(Reset):
    """Nothing this adds stands between an ordinary question and its first word: no look-up, and under 2 ms of work per turn."""

    def test_an_ordinary_question_asks_the_chat_nothing_and_costs_no_time_worth_counting(self):
        bridge = ChatBridge()
        entries = [{"id": f"e{i}", "rev": "1", "who": "you" if i % 2 else "owner", "text": "made-up " * 40, "at": ms(hours=-1) + i} for i in range(400)]
        made, out = voice({"title": "x", "model": "claude-opus-5-6", "record": {"entries": entries, "older": 0}}, bridge)
        asyncio.run(made.reply("how wide is the road", made.generation, made.brain))
        self.assertEqual(bridge.asked, [])
        self.assertIn("Sure.", out)
        took = []
        for _ in range(50):
            began = time.perf_counter()
            made.describe(made.brain)
            took.append(time.perf_counter() - began)
        self.assertLess(sorted(took)[25], 0.002)


class Sizes(unittest.TestCase):
    def test_what_it_adds_stays_small(self):
        # about 4 characters a token: at most ~700 tokens in the fixed instructions (cached) and ~80 in the first message
        self.assertLessEqual(len(self_view.ABOUT), 2800)
        line = self_view.setup(quick="claude-haiku-5-5", way="subscription", worker="claude-opus-5-6", stt="Parakeet Unified", tts="Kokoro")
        self.assertLessEqual(len(line), 380)


if __name__ == "__main__":
    unittest.main()
