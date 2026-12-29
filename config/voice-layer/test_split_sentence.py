"""Item 357, part 3: one sentence heard as two utterances a moment apart (the owner's old complaint: a job lost because its sentence had a short
pause inside). However the first reply ends (cancelled, or cut by the session with Interrupted), the question that is answered holds all the
words and exactly one job reaches the chat; a reply that was cut with nothing after it is asked again; and "still being written" is never
said about a job that was not sent.
python -B -m unittest test_split_sentence   (voice environment's Python; no sound, no network)"""

import asyncio
import unittest

import bot
import live
from brain import Brain
from test_live_in_bot import FakeLive, Reset, layer

FIRST = "Write a one page note about saving water at home,"
SECOND = "in a file called water."
LINE = '\n{marker} {{"name":"start_work","input":{{"title":"the water note","text":"Write a one page note about saving water at home, in a file called water."}}}}\n'


class Split(Reset):
    def setUp(self):
        super().setUp()
        self.keep = getattr(bot, "RETRY_CUT_SECS", 3.0)
        bot.RETRY_CUT_SECS = 0.15

    def tearDown(self):
        bot.RETRY_CUT_SECS = self.keep
        super().tearDown()

    def run_case(self, gap, first_is_cut):
        made, out = layer()
        brain = made.brain
        FakeLive.delays = [0.2, 0.05]
        whole = "Got it, the water note." + LINE.format(marker=made.marker)
        FakeLive.scripts = [[live.Interrupted], [whole]] if first_is_cut else [["Got it."], [whole]]

        async def scenario():
            await made.heard(FIRST, 0.0)
            await asyncio.sleep(gap)
            await made.heard(SECOND, 0.0)
            for _ in range(90):                                   # long enough for the gate (2.2 s of quiet) to let the job leave
                await asyncio.sleep(0.04)
                out["ran"].extend(o for o in brain.tick())
        asyncio.run(scenario())
        return made, out, [t for c in FakeLive.made for t in c.turns]

    def check(self, gap, first_is_cut):
        FakeLive.made = []
        made, out, turns = self.run_case(gap, first_is_cut)
        last = turns[-1].replace("\n", " ") if turns else ""
        for part in (FIRST, SECOND):
            self.assertIn(part.rstrip(".,"), last, (gap, first_is_cut, turns))
        sends = [o[1] for o in out["ran"] if o[0] == "command" and o[1]["op"] == "send"]
        self.assertEqual(len(sends), 1, (gap, first_is_cut, sends))
        self.assertIn("water", sends[0]["text"])
        self.assertIn("file called water", sends[0]["text"])

    def test_every_gap_with_a_cancelled_first_reply(self):
        for gap in (0.02, 0.12, 0.5, 1.0):
            self.check(gap, False)

    def test_every_gap_when_the_session_cut_the_first_reply(self):
        for gap in (0.02, 0.12, 0.5, 1.0):
            self.check(gap, True)

    def test_a_reply_that_was_cut_with_nothing_after_it_is_asked_again(self):
        made, out = layer()
        FakeLive.made = []
        FakeLive.delays = [0.05, 0.05]
        FakeLive.scripts = [[live.Interrupted], ["Got it, the water note." + LINE.format(marker=made.marker)]]

        async def scenario():
            await made.heard(FIRST + " " + SECOND, 0.0)
            for _ in range(90):
                await asyncio.sleep(0.04)
                out["ran"].extend(o for o in made.brain.tick())
        asyncio.run(scenario())
        turns = [t for c in FakeLive.made for t in c.turns]
        self.assertEqual(len(turns), 2)
        self.assertEqual(len([o for o in out["ran"] if o[0] == "command" and o[1]["op"] == "send"]), 1)


