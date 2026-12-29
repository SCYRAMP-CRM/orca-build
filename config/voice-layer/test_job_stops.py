"""Item 357, job stops: a stop reaches only the agent of the named job of this call; a stop for a job without an agent only cancels that
job; ending or losing the call stops nothing. Claude Code's turn interrupt stops every background agent, so a job's stop never sends it.
python -B -m unittest test_job_stops"""

import unittest

import one_voice
from test_jobs import Chat, work

BOQ, MODI, STUDY = ("make the BOQ of the building", "the building BOQ"), ("research Modi", "the Modi research"), \
    ("do a 30A feasibility study", "the 30A feasibility study")
# The same numbers were used in an earlier call, for other jobs.
EARLIER = [{"id": "old2", "name": "Job 2: the building BOQ"}, {"id": "old3", "name": "Job 3: the Modi research"},
           {"id": "old4", "name": "Job 4: the 30A feasibility study"}]


def stop(job=None):
    return {"name": "stop_work", "input": {} if job is None else {"job": job}}


def stops(c):
    return [(o["op"], o.get("taskId")) for o in c.ops if o["op"] in ("interrupt", "stop_background")]


def three_jobs():
    c = Chat()
    c.hear("make the BOQ of the building, research Modi and do a 30A feasibility study", "", work(*BOQ), work(*MODI), work(*STUDY))
    c.wait(8)
    return c


def run_agents(c, *numbers):
    for n in numbers:
        c.agent(n)
    c.state()


