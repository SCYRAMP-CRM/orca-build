"""The five faults of the owner's call of 29 December (item 357), with made-up words and a stand-in for the model.
python -B -m unittest test_call_faults   (needs the voice environment's Python; no sound, no network)"""

import asyncio
import unittest

import bot
import hold
import live
import prompts
from haiku import ReplyRefused
from reply_parser import ReplyParser
from test_jobs import Chat, change, work
from test_live_in_bot import FakeLive, Reset, go, layer

NO_SERVICE = "The subscription service did not answer. Try again in a moment."
CANNOT = "I can't think right now"


def spoken(out):
    return [f[len("LLMTextFrame:"):] for f in out["frames"] if f.startswith("LLMTextFrame:")] + \
        [s[1] for s in out["said"] if isinstance(s, tuple) and s[0] == "say"]


def state():
    return {"title": "Flat renovation", "runs": [], "background": False, "jobs": [], "approvals": [], "questions": [], "recent": [], "lastReply": ""}


async def say_turn(made, text):
    """One sentence of the owner through the real path: heard, then the reply to its end."""
    made.brain.voice_started()
    made.brain.user_started()
    made.brain.voice_stopped(0.2)
    made.brain.user_stopped()
    await made.heard(text, 0.0)
    if made.pending:
        await asyncio.wait({made.pending[0]})


class CannotThink(Reset):
    """Fault 2: no new Claude session can be started."""

    def setUp(self):
        super().setUp()
        self.keep_stream = bot.haiku.stream

        async def refused(messages, kind="turn", model="haiku"):
            raise ReplyRefused(NO_SERVICE)
            yield ""

        bot.haiku.stream = refused

    def tearDown(self):
        bot.haiku.stream = self.keep_stream
        super().tearDown()

    def test_a_new_call_that_cannot_open_says_so_and_why_and_never_says_it_is_listening(self):
        made, out = layer()
        FakeLive.fail_open = ReplyRefused(NO_SERVICE)

        async def scenario():
            await made.client("state", state(), from_bridge=True)
            await asyncio.gather(*made.tasks)

        go(scenario())
        said = " ".join(spoken(out))
        self.assertNotIn("I'm listening.", said)
        self.assertIn(CANNOT, said)
        self.assertIn("The subscription service did not answer", said)
        self.assertTrue(any(CANNOT in l["text"] for l in made.brain.lines if l["who"] == "voice"))     # and it is in the list

    def test_after_forty_turns_with_cut_off_sentences_and_pauses_hello_is_answered_or_the_reason_is_said(self):
        made, out = layer()
        made.brain.snapshot = state()

        async def scenario():
            for i in range(42):
                if i % 7 == 3:                                   # a sentence cut off before its answer had a word
                    FakeLive.scripts = [[live.Interrupted]]
                    await say_turn(made, f"So the thing with the wall number {i} if we")
                elif i % 7 == 5:                                 # a pause: the reply is still being written when more comes
                    FakeLive.scripts = [[0.05, "Right."], ["Yes, both."]]
                    made.brain.voice_started()
                    await made.heard(f"The floor tiles number {i}", 0.0)
                    await say_turn(made, "and the wall tiles too")
                else:
                    FakeLive.scripts = [["Sure, that is noted."]]
                    await say_turn(made, f"Thought number {i} about the kitchen")
            for task in list(made.tasks):
                task.cancel()
            out["frames"].clear()
            FakeLive.scripts = [["Yes, I'm here."]]
            await say_turn(made, "Hello")
            first = list(spoken(out))
            out["frames"].clear()
            FakeLive.fail_turn = FakeLive.fail_open = ReplyRefused(NO_SERVICE)     # the session is lost and no new one starts
            await say_turn(made, "Hello, is there?")
            second = list(spoken(out))
            out["frames"].clear()
            made.live = None                                                        # the next try has to open one
            await say_turn(made, "Hello")
            return first, second, list(spoken(out))

        first, second, third = go(scenario())
        self.assertEqual(first, ["Yes, I'm here."])
        second, third = " ".join(second), " ".join(third)
        self.assertIn(CANNOT, second)
        self.assertIn("did not answer", second)                     # why, once
        self.assertEqual(third, bot.STILL_CANNOT)                   # still a plain answer, never a stock line
        self.assertNotIn("I'm listening", second + third)
        self.assertEqual(len([l for l in made.brain.lines if "can't think" in l["text"]]), 2)

    def test_when_it_can_think_again_it_says_so_by_itself(self):
        made, out = layer()
        FakeLive.fail_open = ReplyRefused(NO_SERVICE)

        async def scenario():
            await made.client("state", state(), from_bridge=True)
            await asyncio.gather(*made.tasks)
            FakeLive.fail_open, made.live_retry_at = None, 0.0
            await made.ensure_live()

        go(scenario())
        self.assertIn("I can think again now.", [q["text"] for q in made.brain.queue])

    def test_after_a_pause_it_does_not_say_it_is_listening_either(self):
        made, out = layer()
        FakeLive.fail_open = ReplyRefused(NO_SERVICE)

        async def scenario():
            made.brain.snapshot = state()
            await made.ensure_live()
            await made.call_command(bot.rules.PAUSE)
            out["said"].clear()
            out["ran"].clear()
            await made.call_command(bot.rules.RESUME)

        go(scenario())
        said = " ".join(o[1] for o in out["ran"] if o[0] == "say")
        self.assertIn(CANNOT, said)
        self.assertFalse(any("I'm listening" in l["text"] for l in made.brain.lines))

    def test_an_answer_that_cannot_be_had_says_why_and_is_in_the_list(self):
        made, out = layer()
        FakeLive.fail_turn = live.LiveError("connector said 500")
        go(made.reply("hello", made.generation, made.brain))
        self.assertIn(CANNOT, " ".join(spoken(out)))
        self.assertTrue(any(CANNOT in l["text"] for l in made.brain.lines))


