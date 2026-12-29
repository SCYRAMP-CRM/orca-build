"""Item 357 (r13, point 6): a report that names none of its jobs gets the job's name in front whenever the call has two or more jobs, however it
came: written as a promise, written before the second job existed, or joined to another report. python -B -m unittest test_reports_named"""

import unittest

from test_jobs import Chat


def finished(c, n, text):
    """The job's report is ready with exactly these words."""
    item = c.brain.enqueue("result", run=f"r{n}", title="", result="Made-up reply after working for a while.", missed=False, turns=0)
    item["tasks"] = [n]
    c.brain.item_ready(item, text)
    return item


def two_jobs():
    c = Chat()
    c.start("Make a text file called fruits.", "the fruits file")
    c.start("Make a text file called cities.", "the cities file")
    return c


class TheNameIsInFront(unittest.TestCase):
    def test_a_report_written_as_a_promise_is_named(self):
        c = two_jobs()
        item = finished(c, 1, "Let me look into that.")
        self.assertEqual(item["text"], "The fruits file: Made-up reply after working for a while.")

    def test_a_report_written_before_the_second_job_existed_is_named_when_it_is_spoken(self):
        c = Chat()
        c.start("Make a text file called fruits.", "the fruits file")
        item = finished(c, 1, "That one is finished.")
        self.assertEqual(item["text"], "That one is finished.")               # one job only: nothing to tell apart yet
        c.start("Make a text file called cities.", "the cities file")
        said = c.spoken_up()
        self.assertEqual(len(said), 1, said)
        self.assertIn("The fruits file: That one is finished.", said[0])

    def test_two_reports_joined_are_each_named(self):
        c = two_jobs()
        c.brain.tasks[0]["state"] = c.brain.tasks[1]["state"] = "completed"
        for n in (1, 2):
            c.brain.tasks[n - 1]["told"] = False
        finished(c, 1, "That one is finished.")
        finished(c, 2, "That one is finished and has ten rows.")
        c.brain.user_turns += 1
        c.clock.t += 20
        said = c.spoken_up()
        text = " ".join(said)
        self.assertIn("The fruits file: That one is finished.", text)
        self.assertIn("The cities file: That one is finished and has ten rows.", text)

    def test_a_report_that_says_the_name_already_gets_no_second_one(self):
        c = two_jobs()
        item = finished(c, 1, "The fruits file is finished.")
        self.assertEqual(item["text"], "The fruits file is finished.")


if __name__ == "__main__":
    unittest.main()
