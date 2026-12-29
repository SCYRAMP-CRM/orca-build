"""Item 357: the voice knows everything that runs for the chat, the chat's supervised workers too, and a spoken stop never reaches a worker.
python -B -m unittest test_running_work"""

import unittest

from test_jobs import Chat, work

STOP = {"name": "stop_work", "input": {}}


def chat(*workers, others=()):
    c = Chat()
    c.extra = {"workers": list(workers), "otherChats": []}
    plain = c.brain.on_state
    c.brain.on_state = lambda snapshot: plain({**snapshot, **c.extra})
    c.jobs.extend(others)
    c.state()
    return c


def worker(title, state="running", **more):
    return {"id": title, "name": "Sonnet", "title": title, "state": state, "since": 1000.0 * 1000, "ended": False, "outcome": "", **more}


def controls(c):
    return [o["op"] for o in c.ops if o["op"] in ("interrupt", "stop_background", "cancel_queued")]


class Told(unittest.TestCase):
    def test_the_model_is_told_name_purpose_state_and_since_when(self):
        c = chat(worker("Fix the login page", "needs-you"), worker("Write the tests", ended=True, outcome="failed"),
                 others=[{"id": "x", "name": "Index the files"}])
        c.clock.t = 1300.0
        text = c.brain.state_text()
        self.assertIn("Worker Fix the login page (Sonnet): waiting for an answer, for 5 minutes.", text)
        self.assertIn("Worker Write the tests (Sonnet): failed", text)
        self.assertIn("Agent or command Index the files: running", text)

    def test_what_is_still_running_names_the_calls_jobs_first_then_the_workers(self):
        c = chat(worker("Fix the login page"), worker("Write the tests", "waiting"), worker("Old one", ended=True, outcome="succeeded"))
        c.hear("make a building", "", work("make a building", "the building"))
        c.wait(8)
        c.says.clear()
        c.hear("What is still running?")
        self.assertEqual(c.says, ["From this call: the building. 2 workers: Fix the login page, running; Write the tests, waiting for an answer."])

    def test_with_no_workers_the_question_goes_on_as_before(self):
        c = chat()
        self.assertIsNone(c.brain._running_question("What is still running?", 0.0))

    def test_a_title_that_holds_a_secret_is_not_said(self):
        c = chat(worker("Set the api_key to abc123"))
        self.assertNotIn("abc123", c.brain.state_text())


class NeverStopped(unittest.TestCase):
    def test_a_spoken_stop_for_a_worker_reaches_no_worker_and_no_job(self):
        for said, lines in (("Stop the login worker.", [STOP]), ("Stop the login worker.", []), ("Cancel the login page.", [STOP]),
                            ("Stop all the workers.", [STOP]), ("Stop the worker.", [{"name": "stop_work", "input": {"job": 1}}])):
            c = chat(worker("Fix the login page"))
            c.hear("make a building", "", work("make a building", "the building"))
            c.wait(8)
            c.agent(1)
            c.state()
            sends = len(c.sends)
            c.hear(said, "Stopped it.", *lines)
            c.wait(8)
            self.assertEqual((controls(c), len(c.sends) - sends), ([], 0), said)
            self.assertIn("Workers are stopped from the page.", c.says, said)

    def test_a_stop_for_a_job_still_stops_that_job_when_workers_run(self):
        c = chat(worker("Fix the login page"))
        c.hear("make a building", "", work("make a building", "the building"))
        c.wait(8)
        c.agent(1)
        c.state()
        c.hear("Stop the building.", "", STOP)
        c.wait(8)
        self.assertEqual(controls(c), ["stop_background"])
        self.assertNotIn("Workers are stopped from the page.", c.says)


if __name__ == "__main__":
    unittest.main()
