"""Item 357, part 3: a cancel. Whatever is waiting in the chat's queue is taken out of it, only the named job is stopped while others run or
wait (never the interrupt of the chat's turn), "I'm stopping X." is said only when something really went out, and a second "Drop it." does
nothing. python -B -m unittest test_cancel"""

import unittest

import one_voice
from brain import Brain
from test_jobs import Chat, work

STOP = {"name": "stop_work", "input": {}}


def two_jobs(packing_waits=False):
    """Job 1, the building, with its own agent; job 2, the packing list: a message waiting in the chat's queue, or the chat's own turn."""
    c = Chat()
    c.start("make a building", "the building")
    c.hear("make a packing list", "", work("make a packing list", "the packing list"))
    c.wait(4)
    mid = "m-" + c.sends[-1]["id"]
    if packing_waits:
        c.runs.append({"id": "queued:card9", "messageId": mid, "status": "queued", "activity": "", "result": "", "error": ""})
    else:
        c.runs.append({"id": "tp", "messageId": mid, "status": "running", "activity": "writing", "result": "", "error": ""})
    c.state()
    return c


def taken_out(c):
    """The chat took the waiting message out of its queue."""
    c.runs[:] = [r for r in c.runs if not str(r["id"]).startswith("queued:")]
    c.state()


def ops(c, *names):
    return [o for o in c.ops if o["op"] in names]