class TheServersCause(Reset):
    """A made-up service: the server says why no session can start (voiceClaude.start "cause")."""

    def refusal(self, cause):
        return ReplyRefused("Words of the server.", cause)

    def test_each_cause_is_said_in_plain_words_and_never_covered(self):
        for cause, words in bot.CAUSE_WORDS.items():
            made, out = layer()
            FakeLive.fail_open = self.refusal(cause)

            async def scenario():
                await made.client("state", state(), from_bridge=True)
                await asyncio.gather(*made.tasks)

            go(scenario())
            self.assertEqual(spoken(out), [f"{CANNOT}. {words}"], cause)

    def test_it_is_said_once_tried_again_after_growing_pauses_and_working_again_is_said_once(self):
        made, out = layer()
        made.brain.snapshot = state()
        FakeLive.fail_open = self.refusal("subscriptionUnreachable")
        waits, notices = [], []

        async def scenario():
            for _ in range(6):
                made.live_retry_at = 0.0          # the pause is over
                before = bot.time.monotonic()
                await made.probe()
                waits.append(round(made.live_retry_at - before))
                notices.extend(q["text"] for q in made.brain.queue if q.get("text"))
                made.brain.queue.clear()          # it has been said
            FakeLive.fail_open = None
            made.live_retry_at = 0.0
            await made.probe()
            await made.probe()
            notices.extend(q["text"] for q in made.brain.queue if q.get("text"))

        go(scenario())
        self.assertEqual(waits, [5, 10, 20, 40, 60, 60])
        self.assertEqual(notices, [f"{CANNOT}. {bot.CAUSE_WORDS['subscriptionUnreachable']}", bot.THINK_AGAIN])

    def test_a_session_lost_in_the_call_is_opened_again_with_what_was_said_not_replaced(self):
        made, out = layer()
        made.brain.snapshot = state()

        async def scenario():
            await say_turn(made, "The kitchen comes first")
            FakeLive.fail_turn = self.refusal("subscriptionLimit")
            FakeLive.fail_open = self.refusal("subscriptionLimit")
            await say_turn(made, "Hello")
            await say_turn(made, "Hello, is there?")
            out["frames"].clear()
            FakeLive.fail_turn = FakeLive.fail_open = None
            made.live_retry_at = 0.0
            await made.probe()

        keep = bot.haiku.stream

        async def refused(messages, kind="turn", model="haiku"):
            raise self.refusal("subscriptionLimit")
            yield ""

        bot.haiku.stream = refused
        try:
            go(scenario())
        finally:
            bot.haiku.stream = keep
        said = [l["text"] for l in made.brain.lines if "can't think" in l["text"]]
        self.assertEqual(said, [f"{CANNOT}. {bot.CAUSE_WORDS['subscriptionLimit']}", bot.STILL_CANNOT])
        self.assertEqual(len(FakeLive.made), 1)                     # the same conversation, with what was said in it
        self.assertTrue(FakeLive.made[0].is_open)
        self.assertIn(bot.THINK_AGAIN, [q["text"] for q in made.brain.queue])


class EmptyUpdates(unittest.TestCase):
    """Fault 3: an unasked note says something real or is not said."""

    def notes(self, activity):
        c = Chat()
        c.start("make a floor list", "the floor list")
        c.jobs[0]["activity"] = activity
        c.state()
        c.wait(100)
        return [s for s in c.spoken_up() if "floor list" in s.lower()]

    def test_a_tool_name_or_a_command_is_never_read_out(self):
        for activity in ("Bash", "using Bash", "Bash: npm run test -- --bail", "PowerShell", "editing bot.py", "mcp__orca-control__list_items", ""):
            for said in self.notes(activity):
                self.assertNotRegex(said, r"(?i)bash|powershell|npm|bot\.py|mcp__|--", activity)

    def test_what_is_being_done_in_plain_words_is_said(self):
        said = self.notes("Checking the floor areas against the drawing")
        self.assertTrue(said)
        self.assertIn("checking the floor areas against the drawing", said[0].lower())


