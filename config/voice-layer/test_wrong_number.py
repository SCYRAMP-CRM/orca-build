"""Item 357 (r13): a number the model writes never attaches words to the wrong job. A change goes to the job it fits, a new sentence is a new
job, and when it is not clear which job, one short question is asked and nothing is sent. python -B -m unittest test_wrong_number"""

import unittest

from test_jobs import Chat, change, work

A = "Write a one page note about saving water at home."
B = "in a file called water."
WHOLE = A + " " + B
STOP = lambda n: {"name": "stop_work", "input": {"job": n}}


def fruits():
    c = Chat()
    c.start("Make a text file called fruits, with 10 fruits in it.", "the fruits file")
    return c


def sent_text(c):
    return [s["text"] for s in c.sends]


class ANewSentenceIsANewJob(unittest.TestCase):
    def cut_in_two(self, c, number):
        c.hear(A, "Got it.", work(A, "the water note"))                  # taken back when the owner goes on
        c.hear(B, "", change(number, WHOLE))                             # the model remembers it and writes a change
        c.wait(5)

    def test_a_number_that_is_not_in_the_list_is_no_job(self):
        c = fruits()
        self.cut_in_two(c, 2)
        self.assertEqual(len(c.brain.tasks), 2)
        self.assertEqual(sent_text(c)[-1], WHOLE)
        self.assertEqual(c.brain.tasks[0].get("changes"), None)
        self.assertEqual(c.brain.tasks[1]["title"], "the water note")

    def test_the_number_of_the_first_job_does_not_fit_either(self):
        c = fruits()
        self.cut_in_two(c, 1)
        self.assertEqual((len(c.brain.tasks), sent_text(c)[-1]), (2, WHOLE))
        self.assertEqual(c.brain.tasks[0].get("changes"), None)

    def test_no_number_at_all(self):
        c = fruits()
        c.hear(A, "Got it.", work(A, "the water note"))
        c.hear(B, "", {"name": "change_work", "input": {"text": WHOLE}})
        c.wait(5)
        self.assertEqual((len(c.brain.tasks), sent_text(c)[-1]), (2, WHOLE))

    def test_with_the_first_job_already_finished(self):
        c = fruits()
        c.agent_over(1, "The fruits file is ready.")
        c.turn("", "completed", "The fruits file is ready.")
        c.wait(3)
        self.cut_in_two(c, 1)
        self.assertEqual((len(c.brain.tasks), sent_text(c)[-1]), (2, WHOLE))
        self.assertEqual(c.brain.tasks[0].get("changes"), None)

    def test_five_such_sentences_in_a_row_are_five_jobs(self):
        c = fruits()
        sentences = [("Write a one page note about saving water at home.", "in a file called water."),
                     ("Make a file called cities with the ten largest cities in India.", "and put the population next to each."),
                     ("Write a short poem about the monsoon.", "in a file called poem."),
                     ("Make a table of the eight planets and their sizes.", "in a file called planets."),
                     ("Write a packing list for a three-day trip.", "in a file called packing.")]
        for first, second in sentences:
            number = len(c.brain.tasks) + 1
            c.hear(first, "Got it.", work(first, ""))
            c.hear(second, "", change(number, first + " " + second))
            c.wait(5)
        self.assertEqual(len(c.brain.tasks), 6)
        self.assertEqual([t.get("changes") for t in c.brain.tasks], [None] * 6)
        self.assertEqual(sent_text(c)[1:], [f + " " + s for f, s in sentences])


class AChangeGoesToTheJobItFits(unittest.TestCase):
    def test_make_it_instead_with_one_open_job(self):
        c = Chat()
        c.start("Make a G plus 22 building.", "the building")
        c.hear("Make it G plus 25 instead.", "Right.", change(7, "Make it G plus 25 instead."))
        c.wait(5)
        self.assertEqual((len(c.brain.tasks), c.brain.tasks[0]["changes"]), (1, ["Make it G plus 25 instead."]))

    def test_make_it_instead_with_three_open_jobs_goes_to_the_one_it_fits(self):
        c = Chat()
        c.start("Make a G plus 22 building.", "the building")
        c.start("Write a short poem about the monsoon.", "the poem")
        c.start("Make a file called cities with the ten largest cities in India.", "the cities file")
        c.hear("Make it G plus 25 instead.", "Right.", change(9, "Make it G plus 25 instead."))
        c.wait(5)
        self.assertEqual([t.get("changes") for t in c.brain.tasks], [["Make it G plus 25 instead."], None, None])

    def test_a_finished_job_that_is_named_is_the_one_changed_while_another_runs(self):
        c = Chat()
        c.start("Make a file called cities with the ten largest cities in India.", "the cities file")
        c.start("Make a text file called fruits, with 10 fruits in it.", "the fruits file")
        c.agent_over(1, "The cities file is ready.")
        c.hear("Make the cities list 15 instead of 10.", "Right.", change(5, "Make the cities list 15 instead of 10."))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 2)
        self.assertEqual(c.brain.tasks[0]["changes"], ["Make the cities list 15 instead of 10."])
        self.assertIsNone(c.brain.tasks[1].get("changes"))

    def test_a_change_that_fits_two_asks_one_question_and_sends_nothing(self):
        c = Chat()
        c.start("Write a short poem about the monsoon.", "the poem")
        c.start("Make a file called cities with the ten largest cities in India.", "the cities file")
        sends = len(c.sends)
        c.hear("Make it shorter.", "", change(7, "Make it shorter."))
        c.wait(5)
        self.assertEqual(len(c.sends), sends)
        self.assertIn("Which one should I change, the poem or the cities file?", c.says)


