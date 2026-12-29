"""Item 357, several jobs in one conversation: they start beside each other, a change reaches the right one, each is reported once, and
none is lost, doubled or sent before the owner has finished.
python -B -m unittest test_jobs   (no sound, no network, a controlled clock)

`Chat` stands in for the chat: what is steered in is taken up at once, a job runs as the chat's own agent named after it, and the
report is written in a turn of its own after the agent has ended, as Claude Code does."""

import unittest

import hold
import one_voice
from brain import REPORT_WAIT_SECS, Brain
from test_whole_utterance import SAYS, SENT, Clock


def work(text, title="", **more):
    return {"name": "start_work", "input": {"text": text, "title": title, **more}}


def change(job, text):
    return {"name": "change_work", "input": {"job": job, "text": text}}


class Chat:
    def __init__(self):
        self.clock = Clock()
        self.brain = Brain(now=self.clock, wall=lambda: self.clock.t)
        self.brain.key = "h:1"
        self.runs, self.jobs, self.sends, self.says, self.ops, self.reports = [], [], [], [], [], []
        self.approvals = []
        self.state()

    def take(self, out):
        for o in out:
            if o[0] == "command":
                self.ops.append(o[1])
                if o[1]["op"] == "send":
                    self.sends.append(o[1])
                    self.brain.on_command_result(o[1]["id"], True, "", "m-" + o[1]["id"])
            elif o[0] == "say":
                self.says.append(o[1])
            elif o[0] == "summarize":
                self.reports.append(o[1])
                self.brain.item_ready(o[1], "Report: " + o[1]["result"])
        return out

    def state(self):
        live = any(not j.get("ended") for j in self.jobs)
        self.take(self.brain.on_state({"title": "x", "runs": [dict(r) for r in self.runs], "background": live, "jobs": [dict(j) for j in self.jobs],
                                       "approvals": self.approvals, "questions": [], "recent": [], "lastReply": ""}))

    def wait(self, seconds):
        for _ in range(round(seconds / 0.05)):
            self.clock.t += 0.05
            self.take(self.brain.tick())

    def hear(self, said, spoken="", *actions):
        """The owner says something and the speaking model answers."""
        b = self.brain
        b.voice_started(); b.user_started()
        self.clock.t += 1.5
        b.voice_stopped(0.2); b.user_stopped(); b.words_arrived()
        ruled = b.on_user_turn(said, self.clock.t)
        if ruled is not None:
            return self.take(ruled)
        said = b.join_with_waiting("", said)
        self.clock.t += 0.5
        return self.take(b.on_reply(spoken, list(actions), said))

    def turn(self, message, status="completed", result="I have it."):
        self.runs.append({"id": f"t{len(self.runs)}", "messageId": message, "status": status, "activity": "", "result": result, "error": ""})
        self.state()

    def agent(self, n, activity="working"):
        self.jobs.append({"id": f"a{n}", "name": one_voice.job_label(next(t for t in self.brain.tasks if t["n"] == n)), "activity": activity})
        self.state()

    def agent_over(self, n, report=None, outcome="completed"):
        next(j for j in self.jobs if j["id"] == f"a{n}" and not j.get("ended")).update(ended=True, outcome=outcome, result="agent's own words")
        self.state()
        if report:
            self.turn("", "completed", report)

    def start(self, said, title):
        self.hear(said, "", work(said, title))
        self.wait(4)
        self.taken(self.brain.tasks[-1]["n"])

    def taken(self, n, name=None):
        """The chat takes the newest message up: it starts the job's agent within its turn, then the turn ends."""
        self.turn("m-" + self.sends[-1]["id"], "running", "")
        self.agent(n)
        if name:
            self.jobs[-1]["name"] = name
        self.runs[-1].update(status="completed", result="I have it.")
        self.state()

    def spoken_up(self):
        said = []
        for _ in range(200):
            self.clock.t += 0.1
            self.take(self.brain.tick())
            text = self.brain.next_to_say()
            if text:
                said.append(text)
                self.brain.bot_started(); self.clock.t += 2; self.brain.bot_stopped(False)
        return said


class TheOwnersFourSteps(unittest.TestCase):
    def test_they_go_side_by_side_and_each_is_reported_once(self):
        c = Chat()
        c.start("Make a G plus 22 building.", "the building")
        self.assertEqual(c.says, ["Got it, the building."])
        c.start("Also make a feasibility report for a housing project on a one acre plot.", "the feasibility report")
        self.assertEqual([(s["text"], s["mode"]) for s in c.sends],
                         [("Make a G plus 22 building.", "steer"), ("Also make a feasibility report for a housing project on a one acre plot.", "steer")])
        self.assertIn('"Job 2: the feasibility report"', c.sends[1]["job"])
        self.assertIn('Still going on: "Job 1: the building"', c.sends[1]["job"])
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "running"])

        before = len(c.ops)
        c.hear("Who is Narendra Modi?", "He is the Prime Minister of India, as far as I know.")
        c.wait(5)
        self.assertEqual(len(c.ops), before)                         # nothing reached the chat

        c.jobs[0]["activity"] = "adding the lift core"
        c.state()
        self.assertIn("Job 1, the building: running, step: adding the lift core", c.brain.jobs_text())
        c.hear("Make it G plus 25 instead.", "", change(1, "Make the building G plus 25 instead of G plus 22."))
        self.assertEqual(c.says[-1], "Right, I'll change the building.")
        c.wait(4)
        self.assertEqual(c.sends[-1]["text"], "Make the building G plus 25 instead of G plus 22.")
        self.assertIn('It changes "Job 1: the building"', c.sends[-1]["job"])
        c.turn("m-" + c.sends[-1]["id"])
        self.assertEqual(len(c.brain.tasks), 2)                      # a change is not a new job
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "running"])

        c.agent_over(2, "Feasibility report: 60 homes fit.")
        c.agent_over(1, "Building: G plus 25 is ready.")
        self.assertEqual([(r["title"].split(":")[0], r["result"]) for r in c.reports],
                         [("the feasibility report", "Feasibility report: 60 homes fit."), ("the building", "Building: G plus 25 is ready.")])
        self.assertIn("G plus 25", c.reports[1]["title"])
        said = " ".join(c.spoken_up())
        self.assertEqual((said.count("60 homes"), said.count("25 is ready")), (1, 1))
        self.assertEqual(c.spoken_up(), [])


