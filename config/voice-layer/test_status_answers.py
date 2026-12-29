"""Item 357, round 2: what the owner asks about the voice's own jobs is answered from the job list at once, without the model ("What is still left
to do?" took 2.2 to 2.8 s of first sound with the real Claude against 1.5 s for any other question: the model's own first word, 2.0 s). Only when
the list is the whole truth; whatever else is going on in the chat, and every other question, still goes to the model.
python -B -m unittest test_status_answers"""

import os
import unittest

from test_jobs import Chat

MODEL = "The model answered."


def three(second_done=False):
    c = Chat()
    for said, title in (("make a building", "the building"), ("write a report", "the report"), ("draw a logo", "the logo")):
        c.start(said, title)
    c.jobs[0]["activity"] = "adding the lift core"
    c.state()
    return c


def asked(c, said, known=True, workers=()):
    """What the voice says by itself for these words, or MODEL when the words go to the model. `known`: the chat's worker list has been read."""
    c.brain.snapshot["workersKnown"] = known
    if workers:
        c.brain.snapshot["workers"] = list(workers)
    out = c.brain.on_user_turn(said, c.clock.t)
    if out is None:
        return [MODEL]
    return [o[1] for o in out if o[0] == "say"]


class FromTheJobList(unittest.TestCase):
    def test_what_is_left_and_what_is_running_and_what_is_finished(self):
        c = three()
        c.agent_over(2, "The report: done.")
        c.spoken_up()
        for said in ("What is still left to do?", "What is left to do?", "What's left?", "So what is still left to do", "What else is left?"):
            self.assertEqual(asked(c, said), [MODEL], said)         # items not started are only known to a look back
        for said in ("What is still running?", "What is running on the job board?", "What jobs on the job board are running?"):
            self.assertEqual(asked(c, said), ["I'm working on the building and the logo."], said)
        for said in ("What are you working on right now?", "What are you doing?", "What are you working on"):
            self.assertEqual(asked(c, said), ["I'm working on the building and the logo."], said)
        for said in ("Which files have you finished so far?", "What have you finished?", "Which jobs are done?", "Which jobs on the job board are done?"):
            self.assertEqual(asked(c, said), ["Done: the report."], said)

    def test_when_nothing_is_left_or_nothing_has_finished(self):
        c = three()
        self.assertEqual(asked(c, "Which files have you finished so far?"), ["Nothing has finished yet."])
        for n, said in ((1, "The building: done."), (2, "The report: done."), (3, "The logo: done.")):
            c.agent_over(n, said)
        c.spoken_up()
        self.assertEqual(asked(c, "What is still left to do?"), [MODEL])
        self.assertEqual(asked(c, "What are you working on right now?"), ["Nothing is running."])

    def test_one_named_job(self):
        c = three()
        self.assertEqual(asked(c, "How is the building going?"), ["The building is in progress, now adding the lift core."])
        self.assertEqual(asked(c, "How far is the report?"), ["The report is in progress, now working."])
        c.agent_over(2, "The report: done.")
        c.spoken_up()
        self.assertEqual(asked(c, "Is the report done?"), ["The report is done."])
        self.assertEqual(asked(c, "Has the report finished?"), ["The report is done."])
        self.assertEqual(asked(c, "How is the logo going?"), ["The logo is in progress, now working."])


