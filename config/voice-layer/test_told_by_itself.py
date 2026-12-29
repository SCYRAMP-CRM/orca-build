"""A job that finishes, fails or needs the owner during a call is told by itself at the next free moment, without a question (item 357).
python -B -m unittest test_told_by_itself"""

import unittest

from test_jobs import Chat


def busy() -> Chat:
    c = Chat()
    c.start("Make a floor list.", "the floor list")
    c.spoken_up()
    return c


class ToldByItself(unittest.TestCase):
    def test_a_finished_job(self):
        c = busy()
        c.agent_over(1, "Floor list: 22 floors.")
        self.assertIn("22 floors", " ".join(c.spoken_up()))

    def test_a_failed_job(self):
        c = busy()
        c.runs.append({"id": "r9", "messageId": "m-" + c.sends[-1]["id"], "status": "failed", "activity": "", "result": "", "error": "no drawing"})
        c.jobs[0].update(ended=True, outcome="failed", result="The drawing is missing.")
        c.state()
        c.wait(30)
        said = " ".join(c.spoken_up())
        self.assertIn("drawing", said.lower(), (said, c.brain.tasks))

    def test_a_permission_question(self):
        c = busy()
        c.approvals.append({"id": "a1", "kind": "command", "detail": "delete the old drawings", "options": []})
        c.state()
        self.assertIn("delete the old drawings", " ".join([*c.says, *c.spoken_up()]))

    def test_a_question_to_the_owner(self):
        c = busy()
        ask = {"id": "q1", "questions": [{"id": "x", "question": "Which floor height should I use?", "options": [], "multiSelect": False}]}
        c.take(c.brain.on_state({**c.brain.snapshot, "questions": [ask]}))
        self.assertIn("floor height", " ".join([*c.says, *c.spoken_up()]))

    def test_nothing_is_told_over_the_owner(self):
        c = busy()
        c.brain.user_started()
        c.agent_over(1, "Floor list: 22 floors.")
        self.assertEqual(c.brain.next_to_say(), None)
        c.brain.user_stopped()
        self.assertIn("22 floors", " ".join(c.spoken_up()))


if __name__ == "__main__":
    unittest.main()