class Several(unittest.TestCase):
    def three(self):
        c = Chat()
        for said, title in (("make a building", "the building"), ("write a report", "the report"), ("draw a logo", "the logo")):
            c.start(said, title)
        return c

    def test_three_in_a_row_and_a_change_to_the_first(self):
        c = self.three()
        c.hear("make the building taller", "", change(1, "make the building taller"))
        c.wait(4)
        self.assertEqual([t["title"] for t in c.brain.open_tasks()], ["the building", "the report", "the logo"])
        self.assertIn('"Job 1: the building"', c.sends[-1]["job"].split("Still going on")[0])
        self.assertEqual(len(c.sends), 4)

    def test_one_is_stopped_and_the_others_go_on(self):
        c = self.three()
        c.hear("stop the report", "Okay, I'll stop the report.", {"name": "stop_work", "input": {"job": 2}})
        self.assertEqual((c.ops[-1]["op"], c.ops[-1]["taskId"]), ("stop_background", "a2"))
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])
        c.agent_over(2, outcome="cancelled")
        self.assertEqual(c.reports, [])

    def test_an_agent_that_has_left_the_jobs_list_altogether_has_ended_and_its_report_is_waited_for(self):
        c = self.three()
        c.jobs.pop(0)                                   # job 1's agent is gone from the list, not even marked ended
        c.state()
        self.assertEqual(c.brain.tasks[0]["state"], "running")      # the chat has not written its report yet
        c.wait(5)
        self.assertEqual(c.reports, [])
        c.turn("", "completed", "The building is ready, 23 floors.")
        self.assertEqual([t["state"] for t in c.brain.tasks], ["completed", "running", "running"])
        self.assertEqual(len(c.reports), 1)

    def test_a_job_list_in_the_real_shape_is_read(self):
        c = Chat()
        c.start("make a building", "the building")
        c.jobs[0].update(id="toolu_01AbC", activity="Writing floor 9 of 23")      # id = provider task id, name = its description
        c.state()
        self.assertEqual(c.brain.activity_of(c.brain.tasks[0]), "Writing floor 9 of 23")
        c.jobs[0].update(ended=True, outcome="completed", result="floors.txt has 23 floors")
        c.state()
        c.wait(3)
        self.assertEqual(c.brain.tasks[0]["state"], "running")        # the agent has ended, the written report is still to come
        c.turn("", "completed", "The building is done.")
        self.assertEqual(c.brain.tasks[0]["state"], "completed")

    def finished_building(self, c):
        c.agent_over(1)
        c.turn("", "completed", "The building is ready, 23 floors.")        # written; its short telling is made at once

    def test_a_result_is_told_within_three_seconds_of_the_written_report_when_nobody_speaks(self):
        c = self.three()
        self.finished_building(c)
        t0, said = c.clock.t, None
        while c.clock.t - t0 < 3.0 and not said:
            c.wait(0.05)
            said = c.brain.next_to_say()
        self.assertTrue(said and "23 floors" in said, said)

    def test_a_question_at_that_moment_gets_the_result_in_the_same_reply_and_it_is_not_told_again(self):
        c = self.three()
        self.finished_building(c)
        text = c.brain.jobs_text()
        self.assertIn("not yet told (its result: The building is ready, 23 floors.)", text)
        self.assertIn("tell its result in the same reply", text)
        c.hear("how far is the report?", "The report is half done. The building is ready, 23 floors.")
        self.assertTrue(c.brain.tasks[0]["told"])
        self.assertEqual(c.spoken_up(), [])                          # told once, in the reply

    def test_a_reply_that_leaves_the_result_out_leaves_it_to_be_told_after_it(self):
        c = self.three()
        self.finished_building(c)
        c.brain.jobs_text()
        c.hear("how far is the report?", "The report is half done.")
        said = c.spoken_up()
        self.assertEqual(len(said), 1)
        self.assertIn("23 floors", said[0])
        self.assertEqual(c.spoken_up(), [])                          # and then not again

    def test_the_real_jobs_list_from_part_twos_fixture(self):
        # the jobs of snapshot-two-jobs.json (made by the app's own reading code, 0faa25f5a): one running, one ended
        fixture = [{"id": "a1", "name": "job 1: Bhatia plan", "activity": "Read: plan.pdf", "ended": False, "outcome": "", "result": ""},
                   {"id": "a2", "name": "job 2: Rao quote", "activity": "", "ended": True, "outcome": "completed",
                    "result": "The quote is ready: 14 lakh for the first floor."}]
        c = Chat()
        c.start("work out the Bhatia plan", "the Bhatia plan")
        c.start("work out the Rao quote", "the Rao quote")
        c.jobs[:] = fixture
        c.state()
        first, second = c.brain.tasks
        self.assertEqual((first["state"], second["state"]), ("running", "running"))      # the quote's report is still to come
        self.assertEqual(c.brain.activity_of(first), "reading")
        c.wait(21)                  # no report and no new state: the agent's own last words are used all the same
        self.assertEqual((first["state"], second["state"]), ("running", "completed"))
        self.assertIn("14 lakh", second["result"])
        self.assertEqual(len(c.reports), 1)
        c.hear("stop the plan", "Okay, stopping the plan.", {"name": "stop_work", "input": {"job": 1}})
        self.assertEqual(c.ops[-1]["op"], "stop_background")      # the only job left open: everything behind the chat stops

    def test_a_refused_stop_leaves_the_job_running_and_says_so(self):
        c = self.three()
        c.hear("stop the report", "Okay, I'll stop the report.", {"name": "stop_work", "input": {"job": 2}})
        stop = c.ops[-1]
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])
        c.take(c.brain.on_command_result(stop["id"], False, "refused"))
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "running", "running"])
        self.assertNotIn("ended", c.brain.tasks[1])
        self.assertFalse(c.brain.tasks[1].get("told"))
        said = c.spoken_up()
        self.assertEqual([w for w in said if "couldn't stop" in w], ["I couldn't stop the report in time."])
        c.agent_over(2)                              # and it ends like any other job
        c.turn("", "completed", "The report is ready.")
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "completed", "running"])

    def test_a_stop_the_chat_accepts_stays_stopped_and_says_nothing_more(self):
        c = self.three()
        c.hear("stop the report", "Okay, I'll stop the report.", {"name": "stop_work", "input": {"job": 2}})
        c.take(c.brain.on_command_result(c.ops[-1]["id"], True))
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "cancelled", "running"])
        self.assertEqual([w for w in c.spoken_up() if "stop the report" in w], [])

    def test_stop_everything_reaches_the_agents_although_the_chats_own_turn_is_over(self):
        c = self.three()
        c.hear("stop all the work", "Okay, stopping everything.", {"name": "stop_work", "input": {}})
        self.assertEqual(c.ops[-1]["op"], "stop_background")
        c.hear("stop")
        self.assertIn("Should the work stop too?", c.says[-1])

    def test_two_that_end_together_in_one_report_are_told_once(self):
        c = self.three()
        for n in (1, 2):
            c.jobs[n - 1].update(ended=True, outcome="completed")
        c.state()
        c.turn("", "completed", "The building and the report are ready.")
        self.assertEqual([t["state"] for t in c.brain.tasks], ["completed", "completed", "running"])
        self.assertEqual(len(c.reports), 1)
        self.assertEqual(sorted(c.reports[0]["tasks"]), [1, 2])

    def test_two_jobs_that_end_together_with_a_report_each_get_their_own_report(self):
        c = Chat()
        c.start("make a building", "the building")
        c.start("make a report", "the feasibility report")
        for n in (1, 2):
            c.jobs[n - 1].update(ended=True, outcome="completed")
        c.state()
        c.turn("", "completed", "The building: 26 floors, G plus 25.")
        c.turn("", "completed", "The feasibility report: one page, 180 homes.")
        c.wait(2)
        results = sorted(r["result"] for r in c.reports)
        self.assertEqual(len(c.reports), 2, results)
        self.assertEqual([t["result"] for t in c.brain.tasks], ["The building: 26 floors, G plus 25.", "The feasibility report: one page, 180 homes."])

    def test_a_report_written_while_a_change_is_not_yet_taken_up_is_still_the_report(self):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("make it taller", "Right.", change(1, "make the building G plus 25"))
        c.wait(4)                                     # the change has gone, the chat has not taken it up (no run for it)
        c.agent_over(1)
        c.turn("", "completed", "The building: 26 floors.")
        c.wait(REPORT_WAIT_SECS + 2)
        self.assertEqual((c.brain.tasks[0]["state"], c.brain.tasks[0]["result"]), ("completed", "The building: 26 floors."))
        self.assertEqual([r["result"] for r in c.reports], ["The building: 26 floors."])

    def test_a_call_that_starts_while_agents_of_the_last_call_still_run_never_reuses_their_numbers(self):
        c = Chat()
        c.jobs.append({"id": "old1", "name": "Job 1: the old building", "activity": "working"})
        c.jobs.append({"id": "old2", "name": "Job 2: the old report", "activity": "working"})
        c.state()
        c.start("make a new report", "the new report")
        self.assertEqual(c.brain.tasks[0]["n"], 3)
        self.assertIn('"Job 3: the new report"', c.sends[-1]["job"])
        self.assertEqual(c.brain.child_of(c.brain.tasks[0])["id"], "a3")        # its own agent, not an old one
        c.jobs[0].update(ended=True, outcome="completed")                     # an old agent ends: the new job is not touched
        c.state()
        c.wait(3)
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        self.assertEqual(c.reports, [])

    def test_an_agent_that_waits_for_the_owners_permission_keeps_its_job_open_and_the_answer_goes_to_the_permission(self):
        c = self.three()
        c.approvals = [{"id": "i#9", "kind": "bash", "detail": "run the lint"}]
        c.runs.append({"id": "t9", "messageId": "m-x", "status": "waiting", "activity": "", "result": "", "error": ""})
        c.state()
        c.wait(30)
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "running", "running"])
        self.assertEqual(c.reports, [])
        c.approvals = []
        c.runs[-1]["status"] = "completed"
        c.state()
        c.agent_over(1)
        c.turn("", "completed", "The building: done.")
        self.assertEqual(c.brain.tasks[0]["state"], "completed")

    def test_a_progress_note_waits_until_the_owner_has_been_quiet_a_while(self):
        c = Chat()
        c.start("make a building", "the building")
        c.jobs[0]["activity"] = "Writing floor 9"
        c.state()
        c.wait(60)
        c.brain.drop(kind="progress")
        c.brain.tasks[0].pop("noted_at", None)
        c.hear("how is it going", "Still going.")
        c.brain.tasks[0]["running_at"] = c.clock.t - 100
        c.wait(5)
        self.assertEqual([q for q in c.brain.queue if q["kind"] == "progress"], [])     # the owner spoke 5 s ago
        c.wait(5)
        self.assertEqual(len([q for q in c.brain.queue if q["kind"] == "progress"]), 1)

    def test_a_report_that_is_never_written_does_not_leave_a_job_open_for_ever(self):
        c = self.three()
        c.agent_over(1)
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        c.wait(REPORT_WAIT_SECS + 1)
        self.assertEqual((c.brain.tasks[0]["state"], c.reports[0]["result"]), ("completed", "agent's own words"))   # without a new state

    def test_a_change_to_a_finished_job_opens_it_again(self):
        c = Chat()
        c.start("make a building", "the building")
        c.agent_over(1, "Building ready.")
        c.hear("make it taller", "", change(1, "make the building taller"))
        c.wait(4)
        self.assertEqual(c.brain.tasks[0]["state"], "queued")
        c.taken(1)
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        c.agent_over(1, "Building is taller.")
        self.assertEqual([r["result"] for r in c.reports], ["Building ready.", "Building is taller."])

    def test_a_quick_change_to_a_finished_job_gives_the_new_result_and_not_the_old_one(self):
        c = Chat()
        c.start("make a building", "the building")
        c.agent_over(1, "Building ready.")
        c.hear("call it Tower One", "", change(1, "call the building Tower One"))
        c.wait(4)
        c.turn("m-" + c.sends[-1]["id"], "completed", "The building is called Tower One now.")
        self.assertEqual([r["result"] for r in c.reports], ["Building ready.", "The building is called Tower One now."])

    def test_an_agent_the_chat_did_not_name_still_gives_the_report_and_not_the_first_words(self):
        c = Chat()
        c.hear("make a building", "", work("make a building", "the building"))
        c.wait(4)
        c.taken(1, name="Construct tower")
        c.wait(5); c.state()
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        c.agent_over(1, "Building ready.")
        self.assertEqual([r["result"] for r in c.reports], ["Building ready."])

    def test_a_job_the_chat_does_in_its_own_turn_ends_with_that_turn(self):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("what is in the notes file", "", work("what is in the notes file", "the notes file"))
        c.wait(4)
        c.turn("m-" + c.sends[-1]["id"], "completed", "Three notes.")
        self.assertEqual([t["state"] for t in c.brain.tasks], ["running", "completed"])
        self.assertEqual([r["result"] for r in c.reports], ["Three notes."])