class ElseTheModelAnswers(unittest.TestCase):
    def test_other_questions_and_unnamed_or_doubly_named_jobs(self):
        c = three()
        for said in ("Who is Narendra Modi?", "What is the capital of Australia?", "How is the weather?", "How is the poem going?", "Is the packing list done?",
                     "What is still left to do on the building and why is it slow and when will it be ready?"):
            self.assertEqual(asked(c, said), [MODEL], said)

    def test_when_the_list_is_not_the_whole_truth(self):
        # work in the chat that is none of the voice's jobs
        c = three()
        c.runs.append({"id": "typed", "messageId": "typed-on-screen", "status": "running", "activity": "", "result": "", "error": ""})
        c.state()
        self.assertEqual(asked(c, "What is still running?"), [MODEL])
        # a request waiting for the owner
        c = three()
        c.approvals.append({"id": "a1", "kind": "command", "detail": "rm -r x", "options": []})
        c.state()
        self.assertEqual(asked(c, "What is still running?"), [MODEL])
        # an agent the chat did not name
        c = three()
        c.jobs.append({"id": "x", "name": "something else", "activity": "working"})
        c.state()
        self.assertEqual(asked(c, "What is still running?"), [MODEL])
        # no job at all yet
        c = Chat()
        self.assertEqual(asked(c, "What is still running?"), [MODEL])

    def test_a_finished_job_not_yet_told_goes_with_the_models_reply(self):
        c = three()
        c.agent_over(2, "The report: done.")
        self.assertEqual(asked(c, "What is still running?"), [MODEL])
        c.spoken_up()
        self.assertEqual(asked(c, "What is still running?"), ["I'm working on the building and the logo."])

    def test_the_trial_switch_sends_them_to_the_model_as_before(self):
        c = three()
        os.environ["VOICE_JOB_ANSWERS"] = "0"
        try:
            self.assertEqual(asked(c, "What is still running?"), [MODEL])
        finally:
            del os.environ["VOICE_JOB_ANSWERS"]
        self.assertEqual(asked(c, "What is still running?"), ["I'm working on the building, the report and the logo."])

    def test_a_job_that_needs_the_owner_goes_to_the_model(self):
        c = three()
        c.brain.tasks[0]["state"] = "needs you"
        self.assertEqual(asked(c, "What is still running?"), [MODEL])
        self.assertEqual(asked(c, "How is the building going?"), [MODEL])


class FailedIsNotDone(unittest.TestCase):
    def test_a_failed_job_is_not_listed_as_done(self):
        c = three()
        c.agent_over(2, "The report: done.")
        c.spoken_up()
        c.brain.tasks[0].update(state="failed", told=True)
        self.assertEqual(asked(c, "Which jobs are done?"), ["Done: the report. Failed: the building."])


class WithTheChatsWorkers(unittest.TestCase):
    """The chat's supervised workers (chat_workers.mjs) are part of what is running: the quick answer never says nothing is running while one is, and
    a worker list that has not been read yet goes to the model."""

    @staticmethod
    def worker(title, state="running", **more):
        return {"id": title, "name": "Sonnet", "title": title, "state": state, "since": 1000.0 * 1000, "ended": False, "outcome": "", **more}

    def test_with_workers_running_the_jobs_come_first_then_the_workers_in_short(self):
        c = three()
        said = asked(c, "What is still running?", workers=[self.worker("Fix the login page"), self.worker("Write the tests", "waiting")])
        self.assertEqual(said, ["From this call: the building, the report and the logo. 2 workers: Fix the login page, running; Write the tests, waiting for an answer."])
        said = asked(c, "What are you working on?", workers=[self.worker("Fix the login page")])
        self.assertTrue(said[0].startswith("From this call: the building, the report and the logo. 1 worker: Fix the login page"), said)

    def test_with_no_job_open_and_a_worker_running_it_does_not_say_nothing_is_running(self):
        c = three()
        for n, said in ((1, "The building: done."), (2, "The report: done."), (3, "The logo: done.")):
            c.agent_over(n, said)
        c.spoken_up()
        for question in ("What are you working on right now?", "What is still running?"):
            out = asked(c, question, workers=[self.worker("Fix the login page")])
            self.assertNotIn("Nothing is", out[0], out)
            self.assertIn("Fix the login page", out[0], out)

    def test_a_worker_list_not_read_yet_goes_to_the_model_never_nothing_is_running(self):
        c = three()
        for n, said in ((1, "The building: done."), (2, "The report: done."), (3, "The logo: done.")):
            c.agent_over(n, said)
        c.spoken_up()
        for question in ("What are you working on right now?", "What is still running?"):
            self.assertEqual(asked(c, question, known=False), [MODEL], question)
        # the answers that need no worker list stay quick
        self.assertEqual(asked(c, "Which files have you finished so far?", known=False), [MODEL])      # finished workers would be missing
        self.assertEqual(asked(c, "Is the report done?", known=False), ["The report is done."])

    def test_a_worker_that_has_ended_is_no_running_work(self):
        c = three()
        for n, said in ((1, "The building: done."), (2, "The report: done."), (3, "The logo: done.")):
            c.agent_over(n, said)
        c.spoken_up()
        old = [self.worker("Old one", ended=True, outcome="succeeded")]
        self.assertEqual(asked(c, "What is still running?", workers=old), ["Nothing is running."])
        self.assertEqual(asked(c, "Which jobs are done?", workers=old), ["Done: the building, the report and the logo. Finished worker: Old one."])
        self.assertEqual(asked(c, "What is still left to do?", workers=old), [MODEL])


if __name__ == "__main__":
    unittest.main()