class Corrections(Reset):
    def setUp(self):
        super().setUp()
        self.keep = (bot.RETRY_CUT_SECS, bot.CARRY_SECS, bot.RETRY_CUT_MAX_SECS)
        bot.RETRY_CUT_SECS, bot.RETRY_CUT_MAX_SECS = 0.15, 1.5

    def tearDown(self):
        bot.RETRY_CUT_SECS, bot.CARRY_SECS, bot.RETRY_CUT_MAX_SECS = self.keep
        super().tearDown()

    def test_a_long_second_half_still_has_the_first_one_in_front_of_it(self):
        import time
        bot.CARRY_SECS = 0.5
        made, out = layer()
        FakeLive.made = []
        FakeLive.delays = [0.05, 0.05]
        FakeLive.scripts = [[live.Interrupted], ["Got it, the water note." + LINE.format(marker=made.marker)]]

        async def scenario():
            began = time.monotonic()
            await made.heard(FIRST, began)
            await asyncio.sleep(0.9)                                     # the second half is spoken for longer than CARRY_SECS
            await made.heard(SECOND, began + 0.15)                       # it BEGAN 0.15 s after the first was asked
        asyncio.run(scenario())
        last = [t for c in FakeLive.made for t in c.turns][-1].replace("\n", " ")
        self.assertIn(FIRST.rstrip(","), last)
        self.assertIn("in a file called water", last)

    def test_a_cough_while_waiting_does_not_lose_the_job(self):
        made, out = layer()
        FakeLive.made = []
        FakeLive.delays = [0.05, 0.05]
        FakeLive.scripts = [[live.Interrupted], ["Got it, the water note." + LINE.format(marker=made.marker)]]

        async def scenario():
            await made.heard(FIRST + " " + SECOND, 0.0)
            await asyncio.sleep(0.1)
            made.brain.voice_started()                                   # a cough: speech detected at exactly the moment of the retry
            made.brain.user_started()
            await asyncio.sleep(0.4)
            made.brain.voice_stopped(0.0)
            made.brain.user_stopped()
            made.brain.words_arrived()                                   # nothing_said(): no words came
            for _ in range(60):
                await asyncio.sleep(0.04)
        asyncio.run(scenario())
        self.assertEqual(len([t for c in FakeLive.made for t in c.turns]), 2)          # asked again once the cough was over

    def test_a_cut_in_the_middle_of_an_answer_that_was_no_order_is_not_started_over(self):
        import time
        made, out = layer()
        FakeLive.made = []
        FakeLive.delays = [0.0]
        FakeLive.scripts = [["The capital of Canada is Ottawa, ", live.Interrupted]]

        async def scenario():
            made.unanswered = ("What is the capital of Canada", time.monotonic(), made.generation)
            await made.reply("What is the capital of Canada", made.generation, made.brain)
            self.assertIsNone(made.unanswered)                           # the owner heard part of it: nothing is carried or asked again
            await asyncio.sleep(0.6)
        asyncio.run(scenario())
        self.assertEqual(len([t for c in FakeLive.made for t in c.turns]), 1)

    def test_only_okay_spoken_and_cut_is_asked_again(self):
        made, out = layer()
        FakeLive.made = []
        FakeLive.delays = [0.0]
        FakeLive.scripts = [[live.Interrupted], ["Got it." + LINE.format(marker=made.marker)]]
        made.unanswered = ("Write a one page note about water", 0.0, made.generation)

        async def scenario():
            made.unanswered = ("Write a one page note about water", __import__("time").monotonic(), made.generation)
            await made.reply("Write a one page note about water", made.generation, made.brain)
            await asyncio.sleep(0.6)
        asyncio.run(scenario())
        self.assertEqual(len([t for c in FakeLive.made for t in c.turns]), 2)


