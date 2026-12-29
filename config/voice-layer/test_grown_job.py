"""Item 357 (r13, point 7): a job that has already left and is written again with more words is one job with a change, never two in the list the
model reads. python -B -m unittest test_grown_job"""

import unittest

from test_jobs import Chat, change, work

A = "Write a one page note about saving water at home."
B = "in a file called water."


class AGrownJobIsOneJob(unittest.TestCase):
    def test_the_whole_sentence_after_the_first_half_left_is_a_change_not_a_second_job(self):
        c = Chat()
        c.hear(A, "Okay.", work(A, "the water note"))
        c.wait(5)                                          # the first half has left
        c.hear(B, "", work(A + " " + B, "the water note"))
        c.wait(5)
        self.assertEqual([t["n"] for t in c.brain.tasks], [1])
        self.assertEqual([s["text"] for s in c.sends], [A, "Add to the water note: " + B])
        self.assertEqual(c.brain.tasks[0]["changes"], ["Add to the water note: " + B])
        self.assertEqual(len([r for r in c.brain.jobs_text().split("\n") if r.startswith("Job ")]), 1)

    def test_the_list_the_model_reads_names_each_job_once_after_the_whole_run(self):
        c = Chat()
        c.start("Make a G plus 22 building.", "the building")
        c.hear(A, "Okay.", work(A, "the water note"))
        c.wait(5)
        c.hear(B, "", work(A + " " + B, "the water note"))
        c.wait(5)
        rows = [r for r in c.brain.jobs_text().split("\n") if r.startswith("Job ")]
        self.assertEqual(len(rows), 2, rows)

    def test_a_taken_back_job_is_never_in_the_list(self):
        c = Chat()
        c.hear(A, "Okay.", work(A, "the water note"))
        c.hear(B, "", work(A + " " + B, "the water note"))             # the owner went on before the first left
        self.assertEqual(c.brain.tasks, [])
        c.wait(5)
        self.assertEqual([t["n"] for t in c.brain.tasks], [1])
        self.assertEqual([s["text"] for s in c.sends], [A + " " + B])

    def test_another_job_that_only_starts_alike_stays_another_job(self):
        c = Chat()
        c.start("Make a text file called fruits.", "the fruits file")
        c.hear("Make a text file called cities with the ten largest cities.", "Okay.", work("Make a text file called cities with the ten largest cities.", "the cities file"))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 2)

    def test_an_old_job_is_not_grown(self):
        c = Chat()
        c.start(A, "the water note")
        c.wait(40)
        c.hear(A + " " + B, "Okay.", work(A + " " + B, "the water note"))
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 2)


if __name__ == "__main__":
    unittest.main()
