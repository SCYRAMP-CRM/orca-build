"""Item 357: a spoken stop or change reaches a job only when the owner's own words make clear which one; else one short question.
python -B -m unittest test_which_job   (no sound, no network, made-up jobs only)"""

import unittest

from test_jobs import Chat, change


def stop(job=None):
    return {"name": "stop_work", "input": {} if job is None else {"job": job}}


def jobs(*titles):
    c = Chat()
    for title in titles:
        c.start(f"Write {title}.", title)
    return c


def say(c, said, *actions, spoken=""):
    ops, says = len(c.ops), len(c.says)
    c.hear(said, spoken, *actions)
    c.wait(5)
    return [o for o in c.ops[ops:]], c.says[says:]


def stopped(c):
    return [t["title"] for t in c.brain.tasks if t["state"] == "cancelled" or t.get("stop_asked")]


class Stops(unittest.TestCase):
    def test_a_name_that_matches_no_job_stops_nothing_and_asks(self):
        for said in ("Cancel the packing list.", "Cancel packing list.", "Stop working on a packing list.", "Stop the music."):
            for action in (stop(1), stop()):
                c = jobs("the winter poem")
                _, asked = say(c, said, action)
                self.assertEqual(stopped(c), [], said)
                self.assertIn("Do you mean the winter poem?", asked, said)

    def test_a_name_that_matches_several_jobs_is_asked_with_the_names(self):
        c = jobs("the winter poem", "the summer poem")
        _, asked = say(c, "Cancel the poem.", stop(1))
        self.assertEqual(stopped(c), [])
        self.assertEqual(asked, ["Which one should I stop, the winter poem or the summer poem?"])
        ops, _ = say(c, "The summer one.")
        self.assertEqual(stopped(c), ["the summer poem"])
        self.assertEqual([o["op"] for o in ops], ["stop_background"])

    def test_yes_to_the_question_stops_without_asking_again(self):
        c = jobs("the winter poem")
        say(c, "Cancel the packing list.", stop(1))
        _, asked = say(c, "Yes.")
        self.assertEqual(stopped(c), ["the winter poem"])
        self.assertNotIn("?", " ".join(asked))

    def test_no_to_the_question_or_other_talk_stops_nothing(self):
        for said in ("No.", "How is the winter poem going?", "Make the winter poem longer."):
            c = jobs("the winter poem")
            say(c, "Cancel the packing list.", stop(1))
            say(c, said)
            self.assertEqual(stopped(c), [], said)

    def test_dont_stop_never_stops(self):
        for said in ("Don't stop the poem.", "Do not cancel it.", "No, don't stop that.", "I don't want you to stop the poem.",
                     "There is no need to stop the winter poem.", "Never stop the poem."):
            for action in (stop(1), stop(), {"name": "cancel_task", "input": {"number": 1}}):
                c = jobs("the winter poem")
                ops, _ = say(c, said, action, spoken="I'm stopping the winter poem.")
                self.assertEqual((stopped(c), ops), ([], []), said)

    def test_dont_stop_one_and_stop_another(self):
        c = jobs("the winter poem", "the packing list")
        say(c, "Don't stop the poem, stop the packing list.", stop(1))
        self.assertEqual(stopped(c), ["the packing list"])

    def test_a_wrong_number_with_a_right_name_follows_the_name(self):
        c = jobs("the winter poem", "the packing list")
        say(c, "Stop the packing list.", stop(1))
        self.assertEqual(stopped(c), ["the packing list"])

    def test_the_models_number_alone_is_not_trusted(self):
        c = jobs("the winter poem", "the packing list")
        _, asked = say(c, "Stop it.  I mean that job there.", stop(2))
        self.assertEqual(stopped(c), [])
        self.assertTrue(asked and asked[0].startswith("Which one should I stop"), asked)

    def test_the_owners_number_is_followed(self):
        c = jobs("the winter poem", "the packing list")
        say(c, "Stop job two.", stop(1))
        self.assertEqual(stopped(c), ["the packing list"])

    def test_one_job_and_stop_it_is_stopped_at_once(self):
        for said in ("Stop that.", "Please cancel it.", "Drop that job.", "Stop working on it now.", "Never mind, stop the work."):
            c = jobs("the winter poem")
            ops, asked = say(c, said, stop(1))
            self.assertEqual(stopped(c), ["the winter poem"], said)
            self.assertNotIn("?", " ".join(asked), said)

    def test_a_clear_stop_by_name_leaves_at_once(self):
        c = jobs("the winter poem", "the packing list")
        ops, asked = say(c, "Stop the packing list.", stop(2))
        self.assertEqual([(o["op"], o.get("taskId")) for o in ops], [("stop_background", "a2")])
        self.assertNotIn("?", " ".join(asked))


class Changes(unittest.TestCase):
    def test_several_jobs_and_no_name_is_asked_and_the_answer_sends_the_owners_words(self):
        c = jobs("the winter poem", "the packing list")
        _, asked = say(c, "Make it shorter.", change(1, "Make the winter poem shorter"))
        self.assertEqual(len(c.sends), 2)
        self.assertEqual(asked, ["Which one should I change, the winter poem or the packing list?"])
        say(c, "The packing list.")
        self.assertEqual(c.sends[-1]["text"], "Make it shorter.")
        self.assertEqual(c.brain.tasks[1]["changes"], ["Make it shorter."])

    def test_a_name_in_the_models_text_is_not_the_owners_name(self):
        c = jobs("the winter poem", "the packing list")
        say(c, "Make it shorter.", change(2, "Make the packing list shorter"))
        self.assertEqual(len(c.sends), 2)

    def test_a_name_that_matches_several_is_asked(self):
        c = jobs("the winter poem", "the summer poem")
        say(c, "Make the poem shorter.", change(1, "Make the poem shorter"))
        self.assertEqual(len(c.sends), 2)

    def test_that_one_after_a_question_sends_no_guess_of_the_models(self):
        c = Chat()
        c.hear("I want a menu draft and a signboard quote.", "Got it, the menu draft and the signboard quote.",
               {"name": "start_work", "input": {"text": "Draft a menu", "title": "the menu draft"}},
               {"name": "start_work", "input": {"text": "Get a signboard quote", "title": "the signboard quote"}})
        c.wait(5)
        _, asked = say(c, "Put on that one that it needs two languages.", change(1, "The menu draft needs two languages"), spoken="I'll add it.")
        self.assertEqual([s for s in asked if "?" in s or "Sorry" in s], ["Which one should I change, the menu draft or the signboard quote?"])
        say(c, "The signboard.")
        self.assertNotIn("menu", c.sends[-1]["text"].lower())


class ToldAloud(unittest.TestCase):
    def test_a_passing_word_of_a_jobs_name_does_not_lose_the_answer(self):
        c = jobs("the signboard quote")
        c.hear("What licences do we need to open a cafe?",
               "A trade licence, a food registration, a fire certificate and perhaps a permission for the signboard from the city.")
        c.wait(4)
        c.hear("Add to that list a health certificate for the staff.", "Right.")
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 2)


if __name__ == "__main__":
    unittest.main()
