"""Item 357, four findings of a review of r14, checked by test.
python -B -m unittest test_review   (no sound, no network, made-up chats only)"""

import unittest

import chat_memory
import say_words
from test_chat_memory import chat, entry, make
from test_jobs import Chat, change


class NewsThatDidNotFit(unittest.TestCase):
    def test_what_is_cut_off_by_the_limits_is_offered_again(self):
        first = [entry(0, "owner", "start")]
        brain = make(chat(first))
        chat_memory.full(brain)
        more = [entry(i, "owner", f"made-up news number {i:02d} " + "x" * 200) for i in range(1, 13)]
        brain.on_state(chat(first + more))
        told = ""
        for _ in range(8):
            told += chat_memory.changes(brain)
        for i in range(1, 13):
            self.assertIn(f"news number {i:02d}", told)
        self.assertEqual(told.count("news number 12"), 1)


class WhichJob(unittest.TestCase):
    def one(self):
        c = Chat()
        c.start("write the report", "the report")
        return c

    def test_a_stop_that_names_something_else_leaves_the_only_job_alone(self):
        for name, data in (("stop_work", {"job": 1}), ("stop_work", {}), ("cancel_task", {"number": 1})):
            c = self.one()
            c.hear("Stop the garden plan.", "", {"name": name, "input": data})
            c.wait(5)
            self.assertFalse(c.brain.tasks[0].get("stop_asked") or c.brain.tasks[0].get("stop_at"), name)
            self.assertIn("Do you mean the report?", c.says, name)

    def test_a_stop_that_names_two_jobs_is_asked_whatever_the_model_chose(self):
        c = Chat()
        c.start("make the kitchen drawing", "the kitchen drawing")
        c.start("work out the kitchen costs", "the kitchen costs")
        c.hear("Stop the kitchen one.", "", {"name": "stop_work", "input": {"job": 1}})
        c.wait(5)
        self.assertFalse(any(t.get("stop_asked") or t.get("stop_at") for t in c.brain.tasks))
        self.assertTrue(any(s.startswith("Which one should I stop") for s in c.says), c.says)

    def test_a_plain_stop_still_reaches_the_only_job(self):
        for said in ("Stop that job.", "Stop the work.", "Stop the report."):
            c = self.one()
            c.hear(said, "", {"name": "stop_work", "input": {"job": 1}})
            c.wait(5)
            self.assertTrue(c.brain.tasks[0].get("stop_asked") or c.brain.tasks[0].get("stop_at"), said)

    def test_a_change_to_a_document_that_is_no_job_is_not_put_on_the_only_job(self):
        c = self.one()
        c.hear("Make the invoice shorter.", "", change(1, "Make the invoice shorter"))
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], ["write the report"])
        self.assertIn("Do you mean the report?", c.says)
        c.hear("Yes.")
        c.wait(5)
        self.assertEqual(len(c.sends), 2)

    def test_a_change_to_a_part_of_the_job_still_reaches_it(self):
        c = self.one()
        c.hear("Make the summary shorter.", "", change(1, "Make the summary shorter"))
        c.wait(5)
        self.assertEqual(len(c.sends), 2)


class CompleteOrders(unittest.TestCase):
    def test_a_complete_order_without_a_line_is_not_asked_for_again(self):
        for said in ("Give me an estimate for the roof repair.", "Look into flights to Delhi next week.",
                     "I need you to note down the meter reading.", "Book a table for four on Friday."):
            c = Chat()
            c.hear(said, "Got it, that.")
            c.wait(5)
            self.assertEqual([s["text"] for s in c.sends], [said], said)


class NoToolNamesAloud(unittest.TestCase):
    def test_tool_names_paths_and_ids_are_never_spoken(self):
        said = say_words.spoken("Current step: PowerShell. Then mcp__orca-control__list_bots on C:\\Users\\a\\made\\up.py at https://example.test/x.")
        for hidden in ("PowerShell", "mcp__", "Users", "https"):
            self.assertNotIn(hidden, said)

    def test_numbers_fractions_and_plain_words_stay(self):
        text = "It is 1/2 or 3.5 lakh, and/or 12/03, on a 24/7 line."
        self.assertEqual(say_words.spoken(text), say_words.spoken(text).replace("a file", ""))
        for kept in ("1/2", "3.5", "and/or", "12/03", "24/7"):
            self.assertIn(kept, say_words.spoken(text))


if __name__ == "__main__":
    unittest.main()