class OneStopPerJob(unittest.TestCase):
    """Whoever orders it (the fixed rule, the model's stop_work line, a second reply), a job gets one stop, and a stop that has nothing
    to stop goes nowhere."""

    def jobs(self, agent_for_two=False, bare_poem=False):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("make a packing list", "", work("make a packing list", "the packing list"))
        c.wait(4)
        if agent_for_two:
            c.taken(2)
        else:
            c.runs.append({"id": "tp", "messageId": "m-" + c.sends[-1]["id"], "status": "running", "activity": "writing", "result": "", "error": ""})   # the chat does it itself
            c.state()
        if bare_poem:
            c.hear("make a poem", "", work("make a poem", "the poem"))
            c.wait(4)
            c.runs.append({"id": "tq", "messageId": "m-" + c.sends[-1]["id"], "status": "running", "activity": "writing", "result": "", "error": ""})
            c.state()
        else:
            c.start("make a poem", "the poem")
        return c

    def stops_sent(self, c):
        return [s for s in c.sends if s["text"].lower().startswith("stop")] + [o for o in c.ops if o["op"] in ("stop_background", "cancel_queued")]

    def test_two_replies_that_both_stop_the_same_job_send_one_stop(self):
        c = self.jobs()
        c.hear("never mind the packing list", "Dropped.", {"name": "stop_work", "input": {"job": 2}})
        c.hear("drop it", "Dropped.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(30)
        self.assertEqual([s["text"] for s in c.sends if "top" in s["text"]], ["Stop the packing list."])
        self.assertEqual(c.brain.tasks[1]["state"], "cancelled")

    def test_a_second_stop_after_the_first_has_gone_goes_nowhere(self):
        c = self.jobs()
        c.hear("never mind the packing list", "Dropped.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(30)
        next(r for r in c.runs if r["id"] == "tp")["status"] = "completed"       # the chat followed the stop: the job is over
        c.state()
        before = len(c.ops)
        c.hear("drop it", "Dropped.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(30)
        self.assertEqual(len(c.ops), before)
        self.assertEqual(len([s for s in c.sends if "top" in s["text"]]), 1)

    def test_a_stop_for_a_job_with_an_agent_that_is_stopped_twice_sends_one_command(self):
        c = self.jobs(agent_for_two=True)
        c.hear("stop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.hear("stop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(10)
        self.assertEqual([o["taskId"] for o in c.ops if o["op"] == "stop_background"], ["a2"])

    def test_a_stop_for_a_job_that_is_finished_or_unknown_goes_nowhere_and_never_starts_a_job(self):
        c = self.jobs()
        c.agent_over(1, "Building ready.")
        n_sends, n_tasks = len(c.sends), len(c.brain.tasks)
        c.hear("stop the building", "Okay.", {"name": "stop_work", "input": {"job": 1}})
        c.hear("stop number nine", "Okay.", {"name": "stop_work", "input": {"job": 9}})
        c.wait(30)
        self.assertEqual((len(c.sends), len(c.brain.tasks)), (n_sends, n_tasks))
        self.assertEqual(self.stops_sent(c), [])

    def test_a_stop_for_a_job_still_waiting_in_the_queue_only_takes_it_out(self):
        c = self.jobs()
        task = c.brain.tasks[1]
        task.update(state="queued", run_id="queued:q7")
        c.hear("never mind the packing list", "Dropped.", {"name": "stop_work", "input": {"job": 2}})
        c.runs[:] = [r for r in c.runs if r["id"] != "tp"]                     # the chat took the message out of its queue
        c.state()
        c.wait(10)
        self.assertEqual([o["runId"] for o in c.ops if o["op"] == "cancel_queued"], ["queued:q7"])
        self.assertEqual([s for s in c.sends if "top" in s["text"]], [])
        self.assertEqual(task["state"], "cancelled")

    def test_the_same_change_twice_in_one_turn_is_sent_once(self):
        c = self.jobs()
        c.hear("make the building taller", "Right.", change(1, "Make the building taller."), change(1, "Make the building taller."))
        c.hear("make the building taller", "Right.", change(1, "Make the building taller."))
        c.wait(10)
        self.assertEqual([s["text"] for s in c.sends].count("Make the building taller."), 1)


class StopThenSomethingElse(unittest.TestCase):
    fixture = OneStopPerJob.jobs
    stops = OneStopPerJob.stops_sent

    def test_a_stop_the_chat_did_not_follow_is_sent_again_after_20_s_by_a_new_order(self):
        c = self.fixture()
        c.hear("drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(5)
        c.hear("i said stop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(5)
        self.assertEqual(len([s for s in c.sends if "top" in s["text"]]), 1)          # within 20 s: still one
        c.wait(30)                                                                   # the job goes on all the while (its run is still running)
        c.hear("i said stop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(5)
        self.assertEqual(len([s for s in c.sends if "top" in s["text"]]), 2)          # a new order after 20 s: the stop goes again

    def test_the_same_job_again_after_a_stop_is_a_new_job_and_is_sent(self):
        c = self.fixture()
        c.hear("drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})        # the stop is still waiting in the gate
        c.hear("no, make the packing list after all", "Got it.", work("make a packing list", "the packing list"))
        c.wait(10)
        texts = [s["text"] for s in c.sends]
        self.assertEqual(texts.count("make a packing list"), 2, texts)           # the first, and the new one: not swallowed as "the same job"

    def test_a_change_after_a_stop_that_has_not_left_takes_the_stop_back_and_sends_the_change(self):
        c = self.fixture(bare_poem=True)
        c.hear("drop the poem", "Okay.", {"name": "stop_work", "input": {"job": 3}})
        c.hear("no wait, make it shorter instead", "Right.", change(3, "Make the poem shorter."))
        c.wait(10)
        texts = [s["text"] for s in c.sends]
        self.assertIn("Make the poem shorter.", texts)
        self.assertNotIn("Stop the poem.", texts)
        self.assertEqual(c.brain.tasks[2]["state"], "running")
        self.assertNotIn("stop_asked", c.brain.tasks[2])

    def test_a_change_after_a_stop_that_has_left_reopens_the_job(self):
        c = self.fixture(bare_poem=True)
        c.hear("drop the poem", "Okay.", {"name": "stop_work", "input": {"job": 3}})
        c.wait(5)
        self.assertEqual(c.brain.tasks[2]["state"], "cancelled")
        c.hear("no wait, make it shorter instead", "Right.", change(3, "Make the poem shorter."))
        c.wait(10)
        self.assertIn("Make the poem shorter.", [s["text"] for s in c.sends])
        self.assertNotEqual(c.brain.tasks[2]["state"], "cancelled")
        self.assertNotIn("stop_at", c.brain.tasks[2])

    def test_one_named_job_next_to_work_that_was_typed_stops_only_that_job(self):
        c = Chat()
        c.start("make a building", "the building")                                    # the only job of the call, with its agent
        c.runs.append({"id": "typed", "messageId": "typed-by-hand", "status": "running", "activity": "editing", "result": "", "error": ""})
        c.state()
        c.hear("stop the building", "Okay, I'll stop the building.", {"name": "stop_work", "input": {"job": 1}})
        self.assertEqual([o["op"] for o in c.ops if o["op"] in ("stop_background", "interrupt")], ["stop_background"])
        self.assertEqual([o.get("taskId") for o in c.ops if o["op"] == "stop_background"], ["a1"])      # by name, nothing else interrupted

    def test_one_job_alone_stops_its_agent_and_stop_everything_still_stops_everything(self):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("stop the building", "Okay.", {"name": "stop_work", "input": {"job": 1}})
        self.assertEqual([o.get("taskId") for o in c.ops if o["op"] == "stop_background"], ["a1"])      # its own agent: never the interrupt, which stops every agent of the chat
        c2 = Chat()
        c2.start("make a building", "the building")
        c2.runs.append({"id": "typed", "messageId": "typed-by-hand", "status": "running", "activity": "editing", "result": "", "error": ""})
        c2.state()
        c2.hear("stop everything", "Okay.", {"name": "stop_work", "input": {}})
        self.assertIn("interrupt", [o["op"] for o in c2.ops])

    def test_a_stop_for_a_job_that_is_already_over_is_told_as_it_is(self):
        c = Chat()
        c.start("make a packing list", "the packing list")
        c.start("make a poem", "the poem")
        c.agent_over(1, "Packing list ready.")
        out = c.hear("stop the packing list", "Okay, I'll stop the packing list.", {"name": "stop_work", "input": {"job": 1}})
        self.assertIn("The packing list was already finished.", c.says)
        # the model that already says so is not corrected twice
        n = len(c.says)
        c.hear("stop the packing list", "It already finished.", {"name": "stop_work", "input": {"job": 1}})
        self.assertEqual(len(c.says), n)
        # and the model is given the state to say it from
        self.assertIn("done", c.brain.jobs_text().split("\n")[0])


class GotItFirst(unittest.TestCase):
    """The model says "Got it, the <name>." first and writes the instruction line after it. The words must never claim work that did not start."""

    def test_got_it_is_heard_once_when_the_model_said_it_itself(self):
        c = Chat()
        c.hear("make a floor list", "Got it, the floor list.", work("make a floor list", "the floor list"))
        c.wait(4)
        said = c.spoken_up()
        self.assertEqual([s for s in c.says if "Got it" in s], [])             # nothing is added to the model's own words
        self.assertEqual([s["text"] for s in c.sends], ["make a floor list"])
        self.assertEqual(said, [])

    def test_got_it_without_a_valid_line_sends_the_owners_words_when_it_is_a_plain_order(self):
        c = Chat()
        c.hear("Make a floor list for the tower", "Got it, the floor list.")           # the line behind it is missing or broken
        c.wait(4)
        self.assertEqual([s["text"] for s in c.sends], ["Make a floor list for the tower"])
        self.assertEqual(c.brain.tasks[0]["n"], 1)
        self.assertNotIn(one_voice.NOT_STARTED, c.says)

    def test_got_it_without_a_valid_line_never_claims_work_for_anything_else(self):
        for said in ("Delete the old drafts", "Make it taller", "Hmm, that is a lovely tower"):
            c = Chat()
            c.hear(said, "Got it, the old drafts.")
            c.wait(4)
            self.assertEqual(c.sends, [], said)
            self.assertIn(one_voice.NOT_STARTED, c.says, said)

    def test_a_spoken_answer_that_starts_with_right_is_not_a_claim(self):
        c = Chat()
        c.hear("what is seventeen times six", "Right, seventeen times six is one hundred and two.")
        c.wait(4)
        self.assertEqual((c.sends, c.says), ([], []))

    def test_going_on_after_got_it_is_taken_into_the_waiting_job(self):
        c = Chat()
        c.hear("make a floor list", "Got it, the floor list.", work("make a floor list", "the floor list"))
        c.clock.t += 1.0
        c.hear("make a floor list for a G plus 22 tower", "Got it, the floor list.", work("make a floor list for a G plus 22 tower", "the floor list"))
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], ["make a floor list for a G plus 22 tower"])      # one job, with all the words


class ReportsTellTheirJob(unittest.TestCase):
    def two(self):
        c = Chat()
        c.start("make a building", "the G plus 22 building")
        c.start("make a report", "the feasibility report")
        return c

    def test_an_empty_report_is_told_by_the_jobs_name_never_as_that_is_finished(self):
        c = self.two()
        item = {"kind": "result", "tasks": [2], "result": "", "text": ""}
        c.brain.item_ready(item, "")
        self.assertEqual(item["text"], "I've finished the feasibility report. The answer is on screen.")
        failed = {"kind": "failed", "tasks": [1], "result": "", "text": ""}
        c.brain.item_ready(failed, None)
        self.assertEqual(failed["text"], "I couldn't finish the G plus 22 building. The details are on screen.")

    def test_the_old_sentence_only_when_there_really_is_no_name(self):
        c = self.two()
        item = {"kind": "result", "tasks": [], "result": "", "text": ""}
        c.brain.item_ready(item, "")
        self.assertEqual(item["text"], "That's finished. The answer is on screen.")
        unnamed = {"kind": "result", "tasks": [-1], "result": "", "text": ""}
        c.brain.item_ready(unnamed, "")
        self.assertEqual(unnamed["text"], "That's finished. The answer is on screen.")

    def test_a_report_that_names_none_of_its_jobs_gets_the_name_in_front_when_there_are_two_or_more_jobs(self):
        c = self.two()
        item = {"kind": "result", "tasks": [2], "result": "", "text": ""}
        c.brain.item_ready(item, "One page, 180 homes, and the plot works.")
        self.assertEqual(item["text"], "The feasibility report: One page, 180 homes, and the plot works.")
        both = {"kind": "result", "tasks": [1, 2], "result": "", "text": ""}
        c.brain.item_ready(both, "Both are ready.")
        self.assertEqual(both["text"], "The G plus 22 building and the feasibility report: Both are ready.")

    def test_a_report_that_names_its_job_or_a_single_job_call_is_left_as_it_is(self):
        c = self.two()
        item = {"kind": "result", "tasks": [2], "result": "", "text": ""}
        c.brain.item_ready(item, "The feasibility report is one page, 180 homes.")
        self.assertEqual(item["text"], "The feasibility report is one page, 180 homes.")
        alone = Chat()
        alone.start("make a building", "the building")
        one = {"kind": "result", "tasks": [1], "result": "", "text": ""}
        alone.brain.item_ready(one, "It has 23 floors.")
        self.assertEqual(one["text"], "It has 23 floors.")


class ReportsAndTheList(unittest.TestCase):
    def test_a_let_me_check_line_is_never_spoken_as_a_job_report(self):
        c = Chat()
        c.start("make a building", "the building")
        c.agent_over(1)
        c.turn("", "completed", "The building: 23 floors, G plus 22. All areas add up.")
        item = c.reports[-1]
        for promise in ("Let me look into that.", "By the way. Let me check.", "Okay, one moment.", "I'll check and get back to you."):
            item = dict(item)
            c.brain.item_ready(item, promise)
            self.assertNotRegex(item["text"].lower(), r"let me|one moment|i'?ll check", promise)
            self.assertIn("23 floors", item["text"], promise)
        c.brain.item_ready(item, "I've finished the building, it has 23 floors.")
        self.assertEqual(item["text"], "I've finished the building, it has 23 floors.")      # a real report is left as it is

    def test_a_failed_job_with_a_promise_for_a_report_says_it_failed(self):
        c = Chat()
        c.start("make a building", "the building")
        item = {"kind": "failed", "tasks": [1], "result": "", "text": ""}
        c.brain.item_ready(item, "Let me look into that.")
        self.assertEqual(item["text"], "I couldn't finish the building. The details are on screen.")

    def test_one_job_is_listed_once_in_what_is_left_even_when_its_words_sit_in_the_gate_again(self):
        c = Chat()
        c.start("make a file called summary that lists every file you made", "the summary file")
        c.brain._send("Make a file called summary, that lists every file you made", "steer", kind="new", title="the summary file")
        rows = [r for r in c.brain.jobs_text().splitlines() if "summary" in r]
        self.assertEqual(len(rows), 1, rows)

    def test_the_same_new_job_delivered_twice_in_a_minute_starts_one_job(self):
        c = Chat()
        c.start("make a file called summary that lists every file", "the summary file")
        c.take(c.brain._deliver("Make a file called summary, that lists every file", "steer", kind="new", title="the summary file"))
        self.assertEqual([t["n"] for t in c.brain.tasks], [1])
        self.assertEqual(len(c.sends), 1)


class NothingLostOrDoubled(unittest.TestCase):
    def test_a_job_and_a_question_in_one_breath(self):
        c = Chat()
        c.hear("Also make a report. Who is Narendra Modi?", "Got it, the report. He is the Prime Minister of India.", work("Make a report.", "the report"))
        self.assertEqual(c.says, [])                                 # the model's own words were spoken; nothing is added
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], ["Make a report."])
        self.assertEqual(c.says, [])

    def test_a_question_during_the_wait_does_not_lose_the_job(self):
        for spoken in ("He is the Prime Minister, as far as I know.", ""):          # the model forgot the job, or did not answer at all
            c = Chat()
            c.hear("make a report", "Got it, the report.", work("make a report", "the report"))
            c.clock.t += 0.5
            c.hear("who is Narendra Modi", spoken)
            c.wait(5)
            self.assertEqual([s["text"] for s in c.sends], ["make a report"])
            self.assertEqual(c.brain.tasks[0]["title"], "the report")

    def test_calling_it_off_during_the_wait_drops_it(self):
        for words in ("no wait, leave it", "never mind", "forget that"):
            c = Chat()
            c.hear("make a report", "Got it, the report.", work("make a report", "the report"))
            c.hear(words, "Okay.")
            c.wait(5)
            self.assertEqual(c.sends, [], words)

    def test_a_stop_still_reaches_a_chat_the_owner_has_left(self):
        from talk import Talk
        c = Chat()
        talk = Talk("h:1", lambda key: c.brain)
        talk.brain = object()
        self.assertEqual(len(talk.outputs_of(c.brain, [c.brain.command("stop_background", taskId="a1")])), 1)

    def test_two_jobs_in_one_breath_are_two(self):
        c = Chat()
        c.hear("make a building and a report", "", work("make a building", "the building"), work("make a report", "the report"))
        self.assertEqual(c.says, ["Got it, the building and the report."])
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], ["make a building", "make a report"])
        self.assertEqual([t["n"] for t in c.brain.tasks], [1, 2])

    def test_going_on_during_the_wait_takes_all_of_it_back(self):
        c = Chat()
        c.hear("make a building and a report", "", work("make a building", "the building"), work("make a report", "the report"))
        self.assertEqual(c.sends, [])
        c.hear("no, only the report", "", work("make a report", "the report"))
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], ["make a report"])

    def test_nothing_leaves_while_the_owner_speaks(self):
        c = Chat()
        c.hear("make a building", "", work("make a building", "the building"), work("make a report", "the report"))
        c.brain.voice_started()
        c.wait(20)
        self.assertEqual(c.sends, [])

    def test_the_same_job_heard_twice_is_one_job(self):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("make a building", "", work("Make a building.", "the building"))
        c.wait(5)
        self.assertEqual((len(c.sends), c.says[-1]), (1, "I'm on it already."))

    def test_a_start_that_fails_is_said_by_name(self):
        c = Chat()
        c.brain.on_reply("", [work("make a building", "the building")], "make a building")
        out = []
        while not SENT(out):
            c.clock.t += 0.1
            out = c.brain.tick()
        c.brain.on_command_result(SENT(out)[0]["id"], False, "busy")
        self.assertEqual(c.brain.tasks[0]["state"], "failed")
        self.assertIn("couldn't start on the building", c.brain.queue[-1]["text"])

    def test_a_change_that_fails_leaves_the_job_as_it_was(self):
        c = Chat()
        c.start("make a building", "the building")
        out = c.brain._deliver("taller", kind="change", job=1)
        c.brain.on_command_result(SENT(out)[0]["id"], False, "busy")
        c.state()
        self.assertEqual((c.brain.tasks[0]["state"], c.brain.tasks[0]["changes"]), ("running", []))
        self.assertIn("didn't go through", c.brain.queue[-1]["text"])

    def test_a_wrong_job_number_never_loses_the_words(self):
        c = Chat()
        for said, title in (("make a building", "the building"), ("write a report", "the report")):
            c.start(said, title)
        c.hear("make it blue", "", change(9, "make it blue"))
        c.wait(4)
        self.assertEqual(len(c.sends), 2)                                   # a number that is no job's attaches nothing; the owner is asked
        self.assertIn("Which one should I change, the building or the report?", c.says)
        c.hear("the report", "", change(2, "make the report blue"))
        c.wait(4)
        self.assertEqual((c.sends[-1]["text"], c.brain.tasks[1]["changes"]), ("make it blue", ["make it blue"]))     # their words, to the job named

    def test_what_was_waiting_when_the_call_broke_off_is_kept_all_of_it(self):
        c = Chat()
        c.hear("make a building and a report", "", work("make a building"), work("make a report"))
        self.assertEqual([u["text"] for u in c.brain.take_unsent()], ["make a building", "make a report"])