class TheRecord(Reset):
    """Fault 4: the model is told what was really sent, and an instruction line is not thrown away."""

    def test_an_instruction_line_written_after_the_words_on_the_same_line_is_carried_out(self):
        parser = ReplyParser("@act-0123456789abcdef")
        said = parser.push('I\'m adding that. @act-0123456789abcdef {"name":"change_work","input":{"job":1,"text":"add the sink"}}') + parser.end()
        self.assertEqual([a["name"] for a in parser.actions], ["change_work"])
        self.assertEqual(said.strip(), "I'm adding that.")

    def test_a_marker_that_is_not_ours_is_neither_said_nor_run(self):
        parser = ReplyParser("@act-0123456789abcdef")
        said = parser.push('Right. @act-ffff {"name":"stop_work","input":{}}') + parser.end()
        self.assertEqual(parser.actions, [])
        self.assertEqual(said.strip(), "Right.")

    def turns(self, scripts, texts):
        made, out = layer()
        made.brain.snapshot = state()

        async def scenario():
            for script, text in zip(scripts, texts):
                FakeLive.scripts = [[p.replace("MARK", made.marker) for p in script]]
                await say_turn(made, text)
                for _ in range(120):                      # the job leaves once the owner has been quiet
                    await made.run_gate()
                    if not made.brain.held:
                        break
                    await asyncio.sleep(0.05)

        async def run_gate():
            for o in made.brain.tick():
                if o[0] == "command" and o[1]["op"] == "send":
                    made.brain.on_command_result(o[1]["id"], True, "", "m-" + o[1]["id"])

        async def run(outputs):
            for o in outputs:
                if o[0] == "command" and o[1]["op"] == "send":
                    made.brain.on_command_result(o[1]["id"], True, "", "m-" + o[1]["id"])

        made.run_gate, made.run = run_gate, run
        go(scenario())
        return FakeLive.made[0].turns

    def test_the_next_turn_says_what_was_sent_and_to_which_job_and_when_nothing_was(self):
        turns = self.turns(
            [['Got it, the floor list.\nMARK {"name":"start_work","input":{"title":"the floor list","text":"make a floor list"}}\n'],
             ["I've already added the sink."],
             ["Yes."]],
            ["Make a floor list for the tower", "Please add the sink to it", "Did you add it?"])
        self.assertNotIn("Record from the app", turns[0])
        self.assertIn("Record from the app", turns[1])
        self.assertIn("the floor list", turns[1])
        self.assertIn("nothing was sent", turns[2])


class MissesThePoint(Reset):
    """Fault 1."""

    def test_an_answer_that_was_not_heard_does_not_take_back_what_was_said_before(self):
        self.assertNotIn("whole of what they said", live.NOTHING_LINE)

    def stock(self, said, reply):
        c = Chat()
        c.hear(said, reply)
        c.wait(4)
        return [s for s in c.says if "started" in s]

    def test_a_question_or_a_long_explanation_never_gets_the_not_started_line(self):
        self.assertEqual(self.stock("Did you get it?", "Got it, you want the kitchen first."), [])
        self.assertEqual(self.stock("The last contractor came late every day and changed his rate twice and left the site dirty so I want none of that "
                                    "this time round", "Got it, late arrivals, two rate changes and a dirty site are what went wrong."), [])

    def test_a_cut_off_sentence_is_called_cut_off(self):
        c = Chat()
        c.hear("Make a list of the", "Got it, the list.")
        self.assertTrue(any("cut off" in s for s in c.says), c.says)
        self.assertEqual(c.sends, [])

    def test_let_me_think_is_heard_at_once_and_is_not_taken_for_a_job(self):
        self.assertFalse(hold.begins_like_acknowledgement("Let me think. The kitchen comes first."))
        c = Chat()
        c.hear("Which should come first and why?", "Let me think. The kitchen, because your parents cook every day.")
        c.wait(5)
        self.assertEqual(c.sends, [])

    def test_the_instructions_say_how_to_answer_what_was_not_understood_or_not_known(self):
        text = " ".join(prompts.INSTRUCTIONS.split())
        for must in ("Did you get it", "in your own words", "Let me think", "say so once", "how you will find out", "Never say \"the material\""):
            self.assertIn(must, text)


class TheChatItself(unittest.TestCase):
    """Fault 5."""

    def test_the_instructions_say_that_the_main_chat_is_the_voice_itself(self):
        text = " ".join(prompts.INSTRUCTIONS.split())
        self.assertIn('"the main chat"', text)
        self.assertIn('Never say "your main chat"', text)


if __name__ == "__main__":
    unittest.main()
