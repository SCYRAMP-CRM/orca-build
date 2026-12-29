"""Item 357, the rest of a sentence that left too early, second kind: the second half does not begin with a joining word and a preposition but with
its own words ("Make a feasibility report." / "It should cover the Bhubaneshwar plot.", "Open the soil report." / "And read the part about water.").
Seen in a made-up call (rig run r13-race14) with a pause of 1.4 s: each half went out as a job of its own.
python -B -m unittest test_second_half"""

import unittest

import one_voice
from test_jobs import Chat, work


class TheRule(unittest.TestCase):
    def test_the_second_halves_of_a_job_sentence(self):
        for said in ("It should cover the Bhubaneshwar plot.", "And it should cover the Bhubaneshwar plot.", "Also it must include the lift core.",
                     "They need to see the floor plan.", "Then it has to be short.", "It needs to have a title.", "And read the part about water.",
                     "Then show the plan on the left.", "And include the site photos.", "And use the same colours.", "Then put it in a table.",
                     "And save it as a draft.", "And mark the risky parts.", "And highlight the new walls.", "And compare it with the old one."):
            self.assertTrue(one_voice.is_continuation(said), said)

    def test_remarks_questions_long_sentences_and_requests_of_their_own_are_not(self):
        for said in ("It should be fine.", "It should work now.", "It should be okay.", "It should be good.", "It should be enough.", "It should be done.",
                     "And it should be fine.", "It should work.", "Should it cover the plot?", "And read the part about water?",
                     "It should cover the plot and the road and the park and the school and the market and the temple and the lake.",
                     "Read the part about water.", "It is fine."):
            self.assertFalse(one_voice.is_continuation(said), said)


class InACall(unittest.TestCase):
    def sentence(self, first, title):
        c = Chat()
        c.hear(first, "Got it.", work(first, title))
        c.wait(1.3)
        c.clock.t += 0.4
        return c

    def test_the_two_pairs_become_one_job_and_its_change(self):
        for first, title, second in (("Make a feasibility report.", "the feasibility report", "It should cover the Bhubaneshwar plot."),
                                     ("Open the soil report.", "the soil report", "And read the part about water.")):
            c = self.sentence(first, title)
            c.hear(second, "Got it.")
            c.wait(5)
            self.assertEqual([s["text"] for s in c.sends], [first, f"Add to {title}: {second}"], second)
            self.assertEqual(len(c.brain.tasks), 1, second)

    def test_remarks_new_jobs_and_risky_sentences_are_not_taken_in(self):
        for said in ("It should be fine.", "It should work now.", "And write a packing list.", "And send it to the client.",
                     "And use it to email the client.", "Then delete the old report."):
            c = self.sentence("Make a feasibility report.", "the feasibility report")
            c.hear(said, "Okay.")
            c.wait(5)
            self.assertNotIn("Add to the feasibility report", " ".join(s["text"] for s in c.sends), said)

    def test_the_same_words_four_seconds_later_go_to_the_model_as_before(self):
        c = self.sentence("Make a feasibility report.", "the feasibility report")
        c.clock.t += 3.0
        c.hear("It should cover the Bhubaneshwar plot.", "Okay.")
        c.wait(5)
        self.assertNotIn("Add to the feasibility report", " ".join(s["text"] for s in c.sends))


if __name__ == "__main__":
    unittest.main()
