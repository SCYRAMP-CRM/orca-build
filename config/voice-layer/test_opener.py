"""Item 357, part 3: the made-ready "Okay." for a clear order when the model is slow.
python -B -m unittest test_opener   (needs the voice environment's Python: it uses bot.py; no sound, no network)"""

import os
import unittest

import bot
import one_voice
from brain import Brain
from test_live_in_bot import FakeLive, Reset, go, layer

LINE = '\n{marker} {{"name":"start_work","input":{{"title":"the building","text":"Make a G plus 22 building."}}}}\n'


class Wanted(unittest.TestCase):
    def test_clear_orders_get_it(self):
        for said in ("Make a G plus 22 building", "Make a G plus 22 building.", "Also make a feasibility report for a housing project",
                     "Please add a cost table", "Can you make the report shorter?", "Stop the packing list", "Drop it", "Make it G plus 25 instead",
                     "No wait, use two acres, not one", "And put a garden on the roof"):
            self.assertTrue(one_voice.wants_opener(said), said)

    def test_questions_risky_and_doubtful_sentences_do_not(self):
        for said in ("Who is Narendra Modi?", "How far is the building?", "What is seventeen times six", "Is the report done yet?",
                     "Delete the old drafts", "Send the report to Ravi", "Hmm, that's nice.", "Yes", "Make a report for"):
            self.assertFalse(one_voice.wants_opener(said, looks_whole=not said.endswith("for")), said)
        self.assertFalse(one_voice.wants_opener("Make a report", looks_whole=False))


class AfterIt(unittest.TestCase):
    def test_the_model_does_not_begin_with_got_it_or_okay_a_second_time(self):
        for words, wanted in (("Got it, the feasibility report.", "I'm on the feasibility report."),
                              ("Right, twenty-five floors for the building.", "Twenty-five floors for the building."),
                              ("Okay, I'll stop the report.", "I'll stop the report."),
                              ("Sure, a roof garden.", "A roof garden."),
                              ("Got it.", ""),
                              ("I'm changing the building to G plus 25.", "I'm changing the building to G plus 25.")):
            self.assertEqual(one_voice.after_opener(words), wanted, words)

    def test_the_acknowledgement_made_by_the_app_after_it(self):
        new = [{"kind": "new", "title": "the G plus 22 building"}]
        change = [{"kind": "change", "title": "the building"}]
        stop = [{"kind": "stop", "title": "the packing list"}]
        self.assertEqual(one_voice.understood(new, True), "I'm on the G plus 22 building.")
        self.assertEqual(one_voice.understood(change, True), "I'm changing the building.")
        self.assertEqual(one_voice.understood(stop, True), "I'm stopping the packing list.")
        self.assertEqual(one_voice.understood(new), "Got it, the G plus 22 building.")      # as before when "Okay." was not said


class InTheBrain(unittest.TestCase):
    def brain(self):
        b = Brain()
        b.key = "h:1"
        b.on_state({"title": "x", "runs": [], "approvals": [], "questions": [], "recent": [], "lastReply": ""})
        return b

    def test_the_app_says_i_am_on_it_after_okay_and_okay_is_the_start_of_that_line(self):
        b = self.brain()
        b.on_user_turn("Make a G plus 22 building", 0.0)
        b.opener_said = True
        out = b.on_reply("", [{"name": "start_work", "input": {"title": "the building", "text": "Make a G plus 22 building."}}], "Make a G plus 22 building")
        self.assertEqual([o[1] for o in out if o[0] == "say"], ["I'm on the building."])
        voice = [l["text"] for l in b.lines if l["who"] == "voice"]
        self.assertEqual(voice, ["Okay. I'm on the building."])                      # not a line of its own

    def test_okay_with_no_line_behind_it_is_no_claim(self):
        b = self.brain()
        b.on_user_turn("Make a floor list for the tower", 0.0)
        b.opener_said = True
        b.on_reply("", [], "Make a floor list for the tower")                        # the model gave no line and no words
        self.assertIsNotNone(b.held)                                                  # the owner's own words wait to go as the job
        self.assertEqual(b.held["text"], "Make a floor list for the tower")
        c = self.brain()
        c.on_user_turn("Stop the packing list", 0.0)
        c.opener_said = True
        out = c.on_reply("", [], "Stop the packing list")
        self.assertIn(one_voice.NOT_STARTED, [o[1] for o in out if o[0] == "say"])
        self.assertIsNone(c.held)

    def test_a_new_thought_starts_without_okay_said(self):
        b = self.brain()
        b.on_user_turn("Make a report", 0.0)
        b.opener_said = True
        b.on_reply("Sure.", [], "Make a report")
        b.open_lines.clear()
        b.on_user_turn("What time is it", 5.0)
        self.assertFalse(b.opener_said)


