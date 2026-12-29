"""Item 357 (r13, fault 1): a new job whose start line was taken back because the owner went on speaking is never turned into a change of another
job by the next answer. python -B -m unittest test_taken_back"""

import unittest

from test_jobs import Chat, change, work

FIRST = "Write a one-page note about saving water at home."
JOINED = "Write a one-page note about saving water at home. In a file called water."


def fruits_and_a_water_note_cut_in_two():
    c = Chat()
    c.start("Make a text file called fruits, with 10 fruits in it.", "the fruits file")
    c.hear(FIRST, "Got it, the water note.", work(FIRST, "the water note"))
    return c


class ANewJobIsNotAChangeOfAnotherJob(unittest.TestCase):
    def test_the_cut_sentence_becomes_one_new_job_with_all_its_words(self):
        c = fruits_and_a_water_note_cut_in_two()
        c.hear("In a file called water.", "Okay.", change(1, "Save the one-page note about saving water at home in a text file called water."))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 2)
        self.assertEqual(c.sends[-1]["text"], JOINED)
        self.assertIn("It is a new job", c.sends[-1]["job"])
        self.assertEqual(c.brain.tasks[0].get("changes"), None)           # the fruits job was not touched
        self.assertEqual(c.brain.tasks[1]["title"], "the water note")
        self.assertEqual([s["text"] for s in c.sends].count(JOINED), 1)

    def test_a_job_that_is_not_there_is_not_started_twice_later(self):
        c = fruits_and_a_water_note_cut_in_two()
        c.hear("In a file called water.", "Okay.", change(1, "Save the one-page note about saving water at home in a text file called water."))
        c.wait(5)
        c.taken(2)
        c.hear("How is the water note going?", "It is going.")
        c.wait(5)
        self.assertEqual(len(c.sends), 2)

    def test_a_change_that_names_the_job_stays_a_change(self):
        c = Chat()
        c.start("Make a text file called fruits, with 10 fruits in it.", "the fruits file")
        c.hear("Make it 12 fruits.", "Right.", change(1, "Make the fruits file 12 fruits."))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 1)
        self.assertEqual(c.brain.tasks[0]["changes"], ["Make the fruits file 12 fruits."])

    def test_a_change_to_a_sent_job_is_still_a_change(self):
        c = Chat()
        c.start("Make a G plus 22 building.", "the building")
        c.hear("Make it G plus 25 instead.", "Right, I'll change the building.", change(1, "Make it G plus 25 instead."))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 1)
        self.assertEqual(c.brain.tasks[0]["changes"], ["Make it G plus 25 instead."])

    def test_the_model_is_told_the_start_line_was_taken_back(self):
        c = fruits_and_a_water_note_cut_in_two()
        self.assertNotIn("taken back", c.brain.state_text())
        c.brain.voice_started(); c.brain.user_started(); c.clock.t += 1; c.brain.voice_stopped(0.2); c.brain.user_stopped(); c.brain.words_arrived()
        c.brain.join_with_waiting("", "In a file called water.")
        self.assertIn("Your last start line was taken back because the owner went on speaking; it was not sent.", c.brain.state_text())


if __name__ == "__main__":
    unittest.main()
