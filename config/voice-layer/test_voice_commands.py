"""The three spoken call commands (item 352): the fixed rules, and the paused state of a brain.
python -B -m unittest test_voice_commands"""

import unittest

import rules
from brain import Brain
from talk import Talk


class Commands(unittest.TestCase):
    def test_each_command_alone(self):
        for said, command in (("stop listening", rules.PAUSE), ("resume listening", rules.RESUME),
                              ("cut the call", rules.END), ("end the call", rules.END)):
            self.assertEqual(rules.call_command(said), command, said)

    def test_capitals_and_punctuation_are_ignored(self):
        for said in ("Stop listening.", "STOP LISTENING!", "stop, listening", "  Stop   Listening?  ", "Stop-listening", "“Stop listening”"):
            self.assertEqual(rules.call_command(said), rules.PAUSE, said)
        for said in ("Cut the call.", "CUT THE CALL", "cut, the call!", "End the call?", "end the call..."):
            self.assertEqual(rules.call_command(said), rules.END, said)
        self.assertEqual(rules.call_command("Resume listening."), rules.RESUME)

    def test_please_before_or_after(self):
        for said in ("please stop listening", "stop listening please", "Please, stop listening.", "Stop listening, please!",
                     "please stop listening please"):
            self.assertEqual(rules.call_command(said), rules.PAUSE, said)
        self.assertEqual(rules.call_command("Please cut the call"), rules.END)
        self.assertEqual(rules.call_command("end the call, please."), rules.END)
        self.assertEqual(rules.call_command("please resume listening"), rules.RESUME)

    def test_the_two_ways_the_recognition_wrote_cut_the_call_also_count(self):
        for said in ("Cut the caller.", "cut the coal", "please cut the caller"):
            self.assertEqual(rules.call_command(said), rules.END, said)
        for said in ("cut the caller with Ravi", "tell the caller to cut the coal"):
            self.assertIsNone(rules.call_command(said), said)

    def test_start_listening_resumes_like_resume_listening(self):
        for said in ("start listening", "Start listening.", "please start listening", "START LISTENING, please!"):
            self.assertEqual(rules.call_command(said), rules.RESUME, said)
        for said in ("start listening to the radio", "can you start listening", "start", "start it", "start listing", "start lessening"):
            self.assertIsNone(rules.call_command(said), said)

    def test_only_the_whole_sentence_counts(self):
        for said in ("Cut the call with Ravi short", "tell them to stop listening", "can you stop listening",
                     "stop listening to him", "I said stop listening", "stop listening and end the call", "end the call now",
                     "okay stop listening", "no stop listening", "stop listening please thanks", "please please stop", "hey cut the call",
                     "don't end the call", "do not stop listening", "end the call with Ravi", "cut the call short",
                     "should I cut the call", "resume listening to the song", "we should resume listening later"):
            self.assertIsNone(rules.call_command(said), said)

    def test_mishearings_and_other_words_do_nothing(self):
        for said in ("stop listing", "stop listen", "top listening", "stop lissening", "stopped listening", "stop the listening",
                     "resume listing", "resume list", "assume listening", "resume lessoning", "cut call", "cut a call", "cut the caller now",
                     "cut the cool", "cut the cal", "cut the calls", "cut the colour", "end call", "end of call", "end the cool", "and the call",
                     "send the call", "end the all", "hang up", "pause", "stop", "start", "um", "uh", "start now", "start talking",
                     "listening", "stop it", "quiet", "be quiet", "stop talking", "resume", "hello", "", "   ", "please"):
            self.assertIsNone(rules.call_command(said), repr(said))

    def test_the_two_modes_by_voice(self):
        for said in ("switch to Listen and Done mode", "Switch to listen and done mode.", "please switch to listen and done mode",
                     "move to Listen and Done mode", "switch to listen and done mode please", "Switch to Listen-and-Done mode!"):
            self.assertEqual(rules.call_command(said), rules.MODE_LISTEN, said)
        for said in ("switch to Normal mode", "Switch to normal mode.", "please move to normal mode", "move to Normal mode, please"):
            self.assertEqual(rules.call_command(said), rules.MODE_NORMAL, said)

    def test_the_mode_phrases_are_whole_sentences_only(self):
        for said in ("can you switch to normal mode", "switch to normal", "switch to listen and done", "switch to normal mode now",
                     "don't switch to normal mode", "I said switch to listen and done mode", "go to normal mode", "normal mode",
                     "switch to listen and done mode and end the call", "switch to hands free mode", "switch to button mode",
                     "swap to normal mode", "switch normal mode", "move to listen and mode"):
            self.assertIsNone(rules.call_command(said), said)

    def test_stop_keeps_its_meaning(self):
        # the existing bare stop is unchanged and none of the three commands is one
        for said in ("stop", "stop talking", "quiet", "pause"):
            self.assertTrue(rules.is_bare_stop(said), said)
        for said in ("stop listening", "resume listening", "cut the call", "end the call"):
            self.assertFalse(rules.is_bare_stop(said), said)

    def test_yes_to_read_a_reply(self):
        for said in ("yes", "Yes, please.", "yeah", "read it", "yes read it", "please read it", "read that out", "yes go ahead"):
            self.assertTrue(rules.confirms_reading(said), said)
        for said in ("no", "yes but not now", "okay", "sure", "don't read it", "maybe", "read it later", "what"):
            self.assertFalse(rules.confirms_reading(said), said)