class AStopNamesItsJob(unittest.TestCase):
    def three(self):
        c = Chat()
        c.start("make a building", "the building")
        c.start("make a packing list", "the packing list")
        c.start("write a poem", "the poem")
        return c

    def test_a_wrong_number_stops_only_the_job_the_words_name(self):
        c = self.three()
        c.hear("Never mind the packing list.", "Okay.", STOP(9))
        c.wait(8)
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])
        self.assertEqual([s for s in c.sends if s["text"].startswith("Stop")], [] if c.ops else [])

    def test_a_number_that_does_not_fit_the_named_words_is_ignored(self):
        c = self.three()
        c.hear("Never mind the packing list.", "Okay.", STOP(1))
        c.wait(8)
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])

    def test_no_name_and_several_open_jobs_is_a_question(self):
        c = self.three()
        c.hear("Stop that please.", "Okay.", STOP(2))
        c.wait(8)
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "running", "running"])
        self.assertTrue(any(s.startswith("Which one should I stop") for s in c.says), c.says)


class TheOwnersWordsFirstTheNumberLast(unittest.TestCase):
    def test_a_shared_number_word_is_not_a_name(self):
        c = Chat()
        c.start("Make a text file called fruits, with ten fruits in it.", "the fruits file")
        c.hear("Make a file called cities with the ten largest cities in India.", "Got it.", change(1, "Make a file called cities with the ten largest cities in India."))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 2)
        self.assertIsNone(c.brain.tasks[0].get("changes"))

    def test_cities_list_15_instead_of_ten_is_the_cities_job_not_the_fruits(self):
        c = Chat()
        c.start("Make a text file called fruits, with ten fruits in it.", "the fruits file")
        c.start("Make a file called cities with the ten largest cities in India.", "the cities file")
        c.hear("Make the cities list 15 instead of ten.", "Right.", change(1, "Make the cities list 15 instead of ten."))
        c.wait(5)
        self.assertEqual([t.get("changes") for t in c.brain.tasks], [None, ["Make the cities list 15 instead of ten."]])

    def test_the_words_name_one_job_whatever_number_the_model_wrote(self):
        c = Chat()
        c.start("Make a text file called fruits, with ten fruits in it.", "the fruits file")
        c.start("Write a short poem about the monsoon.", "the poem")
        c.hear("Make the poem about winter instead.", "Right.", change(1, "Make the poem about winter instead."))
        c.wait(5)
        self.assertEqual([t.get("changes") for t in c.brain.tasks], [None, ["Make the poem about winter instead."]])

    def test_a_new_sentence_is_new_whatever_the_number_and_the_change_words_after_it(self):
        c = fruits()
        s = "Write a one page note about water. Make it short."
        c.hear(s, "Got it.", change(1, s))
        c.wait(5)
        self.assertEqual((len(c.brain.tasks), c.sends[-1]["text"]), (2, s))
        self.assertIsNone(c.brain.tasks[0].get("changes"))

    def test_another_report_beside_a_running_one_is_a_new_job(self):
        c = Chat()
        c.start("Make a feasibility report for a housing project.", "the feasibility report")
        c.hear("Make a marketing report.", "Got it.", change(1, "Make a marketing report."))
        c.wait(5)
        self.assertEqual((len(c.brain.tasks), c.sends[-1]["text"]), (2, "Make a marketing report."))

    def test_never_mind_the_packing_names_the_packing_list(self):
        c = Chat()
        for said, title in (("make a building", "the building"), ("make a packing list", "the packing list"), ("write a poem", "the poem")):
            c.start(said, title)
        c.hear("Never mind the packing.", "Okay.", STOP(9))
        c.wait(8)
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])

    def test_stop_the_soil_report_beside_the_feasibility_report(self):
        c = Chat()
        c.start("Make a feasibility report for a housing project.", "the feasibility report")
        c.start("Make a soil report for the plot.", "the soil report")
        c.hear("Stop the soil report.", "Okay.", STOP(1))
        c.wait(8)
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled"])

    def test_two_lines_in_one_answer_each_keep_their_own_words(self):
        c = Chat()
        c.start("Write a short poem about the monsoon.", "the poem")
        s = "Write a short story about a dog. And make the poem shorter."
        c.hear(s, "", work("Write a short story about a dog.", "the dog story"), change(9, "Make the poem shorter."))
        c.wait(8)
        self.assertEqual(len(c.brain.tasks), 2)
        self.assertEqual(c.brain.tasks[0]["changes"], ["Make the poem shorter."])
        texts = [x["text"] for x in c.sends]
        self.assertEqual(texts.count("Write a short story about a dog."), 1)
        self.assertNotIn(s, texts)


if __name__ == "__main__":
    unittest.main()
