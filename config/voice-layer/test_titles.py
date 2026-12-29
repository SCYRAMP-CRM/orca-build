"""Item 357 (r13, fault 2): every job has a name from the moment it is made, and neither the owner's ear nor the chat is ever given "job 6".
python -B -m unittest test_titles"""

import re
import unittest

import one_voice
from test_cancel import ops, two_jobs
from test_jobs import Chat, work

NUMBERED = re.compile(r"\bjob\s*\d+\b", re.I)


class AJobIsNamedByItsWords(unittest.TestCase):
    def test_names_from_the_owners_own_words(self):
        for text, name in (
            ("Make a text file called fruits, with 10 fruits in it.", "the text file called fruits"),
            ("Write a short poem about the monsoon in a file called Poem.", "the short poem about the monsoon"),
            ("Write a packing list for a three-day trip, in a file called packing.", "the packing list for a three-day trip"),
            ("Make a G plus 22 building.", "the G plus 22 building"),
            ("Make a table of the eight planets and their sizes in a file called Planets.", "the table of the eight planets and their sizes"),
            ("Also make a feasibility report for a housing project on a one acre plot.", "the feasibility report for a housing project"),
        ):
            self.assertEqual(one_voice.title_from(text), name, text)

    def test_a_question_is_named_by_what_it_is_about(self):
        for text, name in (("When was the pump last serviced?", "your question about the pump"),
                           ("What is the boiling point of water in Celsius?", "your question about the boiling point"),
                           ("Is it raining?", "your question")):
            self.assertEqual(one_voice.title_from(text), name, text)

    def test_the_model_s_name_that_is_a_question_is_not_a_name(self):
        self.assertEqual(one_voice.job_name("the When was the pump"), "")
        self.assertEqual(one_voice.job_name("the pump service"), "the pump service")
        c = Chat()
        c.hear("When was the pump last serviced?", "", work("When was the pump last serviced?", "the When was the pump"))
        c.wait(4)
        self.assertEqual(c.brain.tasks[0]["title"], "your question about the pump")
        self.assertNotIn("spoken request", one_voice.job_label(c.brain.tasks[0]))
        self.assertNotIn("spoken request", one_voice.job_label({"n": 3, "text": ""}))

    def test_nothing_sayable_is_no_name(self):
        for text in ("", None, "   ", "make"):
            self.assertEqual(one_voice.title_from(text), "")

    def test_a_job_the_model_gave_no_name_gets_one(self):
        c = Chat()
        c.hear("Write a packing list for a three-day trip.", "", work("Write a packing list for a three-day trip.", ""))
        c.wait(4)
        self.assertEqual(c.brain.tasks[0]["title"], "the packing list for a three-day trip")
        self.assertNotRegex(" ".join(c.says), NUMBERED)
        self.assertEqual(c.says, ["Got it, the packing list for a three-day trip."])

    def test_the_model_s_own_name_is_kept(self):
        c = Chat()
        c.hear("Write a packing list for a three-day trip.", "", work("Write a packing list for a three-day trip.", "the packing list"))
        c.wait(4)
        self.assertEqual(c.brain.tasks[0]["title"], "the packing list")


class NoNumberIsEverSaidOrSent(unittest.TestCase):
    def untitled_packing(self, waits):
        c = two_jobs(packing_waits=waits)
        c.brain.tasks[1].pop("title")                       # a job made before names were always given
        return c

    def test_stopping_a_job_without_a_name_says_and_sends_words(self):
        c = self.untitled_packing(False)
        c.hear("Never mind the packing list", "Dropped it.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(8)
        said = c.says + [s["text"] for s in c.sends]
        self.assertTrue(any("Stop" in s or "stopping" in s for s in said), said)
        self.assertNotRegex(" ".join(said), NUMBERED)

    def test_a_job_that_will_not_stop_is_not_called_by_its_number(self):
        c = self.untitled_packing(True)
        c.hear("Drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(10)
        self.assertNotRegex(" ".join(c.says + c.spoken_up() + [s["text"] for s in c.sends]), NUMBERED)

    def test_the_rest_of_a_sentence_goes_to_a_job_by_a_name(self):
        c = Chat()
        c.start("Write a packing list for a three-day trip.", "")
        c.brain.tasks[0].pop("title", None)
        c.hear("In a file called packing.", "Okay.")
        c.wait(5)
        self.assertNotRegex(" ".join(c.says + [s["text"] for s in c.sends]), NUMBERED)


if __name__ == "__main__":
    unittest.main()