def state(**more):
    return {"key": "a", "title": "T", "runs": [], "approvals": [], "questions": [], "chats": [], "lastReply": "", **more}


def approval(rid="r1"):
    return {"id": rid, "kind": "command", "detail": "ls", "answerable": True}


class PausedBrain(unittest.TestCase):
    def brain(self):
        clock = [100.0]
        brain = Brain(now=lambda: clock[0], wall=lambda: 1000.0)
        brain.key = "a"
        brain.clock = clock
        brain.on_state(state())
        return brain

    def test_nothing_is_said_in_a_pause(self):
        brain = self.brain()
        brain.on_state(state(approvals=[approval()]))
        brain.pause()
        brain.on_state(state(approvals=[approval()]))
        brain.enqueue("notice")["text"] = "Sorry."
        brain.clock[0] += 60
        self.assertIsNone(brain.next_to_say())
        brain.resume()
        brain.clock[0] += 5
        self.assertIsNotNone(brain.next_to_say())

    def test_an_answer_in_its_cancel_window_is_neither_given_nor_refused(self):
        brain = self.brain()
        brain.on_state(state(approvals=[approval()]))
        brain.clock[0] += 5
        self.assertIn("permission", brain.next_to_say())
        brain.asked["ended"] = brain.clock[0]
        brain.on_user_turn("yes", brain.clock[0] + 1)
        self.assertIsNotNone(brain.approving)
        brain.pause()
        brain.clock[0] += 30
        self.assertEqual(brain.tick(), [])
        self.assertIsNone(brain.approving)
        self.assertEqual([r for r in brain.records if r["by"] == "voice"], [])

    def test_words_in_a_pause_change_nothing(self):
        brain = self.brain()
        brain.pause()
        lines, turns = list(brain.lines), brain.user_turns
        self.assertEqual(brain.on_user_turn("yes allow it", 1.0), [])
        self.assertEqual(brain.on_user_turn("delete everything", 1.0), [])
        self.assertEqual((brain.lines, brain.user_turns, brain.tasks), (lines, turns, []))

    def test_no_progress_notes_in_a_pause(self):
        brain = self.brain()
        run = {"id": "run1", "messageId": "m1", "status": "running", "activity": "Reading the soil report"}
        brain.tasks.append({"n": 1, "id": "m1", "text": "x", "state": "running", "at": 1.0, "told": False, "run_id": "run1"})
        brain.on_state(state(runs=[run]))
        brain.pause()
        brain.clock[0] += 500
        brain.tick()
        self.assertEqual([q for q in brain.queue if q["kind"] == "progress"], [])
        brain.resume()
        brain.tick()
        brain.clock[0] += 70
        brain.tick()
        self.assertTrue([q for q in brain.queue if q["kind"] == "progress"])

    def test_resume_says_listening(self):
        brain = self.brain()
        brain.pause()
        out = brain.resume()
        self.assertEqual(out, [("say", "I'm listening.")])
        self.assertFalse(brain.paused)
        self.assertIsNone(brain.asked)

    def test_a_reply_that_came_in_is_offered_and_read_only_on_yes(self):
        brain = self.brain()
        brain.on_state(state(lastReply="old"))
        brain.pause()
        brain.on_state(state(lastReply="A fresh answer.", fullReply="A fresh answer."))
        out = brain.resume()
        self.assertEqual(out[0][1], "I'm listening. A reply came in. Shall I read it?")
        self.assertEqual(brain.asked["kind"], "offer")
        brain.asked["ended"] = brain.now()
        said = brain.on_user_turn("yes", brain.now() + 1)
        self.assertEqual(said, [("say", "A fresh answer.")])

    def test_no_or_something_else_does_not_read_it(self):
        for answer, expect in (("no", [("say", "Okay, it is on screen.")]), ("what is the weather", None)):
            brain = self.brain()
            brain.on_state(state(lastReply="old"))
            brain.pause()
            brain.on_state(state(lastReply="new"))
            brain.resume()
            brain.asked["ended"] = brain.now()
            self.assertEqual(brain.on_user_turn(answer, brain.now() + 1), expect, answer)
            self.assertIsNone(brain.asked)

    def test_nothing_new_nothing_offered(self):
        brain = self.brain()
        brain.on_state(state(lastReply="same"))
        brain.pause()
        brain.on_state(state(lastReply="same"))
        self.assertEqual(brain.resume(), [("say", "I'm listening.")])

    def test_a_finished_task_is_held_until_the_owner_says_yes(self):
        brain = self.brain()
        run = {"id": "run1", "messageId": "m1", "status": "running"}
        brain.tasks.append({"n": 1, "id": "m1", "text": "x", "state": "running", "at": 1.0, "told": False, "run_id": "run1"})
        brain.on_state(state(runs=[run]))
        brain.pause()
        out = brain.on_state(state(runs=[{**run, "status": "completed", "result": "Done it."}]))
        item = out[0][1]
        brain.item_ready(item, "It is finished.")
        brain.clock[0] += 60
        self.assertIsNone(brain.next_to_say())           # paused
        text = brain.resume()[0][1]
        self.assertIn("Shall I read it?", text)
        brain.clock[0] += 60
        self.assertIsNone(brain.next_to_say())           # offered, not read
        brain.asked["ended"] = brain.now()
        self.assertEqual(brain.on_user_turn("yes please", brain.now() + 1), [])
        brain.clock[0] += 5
        self.assertIn("It is finished", brain.next_to_say())

    def test_a_task_finished_in_a_pause_is_dropped_on_no_and_on_silence(self):
        for how in ("no", "silence"):
            brain = self.brain()
            run = {"id": "run1", "messageId": "m1", "status": "running"}
            brain.tasks.append({"n": 1, "id": "m1", "text": "x", "state": "running", "at": 1.0, "told": False, "run_id": "run1"})
            brain.on_state(state(runs=[run]))
            brain.pause()
            item = brain.on_state(state(runs=[{**run, "status": "completed", "result": "r"}]))[0][1]
            brain.item_ready(item, "Finished.")
            brain.resume()
            brain.asked["ended"] = brain.now()
            if how == "no":
                brain.on_user_turn("no", brain.now() + 1)
            else:
                brain.clock[0] += 100
                brain.tick()
            brain.clock[0] += 60
            self.assertIsNone(brain.next_to_say(), how)
            self.assertTrue(brain.tasks[0]["told"], how)

    def test_a_waiting_permission_is_told_and_asked_in_full_after_the_pause(self):
        brain = self.brain()
        brain.on_state(state(approvals=[approval()]))
        brain.clock[0] += 5
        brain.next_to_say()                      # asked before the pause
        brain.pause()
        brain.bot_stopped(True)                  # the voice was cut
        brain.on_state(state(approvals=[approval()]))
        out = brain.resume()
        self.assertEqual(out[0][1], "I'm listening. A permission question is waiting.")
        brain.clock[0] += 5
        self.assertIn("permission", brain.next_to_say())  # in full, as a new question
        self.assertEqual([c for c in brain.sent.values() if c["op"] == "approve"], [])

    def test_a_yes_said_before_the_pause_cannot_allow_after_it(self):
        brain = self.brain()
        brain.on_state(state(approvals=[approval()]))
        brain.clock[0] += 5
        brain.next_to_say()
        brain.asked["ended"] = brain.now()
        brain.pause()
        brain.resume()
        # "yes" now is not an answer to anything: the question is asked again first
        out = brain.on_user_turn("yes", brain.now() + 1)
        self.assertFalse([o for o in (out or []) if o[0] == "command"])
        self.assertIsNone(brain.approving)

    def test_the_pause_stays_through_a_move(self):
        made = {}

        def make(key):
            made[key] = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
            made[key].key = key
            return made[key]

        talk = Talk("a", make)
        talk.brain.pause()
        old, new = talk.attach("b")
        self.assertTrue(new.paused)
        new.on_state(state(key="b", lastReply="x"))
        self.assertIsNotNone(new.reply_mark)
        self.assertIsNone(new.next_to_say())
        new.paused = False
        self.assertEqual(new.resume(), [("say", "I'm listening.")])


if __name__ == "__main__":
    unittest.main()