class OnlyTheNamedJob(unittest.TestCase):
    def test_three_jobs_and_a_stop_for_the_second_before_any_agent_with_old_agents_of_the_same_numbers(self):
        c = three_jobs()
        c.hear("Stop the Modi research.", "", stop(2))
        c.wait(8)
        self.assertEqual(stops(c), [])
        self.assertEqual([s["text"] for s in c.sends][-1], "Stop the Modi research.")
        # The earlier call's agents show up in the list only now, still running; then this call's two.
        c.jobs.extend(dict(j) for j in EARLIER)
        c.state()
        run_agents(c, 1, 3)
        c.wait(30)
        c.hear("Stop the Modi research.", "", stop(2))
        c.wait(30)
        self.assertEqual(stops(c), [])
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])

    def test_a_stop_that_names_a_running_job_stops_its_agent_and_not_one_that_only_has_its_number(self):
        c = three_jobs()
        c.jobs.extend(dict(j) for j in EARLIER)
        run_agents(c, 1, 2, 3)
        c.hear("Stop the Modi research.", "", stop(2))
        c.wait(8)
        self.assertEqual(stops(c), [("stop_background", "a2")])

    def test_an_ended_agent_of_an_earlier_call_with_the_same_name_is_not_the_new_job(self):
        c = Chat()
        c.jobs.append({"id": "old1", "name": "Job 1: the building BOQ", "ended": True, "outcome": "cancelled"})
        c.brain.snapshot = {}                      # the first job leaves before the chat has been read
        c.brain.first_state = True
        c.hear("make the BOQ of the building", "", work(*BOQ))
        c.wait(8)
        c.state()
        self.assertNotEqual(c.brain.tasks[0]["state"], "cancelled")
        self.assertIsNone(c.brain.child_of(c.brain.tasks[0]))

    def test_the_only_open_job_without_an_agent_is_cancelled_by_message_and_other_agents_go_on(self):
        for line in ([stop(1)], []):
            c = Chat()
            c.hear("make the BOQ of the building", "", work(*BOQ))
            c.wait(8)
            c.runs.append({"id": "t0", "messageId": "m-" + c.sends[0]["id"], "status": "running", "activity": "", "result": "", "error": ""})
            c.state()
            c.hear("Cancel the building BOQ.", "Cancelled the building BOQ.", *line)
            c.wait(8)
            self.assertEqual(stops(c), [], line)
            self.assertEqual(c.sends[-1]["text"], "Stop the building BOQ.", line)

    def test_the_only_open_job_with_an_agent_is_stopped_by_its_id(self):
        c = Chat()
        c.hear("make the BOQ of the building", "", work(*BOQ))
        c.wait(8)
        run_agents(c, 1)
        c.hear("Stop the building BOQ.", "", stop(1))
        c.wait(8)
        self.assertEqual(stops(c), [("stop_background", "a1")])

    def test_a_stop_line_in_a_new_call_with_no_job_of_its_own_stops_nothing(self):
        c = Chat()
        c.jobs.extend(dict(j) for j in EARLIER)
        c.state()
        c.hear("Stop the Modi research.", "", stop())
        c.wait(8)
        self.assertEqual(stops(c), [])

    def test_stop_everything_still_stops_everything(self):
        c = Chat()
        c.jobs.extend(dict(j) for j in EARLIER)
        c.state()
        c.hear("Stop everything.", "", stop())
        c.wait(8)
        self.assertEqual(stops(c), [("stop_background", None)])

    def test_stop_both_stops_this_calls_jobs_one_by_one(self):
        c = Chat()
        c.jobs.extend(dict(j) for j in EARLIER)
        c.state()
        c.hear("make the BOQ of the building and research Modi", "", work(*BOQ), work(*MODI))
        c.wait(8)
        first, second = (t["n"] for t in c.brain.tasks)
        run_agents(c, first, second)
        c.hear("Stop both.", "", stop())
        c.wait(8)
        self.assertEqual(sorted(stops(c)), [("stop_background", f"a{first}"), ("stop_background", f"a{second}")])

    def test_yes_to_should_the_work_stop_too_stops_the_jobs_of_this_call_only(self):
        c = Chat()
        c.jobs.extend(dict(j) for j in EARLIER)
        c.state()
        c.hear("make the BOQ of the building", "", work(*BOQ))
        c.wait(8)
        number = c.brain.tasks[0]["n"]
        run_agents(c, number)
        c.hear("Stop.")
        c.brain.asked["ended"] = c.clock.t
        c.hear("Yes.")
        c.wait(8)
        self.assertEqual(stops(c), [("stop_background", f"a{number}")])

    def test_a_job_still_waiting_to_leave_is_the_only_thing_a_stop_for_it_cancels(self):
        for line in ([stop()], [stop(2)], []):
            c = Chat()
            c.hear("make the BOQ of the building", "", work(*BOQ))
            c.wait(8)
            run_agents(c, 1)
            c.hear("research Modi", "", work(*MODI))           # still in the gate
            c.hear("Stop the Modi research.", "Stopped the Modi research.", *line)
            c.wait(12)
            self.assertEqual(stops(c), [], line)
            self.assertEqual(len(c.sends), 1, line)
            self.assertEqual(c.brain.tasks[0]["state"], "running", line)

    def test_a_stop_in_the_same_reply_as_the_jobs_cancels_only_that_job(self):
        c = Chat()
        c.jobs.extend(dict(j) for j in EARLIER)
        c.state()
        c.hear("make the BOQ of the building, research Modi, do a 30A feasibility study, and stop the Modi research", "",
               work(*BOQ), work(*MODI), work(*STUDY), stop(2))
        c.wait(12)
        self.assertEqual(stops(c), [])
        self.assertEqual([t["title"] for t in c.brain.tasks], [BOQ[1], STUDY[1]])


class EndingTheCall(unittest.TestCase):
    def test_ending_losing_or_leaving_the_call_stops_nothing(self):
        for end in (lambda c: c.take(c.brain.on_call_end(True)), lambda c: c.take(c.brain.on_call_end(False)), lambda c: c.brain.leave(),
                    lambda c: c.brain.user_started()):
            c = three_jobs()
            run_agents(c, 1, 2, 3)
            before = len(c.sends)
            end(c)
            c.wait(30)
            self.assertEqual(stops(c), [])
            self.assertEqual(len(c.sends), before)


if __name__ == "__main__":
    unittest.main()
