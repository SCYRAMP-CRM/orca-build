"""Item 357, part 3: a finished sentence leaves after the short wait, everything else after the long one.
python -B -m unittest test_short_wait   (no sound, no network, a controlled clock)

turn_end.py is part 4's; here a stand-in judges: a sentence that ends in a full stop or question mark is finished.
"""

import types
import unittest
from unittest import mock

import hold
from test_whole_utterance import Sim

FINISHED, DOUBTFUL, UNFINISHED = "finished", "doubtful", "unfinished"


def stand_in():
    def look(text, smart=None):
        text = text.strip()
        if text.endswith(("for", "and", "the")):
            return UNFINISHED
        return FINISHED if text.endswith((".", "?", "!")) else DOUBTFUL
    return types.SimpleNamespace(look=look, FINISHED=FINISHED, DOUBTFUL=DOUBTFUL, UNFINISHED=UNFINISHED)


class ShortWait(unittest.TestCase):
    def setUp(self):
        patch = mock.patch.object(hold, "turn_end", stand_in())
        patch.start()
        self.addCleanup(patch.stop)

    def test_the_numbers(self):
        self.assertEqual(hold.SHORT_SILENCE_SECS, 1.2)
        self.assertEqual(hold.SILENCE_SECS, 2.2)
        self.assertEqual(hold.ONSET_GRACE_SECS, 0.4)

    def test_a_finished_sentence_leaves_after_the_short_wait_not_before(self):
        sim = Sim()
        sim.say("Make a report on the plot.", 1.0, 2.0)
        sim.play(20)
        self.assertEqual([t for _, t in sim.sends], ["Make a report on the plot."])
        sent = sim.sends[0][0]
        self.assertGreaterEqual(sent, 3.0 + hold.SHORT_SILENCE_SECS - 0.011)
        self.assertLess(sent, 3.0 + hold.SILENCE_SECS)       # well before the long wait would have ended
        sim.never_while_speaking(minimum=hold.SHORT_SILENCE_SECS)

    def test_an_unfinished_sentence_keeps_the_long_wait(self):
        sim = Sim()
        sim.say("Make a report for", 1.0, 2.0)
        sim.play(20)
        self.assertGreaterEqual(sim.sends[0][0], 3.0 + hold.SILENCE_SECS - 0.011)

    def test_a_pause_of_one_point_nine_after_a_finished_sentence_sends_the_rest_as_a_change_to_the_job(self):
        sim = Sim()
        sim.say("Make a feasibility report.", 1.0, 2.0)
        sim.say("For a housing project on one acre.", 3.0 + 1.9 + 0.2, 2.0)     # the first has left by then
        sim.play(30)
        # the rest of the sentence, a moment after the job left, is that job's change in the owner's words, not a request of its own
        self.assertEqual([t for _, t in sim.sends], ["Make a feasibility report.", "Add to the feasibility report: For a housing project on one acre."])
        sim.never_while_speaking(minimum=hold.SHORT_SILENCE_SECS)

    def test_the_same_pause_after_an_unfinished_sentence_is_one_whole_request(self):
        sim = Sim()
        sim.say("Make a feasibility report for", 1.0, 2.0)
        sim.say("a housing project on one acre.", 3.0 + 1.9, 2.0)
        sim.play(30)
        self.assertEqual([t for _, t in sim.sends], ["Make a feasibility report for a housing project on one acre."])
        sim.never_while_speaking(minimum=hold.SHORT_SILENCE_SECS)     # the joined whole is finished: it left after the short wait

    def test_nothing_leaves_while_the_owner_speaks_even_after_a_finished_sentence(self):
        for gap in (0.3, 0.8, 1.1, 1.4, 1.7):
            sim = Sim()
            sim.say("Make a report.", 1.0, 1.5)
            sim.say("And check the areas.", 2.5 + gap, 1.5)
            sim.play(30)
            sim.never_while_speaking(minimum=hold.SHORT_SILENCE_SECS)
            self.assertTrue(sim.sends, gap)

    def test_a_risky_request_and_a_missing_or_broken_judge_keep_the_long_wait(self):
        self.assertEqual(hold.silence_for("Delete the old drafts.", risky=True), hold.SILENCE_SECS)
        self.assertEqual(hold.silence_for("Make a report."), hold.SHORT_SILENCE_SECS)
        self.assertEqual(hold.silence_for(""), hold.SILENCE_SECS)
        with mock.patch.object(hold, "turn_end", None):
            self.assertEqual(hold.silence_for("Make a report."), hold.SILENCE_SECS)
        broken = stand_in()
        broken.look = mock.Mock(side_effect=ValueError)
        with mock.patch.object(hold, "turn_end", broken):
            self.assertEqual(hold.silence_for("Make a report."), hold.SILENCE_SECS)

    def test_a_risky_request_is_read_back_after_the_ordinary_wait_not_the_long_one(self):
        # a question starts nothing: a finished sentence is asked about after the short wait, a doubtful one after the long wait
        sim = Sim()
        sim.say("Delete the old drafts.", 1.0, 1.5)
        sim.play(20)
        self.assertEqual(sim.sends, [])
        self.assertEqual(len(sim.says), 1)
        self.assertIn("delete the old drafts", sim.says[0][1].lower())
        self.assertLess(sim.says[0][0], 2.5 + hold.SILENCE_SECS)
        self.assertGreaterEqual(sim.says[0][0], 2.5 + hold.SHORT_SILENCE_SECS - 0.011)
        # an all-risky sentence that does not start with an order word and does not look finished keeps the long wait
        self.assertEqual(hold.silence_for("the old drafts must be deleted", False, True), hold.SILENCE_SECS)
        self.assertEqual(hold.silence_for("the old drafts must be deleted.", False, True), hold.SHORT_SILENCE_SECS)

    def test_a_risky_part_together_with_an_ordinary_one_keeps_the_long_wait(self):
        self.assertEqual(hold.silence_for("Delete the old drafts and make a report.", True), hold.SILENCE_SECS)

    def test_delete_the_old_drafts_a_second_later_from_last_week_is_one_question_with_all_the_words_and_nothing_sent(self):
        sim = Sim()
        sim.say("Delete the old drafts.", 1.0, 1.5)
        sim.say("from last week", 2.5 + 1.0, 1.0)
        sim.play(25)
        self.assertEqual(sim.sends, [])
        self.assertEqual(len(sim.says), 1)
        self.assertIn("delete the old drafts from last week", sim.says[0][1].lower().replace(".", ""))

    def test_words_that_follow_the_question_are_asked_again_with_the_whole_sentence_and_nothing_is_sent(self):
        sim = Sim()
        sim.say("Delete the old drafts.", 1.0, 1.5)
        sim.say("from last week", 7.0, 1.0)                  # the question has been asked by then (about 4.1 s)
        sim.play(30)
        self.assertEqual(sim.sends, [])
        self.assertGreaterEqual(len(sim.says), 2)
        self.assertIn("delete the old drafts from last week", sim.says[-1][1].lower().replace(".", ""))

    def test_a_question_about_an_order_is_asked_after_0_8_s_without_waiting_for_the_full_stop(self):
        self.assertEqual(hold.ORDER_SILENCE_SECS, 0.8)
        for said in ("Delete the old drafts", "Send the report to Ravi", "please publish the page", "Can you push the branch", "now pay the invoice"):
            sim = Sim()
            sim.say(said, 1.0, 1.5)
            sim.play(20)
            self.assertEqual(sim.sends, [], said)
            self.assertEqual(len(sim.says), 1, said)
            self.assertLess(sim.says[0][0], 2.5 + hold.ORDER_SILENCE_SECS + hold.ONSET_GRACE_SECS + 0.9, said)
            self.assertGreaterEqual(sim.says[0][0], 2.5 + hold.ORDER_SILENCE_SECS - 0.011, said)

    def test_only_an_order_word_with_an_object_counts_and_a_mixed_request_keeps_the_long_wait(self):
        for said in ("delete", "Please delete", "Who will delete it", "I think we should publish"):
            self.assertFalse(hold.asks_at_once(said), said)
        self.assertEqual(hold.silence_for("Delete the old drafts", False, True), hold.ORDER_SILENCE_SECS)
        self.assertEqual(hold.silence_for("Delete the old drafts and make a report", True, False), hold.SILENCE_SECS)

    def test_going_on_after_the_fast_question_drops_it_and_the_next_one_has_all_the_words(self):
        sim = Sim()
        sim.say("Delete the old drafts", 1.0, 1.5)
        sim.say("from last week", 2.5 + 1.5, 1.0)           # after the 0.8 s question, before any answer
        sim.play(30)
        self.assertEqual(sim.sends, [])
        self.assertIn("delete the old drafts from last week", sim.says[-1][1].lower().replace(".", ""))

    def test_the_phrase_wait_is_its_own(self):
        self.assertEqual(hold.PHRASE_SILENCE_SECS, 4.0)


if __name__ == "__main__":
    unittest.main()