class EmptyAnswer(Reset):
    WHOLE = "Also make a feasibility report for a housing project on a one acre plot"

    def spoken(self, out):
        return [f[len("LLMTextFrame:"):] for f in out["frames"] if f.startswith("LLMTextFrame:")]

    def setUp(self):
        super().setUp()
        FakeLive.made = []
        import os
        self.keep = (bot.SLOW_MOMENT_SECS, os.environ.get("VOICE_OPENER"))
        bot.SLOW_MOMENT_SECS = 30.0
        os.environ["VOICE_OPENER"] = "0"                              # no "Okay." and no "One moment." in these tests

    def tearDown(self):
        import os
        bot.SLOW_MOMENT_SECS = self.keep[0]
        if self.keep[1] is None:
            os.environ.pop("VOICE_OPENER", None)
        else:
            os.environ["VOICE_OPENER"] = self.keep[1]
        super().tearDown()

    def test_a_first_empty_answer_is_asked_again_with_the_same_message_and_gives_one_job_with_the_words_said_once(self):
        made, out = layer()
        FakeLive.delays = [0.0, 0.0]
        line = '\n{marker} {{"name":"start_work","input":{{"title":"the report","text":"Make a feasibility report for a housing project on a one acre plot."}}}}\n'
        FakeLive.scripts = [[], ["Got it, the report." + line.format(marker=made.marker)]]
        asyncio.run(made.reply(self.WHOLE, made.generation, made.brain))
        turns = [t for c in FakeLive.made for t in c.turns]
        self.assertEqual(len(turns), 2)
        self.assertEqual(turns[0], turns[1])                                        # the same message, not a new one
        self.assertEqual([w.strip() for w in self.spoken(out)], ["Got it, the report."])      # said once
        self.assertTrue(made.brain.held and "feasibility report" in made.brain.held["text"])         # one job, waiting in the gate
        self.assertEqual(len(made.brain.backlog), 0)

    def test_empty_twice_says_sorry_once_and_makes_no_job(self):
        made, out = layer()
        FakeLive.scripts = [[], []]
        asyncio.run(made.reply(self.WHOLE, made.generation, made.brain))
        self.assertEqual(self.spoken(out), ["Sorry, I couldn't get an answer just now."])
        self.assertEqual([l["text"] for l in made.brain.lines if l["who"] == "voice"], ["Sorry, I couldn't get an answer just now."])     # and it is in the list
        self.assertIsNone(made.brain.held)
        self.assertEqual(len([t for c in FakeLive.made for t in c.turns]), 2)

    def test_the_two_halves_with_the_first_answer_cut_and_the_joined_question_empty_once_give_one_job_with_the_whole_sentence(self):
        made, out = layer()
        FIRST_HALF, SECOND_HALF = "Also make a feasibility report for a housing project.", "on a one acre plot."
        line = '\n{marker} {{"name":"start_work","input":{{"title":"the report","text":"Also make a feasibility report for a housing project. on a one acre plot."}}}}\n'
        FakeLive.delays = [0.2, 0.0, 0.0]
        FakeLive.scripts = [[live.Interrupted], [], ["Got it, the report." + line.format(marker=made.marker)]]

        async def scenario():
            await made.heard(FIRST_HALF, 0.0)
            await asyncio.sleep(0.05)
            await made.heard(SECOND_HALF, 0.0)
            for _ in range(90):
                await asyncio.sleep(0.04)
                out["ran"].extend(made.brain.tick())
        asyncio.run(scenario())
        turns = [t for c in FakeLive.made for t in c.turns]
        last = turns[-1].replace("\n", " ")
        self.assertIn("feasibility report for a housing project", last)
        self.assertIn("on a one acre plot", last)
        sends = [o[1] for o in out["ran"] if o[0] == "command" and o[1]["op"] == "send"]
        self.assertEqual(len(sends), 1)
        self.assertIn("one acre plot", sends[0]["text"])

    def test_cut_during_the_second_try_says_nothing_and_the_words_are_carried_as_before(self):
        made, out = layer()
        FakeLive.delays = [0.0, 0.0]
        FakeLive.scripts = [[], [live.Interrupted]]

        async def scenario():
            import time
            made.unanswered = (self.WHOLE, time.monotonic(), made.generation)
            await made.reply(self.WHOLE, made.generation, made.brain)
        asyncio.run(scenario())
        self.assertEqual(self.spoken(out), [])
        self.assertIsNotNone(made.unanswered)                                     # not cleared: the next words are joined to them


class NotThere(unittest.TestCase):
    def brain(self):
        b = Brain()
        b.key = "h:1"
        b.on_state({"title": "x", "runs": [], "approvals": [], "questions": [], "recent": [], "lastReply": ""})
        return b

    def test_a_job_not_in_the_list_is_not_contradicted_aloud_only_logged_with_numbers(self):
        b = self.brain()
        b.on_user_turn("How is the tower plan going?", 0.0)
        out = b.on_reply("The tower plan is still being made.", [], "How is the tower plan going?")        # typed on screen: it may be true
        self.assertEqual([o for o in out if o[0] == "say"], [])
        self.assertIn(("claim_not_in_list", {"words": 2}), b.metrics)

    def test_the_state_the_model_reads_says_what_a_job_in_neither_list_is(self):
        text = self.brain().state_text()
        self.assertIn("in neither this list nor what the chat is doing", text)
        self.assertIn("never say that it is still being written", text)


if __name__ == "__main__":
    unittest.main()
