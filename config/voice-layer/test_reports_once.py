"""Item 357 (r13, fault 4): a report is told once. Two with the same or nearly the same words are one; one that belongs to none of the call's
jobs is not told when every job has its own; nothing is cut inside a word. python -B -m unittest test_reports_once"""

import unittest

import brain
from test_jobs import Chat

WORK = "The work in this chat has finished, but the only result I have is a placeholder."


def untracked_run_ends(c, rid, result=WORK):
    c.runs.append({"id": rid, "messageId": "", "status": "running", "activity": "", "result": "", "error": ""})
    c.state()
    c.runs[-1].update(status="completed", result=result)
    c.state()


def item_texts(c):
    return [q["text"] for q in c.brain.queue if q["kind"] in ("result", "failed")]


class OneReportOnce(unittest.TestCase):
    def test_two_nearly_the_same_reports_are_one(self):
        c = Chat()
        c.start("Make a text file called fruits.", "the fruits file")
        untracked_run_ends(c, "x1")
        untracked_run_ends(c, "x2", WORK.replace("a placeholder", "a placeholder text"))
        c.hear("Who is the Prime Minister of India?", "Narendra Modi.")
        said = c.spoken_up()
        self.assertEqual(len([w for w in said if "The work in this chat" in w]), 1, said)
        self.assertNotIn("Also, The work in this chat", " ".join(said))

    def test_the_same_report_in_two_items_is_never_joined_to_itself(self):
        c = Chat()
        untracked_run_ends(c, "x1")
        untracked_run_ends(c, "x2")
        said = c.spoken_up()
        self.assertEqual(len([w for w in said if "The work in this chat" in w]), 1, said)
        self.assertNotIn("Also,", " ".join(said))

    def test_a_report_without_a_job_is_not_told_when_every_job_has_its_own(self):
        c = Chat()
        c.start("Make a text file called fruits.", "the fruits file")
        c.agent_over(1, "The fruits file is ready.")
        untracked_run_ends(c, "x1")
        said = c.spoken_up()
        self.assertEqual(len([w for w in said if "fruits" in w.lower()]), 1, said)
        self.assertEqual([w for w in said if "The work in this chat" in w], [])

    def test_a_report_without_a_job_is_told_while_a_job_is_still_going(self):
        c = Chat()
        c.start("Make a text file called fruits.", "the fruits file")
        untracked_run_ends(c, "x1")
        self.assertEqual(len([w for w in c.spoken_up() if "The work in this chat" in w]), 1)

    def test_two_jobs_with_the_same_words_are_both_reported(self):
        c = Chat()
        c.start("Make a text file called fruits.", "the fruits file")
        c.start("Make a text file called cities.", "the cities file")
        c.agent_over(1, "It is ready.")
        c.agent_over(2, "It is ready.")
        said = c.spoken_up()
        self.assertEqual(len(said), 1 if "Also" in " ".join(said) else 2, said)
        self.assertIn("fruits", " ".join(said).lower())
        self.assertIn("cities", " ".join(said).lower())


class NeverCutInsideAWord(unittest.TestCase):
    def test_short_cuts_between_words(self):
        text = "The work in this chat has finished and the answer is long enough to be cut somewhere"
        for limit in range(20, 70):
            cut = brain.short(text, limit)
            body = cut.rstrip("…")
            self.assertTrue(text.startswith(body), (limit, cut))
            self.assertTrue(len(body) == len(text) or text[len(body)] == " ", (limit, cut))
            self.assertLessEqual(len(cut), limit)


if __name__ == "__main__":
    unittest.main()