class InTheCall(Reset):
    def setUp(self):
        super().setUp()
        self.keep_secs = (bot.OPENER_SECS, bot.SLOW_MOMENT_SECS, bot.OPENER_MOMENT_SECS)
        bot.OPENER_SECS, bot.SLOW_MOMENT_SECS, bot.OPENER_MOMENT_SECS = 0.25, 0.4, 0.9
        os.environ.pop("VOICE_OPENER", None)

    def tearDown(self):
        bot.OPENER_SECS, bot.SLOW_MOMENT_SECS, bot.OPENER_MOMENT_SECS = self.keep_secs
        os.environ.pop("VOICE_OPENER", None)
        super().tearDown()

    def run_reply(self, said, delay, script=None, first_reply=None):
        made, out = layer()
        made.brain.speech_end_at = made.brain.now()
        FakeLive.delays = [delay]
        FakeLive.script = [(script or "Got it, the building.") + LINE.format(marker=made.marker)]
        go(made.reply(said, made.generation, made.brain))
        return made, [f[len("LLMTextFrame:"):] for f in out["frames"] if f.startswith("LLMTextFrame:")]

    def test_a_slow_model_gets_okay_first_and_then_no_second_got_it(self):
        made, spoken = self.run_reply("Make a G plus 22 building", 0.7)
        self.assertEqual(spoken[0], "Okay.")
        self.assertNotIn("Got it", " ".join(spoken))
        self.assertIn("I'm on the building.", " ".join(spoken))
        self.assertEqual(spoken.count("One moment."), 0)            # not within 4 s of "Okay."

    def test_a_quick_model_gets_no_okay(self):
        made, spoken = self.run_reply("Make a G plus 22 building", 0.0)
        self.assertNotIn("Okay.", spoken)
        self.assertIn("Got it, the building.", " ".join(spoken))

    def test_no_okay_for_a_question_a_risky_or_a_doubtful_sentence_or_when_it_is_off(self):
        for said in ("Who is Narendra Modi?", "Delete the old drafts", "Make a report for"):
            made, spoken = self.run_reply(said, 0.7)
            self.assertNotIn("Okay.", spoken, said)
        os.environ["VOICE_OPENER"] = "0"
        made, spoken = self.run_reply("Make a G plus 22 building", 0.7)
        self.assertNotIn("Okay.", spoken)

    def test_okay_is_not_said_a_second_time_for_the_same_thought(self):
        made, out = layer()
        made.brain.speech_end_at = made.brain.now()
        FakeLive.delays = [0.7, 0.7]
        FakeLive.script = ["Got it, the building." + LINE.format(marker=made.marker)]

        async def both():
            await made.reply("Make a G plus 22 building", made.generation, made.brain)
            made.brain.speech_end_at = made.brain.now()
            await made.reply("Make a G plus 22 building for the plot", made.generation, made.brain)

        go(both())
        spoken = [f for f in out["frames"] if f == "LLMTextFrame:Okay."]
        self.assertEqual(len(spoken), 1)

    def test_an_okay_that_was_not_really_said_leaves_no_mark(self):
        made, out = layer()
        made.brain.speech_end_at = made.brain.now()
        FakeLive.delays = [0.7]
        FakeLive.script = ["Got it, the building." + LINE.format(marker=made.marker)]
        made.paused = True                                        # speak() returns early: nothing is said
        go(made.reply("Make a G plus 22 building", made.generation, made.brain))
        self.assertFalse(made.brain.opener_said)
        self.assertIsNone(getattr(made, "opened_for", None))
        self.assertFalse(any(l["text"].startswith("Okay.") for l in made.brain.lines))

    def test_a_first_word_that_comes_at_almost_the_same_moment_is_not_preceded_by_a_second_got_it(self):
        for delay in (0.03, 0.05, 0.07, 0.1):
            made, spoken = self.run_reply("Make a G plus 22 building", delay)
            text = " ".join(spoken)
            self.assertLessEqual(text.count("Got it"), 1, (delay, spoken))
            self.assertFalse("Okay." in spoken and "Got it" in text, (delay, spoken))

    def test_one_moment_follows_okay_only_after_four_seconds(self):
        made, spoken = self.run_reply("Make a G plus 22 building", 1.4)      # past OPENER_MOMENT_SECS (0.9 here)
        self.assertEqual(spoken[:2], ["Okay.", "One moment."])


