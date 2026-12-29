"""Item 357, part 3: nothing is claimed that did not happen. A reply that says it stopped, dropped or changed something with no valid line
behind it is settled by the owner's own words; a half sentence that is only a change goes to the one job that fits.
python -B -m unittest test_claims"""

import unittest

import one_voice
from test_jobs import Chat, change, work


def jobs():
    c = Chat()
    c.start("make a building", "the building")                         # has its own agent
    c.hear("make a packing list", "", work("make a packing list", "the packing list"))
    c.wait(4)
    c.runs.append({"id": "tp", "messageId": "m-" + c.sends[-1]["id"], "status": "running", "activity": "writing", "result": "", "error": ""})
    c.state()                                                            # the chat does this one itself
    return c


def stops(c):
    return [s["text"] for s in c.sends if s["text"].startswith("Stop")] + [("bg", o.get("taskId")) for o in c.ops if o["op"] == "stop_background"]


class StopClaims(unittest.TestCase):
    def test_dropped_the_packing_list_with_no_line_stops_it_from_the_owners_words(self):
        c = jobs()
        c.hear("Never mind the packing list. Drop it.", "Dropped the packing list.")
        c.wait(5)
        self.assertEqual(stops(c), ["Stop the packing list."])
        self.assertIn("I'm stopping the packing list.", c.says)
        self.assertNotIn("Dropped the packing list.", c.says)
        self.assertEqual(c.brain.tasks[0]["state"], "running")             # the building goes on

    def test_the_same_for_a_job_with_an_agent_it_is_stopped_by_name(self):
        c = jobs()
        c.hear("Never mind the building. Drop it.", "I've cancelled it.")
        self.assertEqual(stops(c), [("bg", "a1")])

    def test_no_name_and_two_jobs_asks_which_one_and_stops_nothing(self):
        c = jobs()
        c.hear("Drop it.", "Dropped.")
        c.wait(5)
        self.assertEqual(stops(c), [])
        self.assertIn("Which one should I stop, the building or the packing list?", c.says)

    def test_no_name_and_one_open_job_is_that_job(self):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("Drop it.", "Okay, I'll stop it.")
        self.assertEqual([o["op"] for o in c.ops if o["op"] == "stop_background"], ["stop_background"])

    def test_a_job_that_is_already_over_is_told_as_it_is(self):
        c = jobs()
        c.agent_over(1, "Building ready.")
        c.hear("Never mind the building. Drop it.", "Dropped the building.")
        self.assertIn("The building was already finished.", c.says)
        self.assertEqual(stops(c), [])

    def test_a_change_claimed_without_a_line_goes_as_a_change_to_the_named_job(self):
        c = jobs()
        c.hear("Make the building G plus 25 instead", "Right, I'll change the building.")
        c.wait(5)
        self.assertIn("Make the building G plus 25 instead", [s["text"] for s in c.sends])
        self.assertEqual(c.brain.tasks[0]["changes"], ["Make the building G plus 25 instead"])

    def test_an_answer_that_only_mentions_a_change_is_not_a_claim(self):
        c = jobs()
        n = len(c.sends)
        c.hear("What happened to the report", "The report was changed an hour ago.")
        c.wait(5)
        self.assertEqual((len(c.sends), c.says[len(c.says) - 1:] and c.says[-1:] != [one_voice.NOT_UNDERSTOOD]), (n, True))


class NumbersAndSplits(unittest.TestCase):
    def test_the_owners_words_name_the_job_when_the_models_number_does_not_fit(self):
        c = jobs()                                        # job 1 the building, job 2 the packing list
        c.hear("Never mind the packing list", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 1}})     # the stand-in counted otherwise
        c.wait(5)
        self.assertEqual(stops(c), ["Stop the packing list."])
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        self.assertIn("I'm stopping the packing list.", c.says)
        self.assertNotIn("Dropped the packing list.", c.says)

    def test_one_sentence_heard_as_two_stops_one_job_once_and_never_the_other(self):
        c = jobs()
        c.hear("Never mind the packing list.", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 1}})
        c.clock.t += 2.0
        c.hear("Drop it.", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 1}})
        c.wait(5)
        self.assertEqual(stops(c), ["Stop the packing list."])                    # once, and the building is untouched
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        self.assertNotIn("Dropped the packing list.", c.says)

    def test_the_second_half_with_no_line_does_not_stop_the_other_job(self):
        c = jobs()
        c.hear("Never mind the packing list.", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 2}})
        c.clock.t += 2.0
        c.hear("Drop it.", "Dropped.")
        c.wait(5)
        self.assertEqual(stops(c), ["Stop the packing list."])
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        self.assertNotIn("Dropped.", c.says)                                    # and nothing more is said for the second half


