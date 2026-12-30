"""Item 374: in the Assistant chat a job runs as a supervised worker named after it, not as a background agent. The job board, the stop
of one job and the report follow that worker.
python -B -m unittest test_assistant_chat"""

import unittest

import one_voice
from brain import ASSISTANT_START_SECS, Brain
from test_jobs import Chat, work
from test_whole_utterance import Clock

BOQ = ("make the BOQ of the building", "the building BOQ")


class AssistantChat(Chat):
    def __init__(self):
        self.workers = []
        super().__init__()

    def state(self):
        self.take(self.brain.on_state({"assistant": True, "title": "Assistant", "runs": [dict(r) for r in self.runs], "background": False,
                                       "jobs": [], "workers": [dict(w) for w in self.workers], "workersKnown": True,
                                       "approvals": self.approvals, "questions": [], "recent": [], "lastReply": ""}))

    def worker(self, n, **more):
        task = next(t for t in self.brain.tasks if t["n"] == n)
        self.workers.append({"id": f"w{n}", "name": "claude", "title": one_voice.job_label(task), "state": "running", "ended": False, **more})
        self.state()


def started():
    c = AssistantChat()
    c.hear("make the BOQ of the building", "", work(*BOQ))
    c.wait(8)
    c.turn("m-" + c.sends[-1]["id"], result="Started: the building BOQ")
    return c


class TheNote(unittest.TestCase):
    def test_the_assistant_is_told_to_start_a_named_worker_and_no_background_agent(self):
        c = AssistantChat()
        c.hear("make the BOQ of the building", "", work(*BOQ))
        c.wait(8)
        note = c.sends[-1]["job"]
        self.assertIn('start_worker with taskTitle exactly "Job 1: the building BOQ"', note)
        self.assertNotIn("run_in_background", note)

    def test_another_chat_is_told_as_before(self):
        self.assertIn("run_in_background true", one_voice.job_note("new", {"n": 1, "title": "x"}, []))


class TheWorkerIsTheJob(unittest.TestCase):
    def test_the_job_stays_running_after_the_hand_over_turn_and_ends_with_its_worker(self):
        c = started()
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        c.worker(1)
        c.wait(ASSISTANT_START_SECS + 5)
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        c.workers[0].update(ended=True, outcome="succeeded")
        c.state()
        c.wait(150)
        self.assertEqual(c.brain.tasks[0]["state"], "completed")

    def test_a_job_answered_without_a_worker_is_done_after_the_start_time(self):
        c = started()
        c.wait(ASSISTANT_START_SECS + 2)
        self.assertEqual(c.brain.tasks[0]["state"], "completed")

    def test_a_stop_of_the_job_goes_to_the_chat_and_never_stops_a_background_task(self):
        c = started()
        c.worker(1)
        c.hear("Stop the building BOQ.", "", {"name": "stop_work", "input": {"job": 1}})
        c.wait(8)
        self.assertNotIn("stop_background", [o["op"] for o in c.ops])
        self.assertIn("assistant_undo", c.sends[-1]["job"])


if __name__ == "__main__":
    unittest.main()