class Claims(Reset):
    def two_jobs(self):
        made, out = layer()
        b = made.brain
        for n, title in ((1, "the building"), (2, "the packing list")):
            b.tasks.append({"n": n, "id": f"m{n}", "text": title, "title": title, "state": "running", "at": 1.0, "told": False, "run_id": f"r{n}"})
        return made, out

    def spoken(self, out):
        return " ".join(f[len("LLMTextFrame:"):] for f in out["frames"] if f.startswith("LLMTextFrame:"))

    def test_dropped_it_is_not_said_before_it_is_true_when_the_stop_line_is_there(self):
        made, out = self.two_jobs()
        FakeLive.script = ['Dropped the packing list.\n%s {"name":"stop_work","input":{"job":2}}\n' % made.marker]
        go(made.reply("Never mind the packing list", made.generation, made.brain))
        self.assertNotIn("Dropped", self.spoken(out))
        import time
        time.sleep(1.4)                                           # the stop leaves the gate, and "I'm stopping ..." is said with it
        out["ran"].extend(made.brain.tick())
        says = [o[1] for o in out["ran"] if o[0] == "say"]
        self.assertIn("I'm stopping the packing list.", says)

    def test_dropped_it_with_no_line_is_not_said_at_all_and_the_owners_words_decide(self):
        made, out = self.two_jobs()
        FakeLive.script = ["Dropped it."]
        go(made.reply("Drop it", made.generation, made.brain))
        self.assertNotIn("Dropped", self.spoken(out))
        self.assertIn(one_voice.NOT_UNDERSTOOD, [o[1] for o in out["ran"] if o[0] == "say"])

    def test_a_truthful_past_tense_answer_to_a_question_is_said_at_once(self):
        made, out = self.two_jobs()
        FakeLive.script = ["I've stopped it. It finished a minute ago."]
        go(made.reply("Did you stop the packing list?", made.generation, made.brain))
        self.assertIn("I've stopped it.", self.spoken(out))
        self.assertEqual([o for o in out["ran"] if o[0] == "command"], [])

    def test_a_plain_answer_that_starts_with_changed_or_done_is_still_said(self):
        made, out = self.two_jobs()
        FakeLive.script = ["Changed my mind about nothing; the answer is four."]
        go(made.reply("What is two plus two", made.generation, made.brain))
        self.assertIn("answer is four", self.spoken(out))


class Sounded(unittest.IsolatedAsyncioTestCase):
    async def pieces(self, *frames):
        import voice_kokoro
        from pipecat.utils.text.base_text_aggregator import AggregationType
        ag, out, before_flush = voice_kokoro.FirstPieceSooner(aggregation_type=AggregationType.SENTENCE), [], []
        for frame in frames:
            async for piece in ag.aggregate(frame):
                out.append(piece.text)
            before_flush.append(list(out))
        last = await ag.flush()
        return before_flush, out + ([last.text] if last else [])

    async def test_a_made_ready_sentence_that_comes_by_itself_is_said_at_once_not_when_the_next_words_come(self):
        for word in ("Okay.", "One moment."):
            before, whole = await self.pieces(word)
            self.assertEqual(before[0], [word], word)                  # out of the aggregator with the very first frame

    async def test_the_answer_after_it_is_cut_as_before_and_nothing_is_said_twice(self):
        before, whole = await self.pieces("Okay.", "Got it, the building. ", "I will start now.")
        self.assertEqual(whole[0], "Okay.")
        self.assertEqual(" ".join(whole).split(), "Okay. Got it, the building. I will start now.".split())
        self.assertEqual(whole.count("Okay."), 1)

    async def test_the_same_words_inside_a_longer_text_lose_nothing(self):
        before, whole = await self.pieces("Okay. I will do that.")
        self.assertEqual(" ".join(whole).split(), "Okay. I will do that.".split())


if __name__ == "__main__":
    unittest.main()