class Queue(unittest.TestCase):
    def test_a_job_that_is_a_waiting_message_is_taken_out_of_the_queue_and_nothing_is_sent(self):
        c = two_jobs(packing_waits=True)
        sends = len(c.sends)
        c.hear("Never mind the packing list. Drop it.", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 2}})
        taken_out(c)
        c.wait(8)
        self.assertEqual([o["runId"] for o in ops(c, "cancel_queued")], ["queued:card9"])
        self.assertEqual(len(c.sends), sends)                            # no "Stop ..." message into the queue behind the others
        self.assertEqual(ops(c, "interrupt", "stop_background"), [])
        self.assertEqual(c.brain.tasks[1]["state"], "cancelled")
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        self.assertEqual(c.says.count("I'm stopping the packing list."), 1)

    def test_the_same_when_the_model_wrote_no_line_at_all(self):
        c = two_jobs(packing_waits=True)
        c.hear("Never mind the packing list. Drop it.", "Dropped the packing list.")
        taken_out(c)
        c.wait(8)
        self.assertEqual([o["runId"] for o in ops(c, "cancel_queued")], ["queued:card9"])
        self.assertEqual(ops(c, "interrupt", "stop_background"), [])
        self.assertEqual(c.says.count("I'm stopping the packing list."), 1)

    def test_the_queued_message_is_found_in_the_chats_list_even_when_the_job_has_not_noted_its_run_yet(self):
        c = two_jobs(packing_waits=True)
        task = c.brain.tasks[1]
        task["run_id"], task["state"] = None, "sending"                   # the job has not yet taken the queued run's id
        c.hear("Drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        self.assertEqual([o["runId"] for o in ops(c, "cancel_queued")], ["queued:card9"])


class WhenTheChatDoesNotTakeItOut(unittest.TestCase):
    def test_a_message_still_in_the_queue_after_four_seconds_is_stopped_by_a_message(self):
        c = two_jobs(packing_waits=True)
        c.hear("Drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(2)
        self.assertEqual([s for s in c.sends if s["text"].startswith("Stop")], [])      # not yet: the chat may still take it out
        c.wait(8)
        self.assertEqual([s["text"] for s in c.sends if s["text"].startswith("Stop")], ["Stop the packing list."])
        self.assertEqual(ops(c, "interrupt"), [])
        c.wait(8)
        self.assertEqual(len([s for s in c.sends if s["text"].startswith("Stop")]), 1)          # once

    def test_a_refused_cancel_goes_to_the_message_at_once_and_says_so(self):
        c = two_jobs(packing_waits=True)
        c.hear("Drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        command = ops(c, "cancel_queued")[0]
        c.take(c.brain.on_command_result(command["id"], False, "It was already handed over."))
        c.wait(10)                                                      # the queued run is still there: the 4 s check must not send a second stop
        self.assertEqual([s["text"] for s in c.sends if s["text"].startswith("Stop")], ["Stop the packing list."])
        heard = c.spoken_up()
        self.assertFalse(any("would not take" in w or "the chat" in w.lower() or "already under way" in w for w in heard), heard)

    def test_a_job_that_started_in_the_meantime_is_stopped_by_a_message(self):
        c = two_jobs(packing_waits=True)
        c.hear("Drop the packing list", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.runs[:] = [r for r in c.runs if not str(r["id"]).startswith("queued:")]
        c.runs.append({"id": "started", "messageId": "m-" + c.sends[1]["id"], "status": "running", "activity": "", "result": "", "error": ""})
        c.state()
        c.wait(8)
        self.assertEqual([s["text"] for s in c.sends if s["text"].startswith("Stop")], ["Stop the packing list."])


class RestOfASentence(unittest.TestCase):
    FIRST = "Write a one page note about saving water at home."

    def job_just_left(self):
        """The first half has left for the chat; the owner's speech ended about 2 s ago."""
        c = Chat()
        c.hear(self.FIRST, "Got it, the water note.", work(self.FIRST, "the water note"))
        c.wait(1.3)
        self.assertEqual([s["text"] for s in c.sends], [self.FIRST])
        c.clock.t += 0.4
        return c

    def test_the_rest_of_a_sentence_goes_to_the_job_it_belongs_to_as_a_change(self):
        c = self.job_just_left()
        c.hear("in a file called water.", "Got it.")
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], [self.FIRST, "Add to the water note: in a file called water."])
        self.assertEqual(c.brain.tasks[0]["changes"], ["Add to the water note: in a file called water."])
        self.assertEqual(len(c.brain.tasks), 1)

    def test_not_when_the_new_speech_began_more_than_three_seconds_after_the_speech_that_gave_the_job(self):
        c = self.job_just_left()
        c.clock.t += 3.0
        c.hear("in a file called water.", "Okay.")
        c.wait(5)
        self.assertNotIn("Add to the water note: in a file called water.", [s["text"] for s in c.sends])

    def test_set_phrases_and_questions_and_orders_go_to_the_model_as_usual(self):
        for said in ("By the way, who won yesterday", "On second thought, forget it", "To be honest, I like it", "For now that is all",
                     "At the moment it's raining", "For example the roof", "In fact I changed my mind", "In that case leave it", "As I said before",
                     "With pleasure", "Of course", "On the other hand maybe not", "In the meantime make tea", "Where is the file?", "Make a poem about it"):
            c = self.job_just_left()
            before = len(c.sends)
            out = c.hear(said, "Okay.")
            c.wait(5)
            self.assertNotIn("Add to the water note", " ".join(s["text"] for s in c.sends), said)
            self.assertFalse(one_voice.is_continuation(said) and not said.endswith("?") and one_voice.is_set_phrase(said), said)

    def test_each_phrase_is_a_set_phrase(self):
        for said in ("By the way", "On second thought", "To be honest", "For now", "For example", "In fact", "At the moment", "In that case", "As I said",
                     "With pleasure", "Of course", "On the other hand", "and by the way, who won"):
            self.assertTrue(one_voice.is_set_phrase(said), said)
            self.assertFalse(one_voice.is_continuation(said + " something"), said)
        self.assertTrue(one_voice.is_continuation("in a file called water."))
        self.assertTrue(one_voice.is_continuation("for a housing project on one acre"))

    def test_the_repeat_of_a_sentence_held_back_as_the_same_job_holds_its_second_half_back_too(self):
        c = self.job_just_left()                                      # the whole sentence was sent a moment ago
        whole = self.FIRST.rstrip(".") + ", in a file called water."
        c.brain.tasks[0]["text"] = whole
        c.clock.t += 20.0
        c.hear(self.FIRST, "Got it.", work(whole, "the water note"))      # the same job again within 90 s: held back as the same job
        c.clock.t += 0.3
        c.hear("in a file called water.", "Got it, the file.", work("in a file called water.", "the file"))      # a model that makes a job of the half
        c.wait(5)
        self.assertEqual(len(c.sends), 1)                             # nothing more went out, not the first half, not the second
        self.assertEqual(len(c.brain.tasks), 1)


class DropItAsARequest(unittest.TestCase):
    def test_drop_it_is_never_a_request_when_the_model_writes_it_as_start_or_change_work(self):
        for line in (lambda: work("Drop it.", "the drop"), lambda: {"name": "change_work", "input": {"job": 2, "text": "Drop it."}},
                     lambda: {"name": "send_to_agent", "input": {"text": "Cancel that."}}):
            c = two_jobs()
            c.hear("Never mind the packing list.", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 2}})
            c.clock.t += 2.0
            c.hear("Drop it.", "Okay.", line())
            c.wait(5)
            texts = [s["text"] for s in c.sends]
            self.assertNotIn("Drop it.", texts)
            self.assertNotIn("Cancel that.", texts)
            self.assertEqual([x for x in texts if x.startswith("Stop")], ["Stop the packing list."])      # once; the second half sends nothing

    def test_with_one_stop_in_the_last_fifteen_seconds_nothing_more_is_sent_or_said(self):
        c = two_jobs()
        c.hear("Never mind the packing list.", "Okay.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(3)
        says, sends = len(c.says), len(c.sends)
        c.hear("Cancel that.", "Let me look into that.")
        c.wait(5)
        self.assertEqual((len(c.says), len(c.sends)), (says, sends))

    def test_a_request_still_held_is_dropped_as_today(self):
        c = Chat()
        c.hear("make a building", "Got it, the building.", work("make a building", "the building"))
        self.assertTrue(c.brain.held)
        c.clock.t += 0.3
        c.hear("Drop it.", "Okay.")
        self.assertFalse(c.brain.held)
        c.wait(5)
        self.assertEqual(c.sends, [])

    def test_drop_it_with_a_start_line_and_one_open_job_is_one_stop_and_with_several_asks_which(self):
        one = Chat()
        one.start("make a building", "the building")
        one.hear("Drop it.", "Okay.", work("Drop it.", "the drop"))
        self.assertEqual([o.get("taskId") for o in ops(one, "stop_background")], ["a1"])
        self.assertEqual(ops(one, "interrupt"), [])
        self.assertEqual(len(one.sends), 1)                              # nothing sent as a request
        self.assertIn("I'm stopping the building.", one.says)
        many = two_jobs()
        many.hear("Drop it.", "Okay.", work("Drop it.", "the drop"))
        many.wait(5)
        self.assertEqual(ops(many, "interrupt", "stop_background", "cancel_queued"), [])
        self.assertIn(one_voice.NOT_UNDERSTOOD, many.says)
        none = Chat()
        none.hear("Drop it.", "Okay.", work("Drop it.", "the drop"))
        none.wait(5)
        self.assertEqual((none.sends, none.ops), ([], []))

    def test_never_mind_after_a_plain_question_never_kills_the_only_running_job(self):
        for spoken_line in (None, "start", "change"):
            c = Chat()
            c.start("make a building", "the building")
            c.hear("Who is the mayor?", "The mayor is somebody I don't know.")
            n_ops, n_says = len(c.ops), len(c.says)
            lines = {None: [], "start": [work("Never mind.", "the thing")], "change": [{"name": "change_work", "input": {"job": 1, "text": "Never mind."}}]}[spoken_line]
            c.hear("Never mind.", "Okay.", *lines)
            c.wait(5)
            self.assertEqual(len(c.ops), n_ops, spoken_line)              # no command at all
            self.assertEqual(c.brain.tasks[0]["state"], "running", spoken_line)
            self.assertEqual(c.says[n_says:], [], spoken_line)           # and no extra words

    def test_forget_it_and_dont_send_it_with_a_start_line_stop_and_send_nothing(self):
        for phrase in ("Forget it.", "Forget that.", "Never mind."):
            c = Chat()
            c.start("make a building", "the building")
            n_ops = len(c.ops)
            c.hear(phrase, "Okay.", work(phrase, "the thing"))
            c.wait(5)
            self.assertEqual(len(c.ops), n_ops, phrase)

    def test_the_strong_phrases_with_a_start_line_stop_the_one_job(self):
        for phrase in ("Drop that.", "Cancel that.", "Cancel it.", "Cancel.", "Scrap that."):
            c = Chat()
            c.start("make a building", "the building")
            c.hear(phrase, "Okay.", work(phrase, "the thing"))
            self.assertEqual([o.get("taskId") for o in ops(c, "stop_background")], ["a1"], phrase)
            self.assertEqual(len(c.sends), 1, phrase)

    def test_never_mind_with_the_claim_dropped_it_and_no_line_is_settled_as_before(self):
        c = Chat()
        c.start("make a building", "the building")
        c.hear("Never mind.", "Dropped it.")
        self.assertEqual(len(ops(c, "stop_background")), 1)                 # the claim was a stop: the one open job, with nothing else running
        self.assertIn("I'm stopping the building.", c.says)

    def test_real_requests_that_start_with_the_same_words_still_go(self):
        for said, sent in (("Drop the second lift.", "Drop the second lift."), ("Cancel the green roof and use a flat one.", "Cancel the green roof and use a flat one.")):
            c = two_jobs()
            c.hear(said, "Got it.", work(sent, "the lift"))
            c.wait(5)
            self.assertIn(sent, [s["text"] for s in c.sends], said)


class NothingToDo(unittest.TestCase):
    PHRASES = ("There is nothing to do.", "There's nothing to do", "There are nothing more to do.", "There is nothing else to do.", "Nothing else to do.",
               "No need to do anything.", "That's all.")

    def test_a_sentence_that_ends_with_nothing_to_do_asks_for_nothing(self):
        for said in self.PHRASES:
            self.assertTrue(one_voice.is_not_an_order(said), said)
            c = two_jobs()
            n = len(c.sends)
            c.hear(said, "Let me look into that.")                                    # no line, a promise: still not forwarded raw
            c.wait(5)
            self.assertEqual(len(c.sends), n, said)
            d = two_jobs()
            d.hear(said, "Got it.", work(said, "nothing"))                            # the model makes a job of it: dropped
            d.wait(5)
            self.assertEqual(len(d.sends), n, said)

    def test_a_request_that_only_starts_with_those_words_still_goes(self):
        for said in ("There is nothing to do on the roof, so start with the basement.", "Nothing to do on the roof, start with the basement",
                     "No need to worry, just start with the roof", "That's all for the roof, now do the basement"):
            self.assertFalse(one_voice.is_not_an_order(said), said)
            c = two_jobs()
            c.hear(said, "Got it, the basement.", work(said, "the basement"))
            c.wait(5)
            self.assertIn(said, [s["text"] for s in c.sends], said)


class CopiedMarker(unittest.TestCase):
    MARK = "(They heard nothing of your last answer; forget it. What follows is the whole of what they said.)\n"

    def test_a_job_text_that_copies_the_voices_own_marker_line_is_still_no_request(self):
        for said in ("There is nothing to do.", "No need to do anything.", "Nothing else.", "That's all."):
            self.assertTrue(one_voice.is_not_an_order(self.MARK + said), said)
            self.assertTrue(one_voice.is_not_an_order('(They heard only this of your last answer: "Right, ten.")\n' + said), said)
            c = two_jobs()
            n = len(c.sends)
            c.hear(said, "Got it.", work(self.MARK + said, "nothing"))
            c.wait(5)
            self.assertEqual(len(c.sends), n, said)

    def test_the_owners_words_decide_whatever_the_model_wrote(self):
        c = two_jobs()
        n = len(c.sends)
        c.hear("No need to do anything.", "Got it, the roof.", work("Make the roof green", "the roof"))      # the model invents a job
        c.wait(5)
        self.assertEqual(len(c.sends), n)

    def test_a_real_request_with_the_marker_in_front_is_not_hurt(self):
        self.assertFalse(one_voice.is_not_an_order(self.MARK + "Make a roof plan."))
        self.assertFalse(one_voice.is_not_an_order(self.MARK + "There is nothing to do on the roof, so start with the basement."))


class MarkerLines(unittest.TestCase):
    """r11: a model that copies one of the voice's own marker lines into the text of a job: it is taken out before anything else looks at it."""
    LINES = {
        "heard only": '(They heard only this of your last answer: "Right, twenty-five floors for the building.")',
        "heard nothing": "(They heard nothing of your last answer; forget it. What follows is the whole of what they said.)",
        "cut short": "(Your last answer was cut short by what follows.)",
        "two things": "They said these two things one after the other, before you could answer the first. Take each as its own thing, unless the second plainly goes on from the first:",
    }

    def test_each_marker_line_is_taken_out_and_the_rest_goes(self):
        for name, line in self.LINES.items():
            c = two_jobs()
            c.hear("Make a roof plan.", "Got it, the roof plan.", work(line + "\nMake a roof plan.", "the roof plan"))
            c.wait(5)
            texts = [s["text"] for s in c.sends]
            self.assertIn("Make a roof plan.", texts, name)
            self.assertFalse(any("They heard" in t or "cut short" in t or "two things" in t for t in texts), (name, texts))

    def test_nothing_left_after_the_marker_is_no_request(self):
        for name, line in self.LINES.items():
            c = two_jobs()
            n = len(c.sends)
            c.hear("Hmm.", "Got it.", work(line, "the roof plan"))
            c.wait(5)
            self.assertEqual(len(c.sends), n, name)

    def test_the_rules_for_no_order_and_cancel_see_the_clean_words(self):
        for name, line in self.LINES.items():
            for said in ("There is nothing to do.", "No need to do anything.", "Drop it.", "Nothing else.", "That's all."):
                self.assertTrue(one_voice.is_not_an_order(line + " " + said) or Brain._is_cancel_phrase(line + " " + said), (name, said))
            c = two_jobs()
            n = len(c.sends)
            c.hear("No need to do anything.", "Got it.", work(line + "\nNo need to do anything.", "nothing"))
            c.wait(5)
            self.assertEqual(len(c.sends), n, name)

    def test_a_job_text_of_three_lines_keeps_its_line_breaks_with_and_without_a_marker(self):
        body = "Make a list:\n1. the roof\n2. the basement"
        self.assertEqual(one_voice.strip_markers(body), body)
        for name, line in self.LINES.items():
            self.assertEqual(one_voice.strip_markers(line + "\n" + body), body, name)
            self.assertEqual(one_voice.strip_markers(body + "\n" + line), body, name)
            self.assertEqual(one_voice.strip_markers("Make a list:\n" + line + "\n1. the roof\n2. the basement"), "Make a list:\n1. the roof\n2. the basement", name)
            self.assertEqual(one_voice.strip_markers(line + " Make a roof plan."), "Make a roof plan.", name)
        c = two_jobs()
        c.hear("Make a list", "Got it.", work(self.LINES["heard nothing"] + "\n" + body, "the list"))
        c.wait(5)
        self.assertIn(body, [s["text"] for s in c.sends])
        d = two_jobs()
        d.hear("Make a list", "Got it.", work(body, "the list"))
        d.wait(5)
        self.assertIn(body, [s["text"] for s in d.sends])

    def test_a_text_with_no_marker_is_not_touched(self):
        self.assertEqual(one_voice.strip_markers("Make a roof plan, (green), with 3 floors."), "Make a roof plan, (green), with 3 floors.")


class NoNeed(unittest.TestCase):
    def test_no_need_to_do_anything_is_no_request(self):
        c = Chat()
        c.start("make a roof plan", "the roof plan")
        c.hear("No need to do anything.", "Got it.", work("No need to do anything.", "nothing"))
        c.wait(5)
        self.assertEqual([s["text"] for s in c.sends], ["make a roof plan"])


class OnlyThisOne(unittest.TestCase):
    def check_never_interrupt(self, c, said, spoken, *actions):
        c.hear(said, spoken, *actions)
        c.wait(5)
        self.assertEqual(ops(c, "interrupt"), [], (said, c.ops))
        self.assertEqual([o for o in ops(c, "stop_background") if "taskId" not in o], [], said)           # never the "all background" stop
        self.assertEqual(c.brain.tasks[0]["state"], "running", said)

    def test_with_another_job_running_only_a_stop_by_name_or_task_id_goes_out(self):
        for number in (2, 1, None, 9):
            c = two_jobs()
            self.check_never_interrupt(c, "Never mind the packing list", "Dropped the packing list.", {"name": "stop_work", "input": {"job": number} if number else {}})
            self.assertEqual([s["text"] for s in c.sends if s["text"].startswith("Stop")], ["Stop the packing list."], number)

    def test_with_another_job_waiting_in_the_queue_the_same(self):
        c = two_jobs(packing_waits=True)
        c.hear("make a poem", "", work("make a poem", "the poem"))
        c.wait(4)
        c.runs.append({"id": "queued:card10", "messageId": "m-" + c.sends[-1]["id"], "status": "queued", "activity": "", "result": "", "error": ""})
        c.state()
        c.hear("Drop the poem", "Okay.", {"name": "stop_work", "input": {"job": 3}})
        c.wait(5)
        self.assertEqual([o["runId"] for o in ops(c, "cancel_queued")], ["queued:card10"])
        self.assertEqual(ops(c, "interrupt"), [])
        self.assertEqual(c.brain.tasks[2]["state"], "cancelled")
        self.assertNotEqual(c.brain.tasks[1]["state"], "cancelled")

    def test_a_job_with_an_agent_is_stopped_by_its_task_id_with_another_job_running(self):
        c = two_jobs()
        c.hear("Stop the building", "Okay.", {"name": "stop_work", "input": {"job": 1}})
        self.assertEqual([o.get("taskId") for o in ops(c, "stop_background")], ["a1"])
        self.assertEqual(ops(c, "interrupt"), [])
        self.assertEqual(c.brain.tasks[1]["state"], "running")

    def test_work_typed_on_screen_is_not_stopped_by_the_stop_of_one_job(self):
        c = Chat()
        c.start("make a building", "the building")
        c.runs.append({"id": "typed", "messageId": "typed-by-hand", "status": "running", "activity": "", "result": "", "error": ""})
        c.state()
        c.hear("Stop the building", "Okay.", {"name": "stop_work", "input": {"job": 1}})
        self.assertEqual(ops(c, "interrupt"), [])
        self.assertEqual([o.get("taskId") for o in ops(c, "stop_background")], ["a1"])


class SaidOnlyWhenSomethingWent(unittest.TestCase):
    def test_a_stop_that_is_already_on_its_way_says_nothing_more(self):
        c = two_jobs()
        c.hear("Drop the packing list", "Dropped the packing list.", {"name": "stop_work", "input": {"job": 2}})
        c.wait(3)
        said = c.says.count("I'm stopping the packing list.")
        self.assertEqual(said, 1)
        c.clock.t += 2.0
        c.hear("Drop it.", "Dropped.", dict(STOP))                          # the model wrote stop_work with no number
        c.wait(5)
        self.assertEqual(c.says.count("I'm stopping the packing list."), said)           # not said again
        self.assertEqual(len(ops(c, "interrupt")), 0)                      # and no second interrupt
        self.assertEqual(len([s for s in c.sends if s["text"].startswith("Stop")]), 1)

    def test_a_stop_without_a_number_never_means_everything_unless_the_owner_said_so(self):
        c = two_jobs()
        c.hear("Drop it.", "Dropped.", dict(STOP))                          # two jobs, no name: asked, nothing goes
        c.wait(5)
        self.assertEqual(ops(c, "interrupt", "stop_background", "cancel_queued"), [])
        self.assertIn("Which one should I stop, the building or the packing list?", c.says)
        c2 = two_jobs()
        c2.hear("Stop everything", "Okay, I'll stop everything.", dict(STOP))
        self.assertTrue(ops(c2, "interrupt", "stop_background"))

    def test_the_gate_says_it_only_when_a_message_really_leaves(self):
        c = two_jobs()
        c.brain._stop_job(c.brain.tasks[1], say=True)                      # waits in the gate with its words
        c.brain.tasks[1].update(state="completed")                         # the job ends before the stop leaves
        c.wait(5)
        self.assertEqual(c.says.count("I'm stopping the packing list."), 0)
        self.assertEqual([s for s in c.sends if s["text"].startswith("Stop")], [])


if __name__ == "__main__":
    unittest.main()