class QuestionsAndRemarksAreNotOrders(unittest.TestCase):
    def test_a_question_about_something_done_is_answered_and_never_sent(self):
        for said, spoken in (("What did you change in the building?", "I've changed it to 25 floors."),
                             ("Did you stop the packing list?", "I've stopped it."),
                             ("Why did you drop the poem?", "I dropped it because it was finished."),
                             ("Have you cancelled the packing list?", "Yes, I've cancelled it.")):
            c = jobs()
            n_sends, n_ops = len(c.sends), len(c.ops)
            c.hear(said, spoken)
            c.wait(5)
            self.assertEqual((len(c.sends), len(c.ops)), (n_sends, n_ops), said)
            self.assertNotIn(one_voice.NOT_UNDERSTOOD, c.says, said)
            self.assertFalse(one_voice.unsettled_claim(said, spoken), said)

    def test_a_polite_order_is_an_order(self):
        c = jobs()
        c.hear("Can you drop the packing list?", "I've dropped it.")
        c.wait(5)
        self.assertEqual(stops(c), ["Stop the packing list."])

    def test_a_remark_is_not_an_order(self):
        c = jobs()
        n_sends, n_ops = len(c.sends), len(c.ops)
        c.hear("I think the change was good.", "I've changed it, yes.")
        c.wait(5)
        self.assertEqual((len(c.sends), len(c.ops)), (n_sends, n_ops))
        self.assertNotIn(one_voice.NOT_UNDERSTOOD, c.says)

    def test_the_rule_in_words(self):
        for said in ("Never mind the packing list. Drop it.", "No, make it G plus 25", "Stop the report", "Can you stop the building"):
            self.assertTrue(one_voice.is_order_like(said) and not one_voice.is_question(said), said)
        for said in ("What did you change?", "Did you stop it", "I think the change was good.", "Why did you drop the poem?", "Are you stopping it"):
            self.assertFalse(one_voice.is_order_like(said) and not one_voice.is_question(said), said)


class Fragments(unittest.TestCase):
    def cities(self):
        c = Chat()
        c.start("make a list of ten cities", "the cities list")
        c.start("write a poem", "the poem")
        return c

    def test_fifteen_instead_of_ten_belongs_to_the_job_with_a_ten_in_it_and_the_doubled_sentence_counts_once(self):
        c = self.cities()
        c.hear("15 instead of 10. 15 instead of 10.", "Let me look into that.")
        c.wait(5)
        changes = [s["text"] for s in c.sends if s["text"].startswith("For ")]
        self.assertEqual(changes, ["For the cities list: 15 instead of 10."])
        self.assertEqual(c.brain.tasks[0]["changes"], ["For the cities list: 15 instead of 10."])

    def test_more_than_one_job_that_fits_or_none_asks_back_in_one_sentence(self):
        c = Chat()
        c.start("make a list of ten cities", "the cities list")
        c.start("make a list of ten rivers", "the rivers list")
        c.hear("15 instead of 10", "Let me look into that.")
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends if s["text"].startswith("For ")], [])
        self.assertIn(one_voice.NOT_UNDERSTOOD, c.says)
        d = self.cities()
        d.hear("no, the other one", "")
        self.assertIn(one_voice.NOT_UNDERSTOOD, d.says)

    def test_let_me_look_into_that_is_never_the_last_word(self):
        c = self.cities()
        c.hear("15 instead of 99", "Let me look into that.")                       # fits no job
        self.assertIn(one_voice.NOT_UNDERSTOOD, c.says)

    def test_the_same_half_sentence_twice_in_a_row_counts_once(self):
        c = self.cities()
        c.hear("15 instead of 10", "Let me look into that.")
        c.wait(5)
        c.hear("15 instead of 10", "Let me look into that.")
        c.wait(5)
        self.assertEqual(len([s for s in c.sends if s["text"].startswith("For ")]), 1)

    def test_helpers(self):
        self.assertEqual(one_voice.dedupe_sentences("15 instead of 10. 15 instead of 10."), "15 instead of 10.")
        self.assertEqual(one_voice.dedupe_sentences("Make a list. Make a longer list."), "Make a list. Make a longer list.")
        self.assertTrue(one_voice.is_fragment("15 instead of 10"))
        self.assertFalse(one_voice.is_fragment("Make the cities list fifteen instead of ten"))


if __name__ == "__main__":
    unittest.main()