class TheSpokenCheck(unittest.TestCase):
    def test_only_the_dangerous_one_of_two_is_checked_and_got_it_is_not_said_for_it(self):
        c = Chat()
        c.hear("write a report and delete the old drafts", "", work("write a report", "the report"), work("delete the old drafts", "the old drafts"))
        self.assertEqual(c.says, ["Got it, the report."])
        c.wait(4)
        self.assertEqual([s["text"] for s in c.sends], ["write a report"])
        self.assertEqual(c.says[1:], ["Did you say delete the old drafts?"])
        c.brain.bot_started(); c.brain.bot_stopped(False)
        c.clock.t += 0.2
        c.hear("yes")
        c.wait(3)
        self.assertEqual([(s["text"]) for s in c.sends], ["write a report", "delete the old drafts"])
        self.assertEqual(c.brain.tasks[-1]["title"], "the old drafts")

    def test_two_dangerous_ones_are_asked_one_after_the_other(self):
        c = Chat()
        c.hear("delete the drafts and push the branch", "", work("delete the old drafts"), work("push the branch"))
        c.wait(4)
        self.assertEqual(c.says, ["Did you say delete the old drafts?"])
        c.brain.bot_started(); c.brain.bot_stopped(False)
        c.clock.t += 0.2
        c.hear("no")
        c.wait(6)
        self.assertEqual(c.says[-1], "Did you say push the branch?")
        self.assertEqual(c.sends, [])

    def test_a_waiting_permission_question_is_not_jumped(self):
        c = Chat()
        c.approvals = [{"id": "i#1", "kind": "other", "detail": "Bash"}]
        c.state()
        c.brain.asked = None
        c.brain.queue.clear()
        c.brain._send("run the tests", "steer", say=hold.ON_IT)
        c.wait(4)
        self.assertEqual(c.says, ["I'll do that next."])


class TheJobNote(unittest.TestCase):
    def test_it_stays_within_what_the_chat_takes(self):
        tasks = [{"n": n, "title": "a very long name for a job of this size " + str(n)} for n in range(1, 40)]
        self.assertLessEqual(len(one_voice.job_note("new", tasks[-1], tasks[:-1])), 2000)

    def test_a_name_that_cannot_be_said_is_none(self):
        self.assertEqual(one_voice.job_name("the feasibility report."), "the feasibility report")
        self.assertEqual(one_voice.job_name("x" * 60), "")
        self.assertEqual(one_voice.job_name(None), "")


if __name__ == "__main__":
    unittest.main()
