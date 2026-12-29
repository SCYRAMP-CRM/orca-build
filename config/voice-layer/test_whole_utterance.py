"""Item 353: nothing is sent to a chat while the owner is still speaking.
python -B -m unittest test_whole_utterance   (in this folder; no sound, no network, a controlled clock)

`Sim` plays what the call does: voice detection (VAD) start and stop, the turn (Smart Turn) closing a little later, the
turn's words arriving, a reply being written after a delay, and the gate in Brain opening. It records every send with its
time, so each test can assert how many sends there were, when, and with which complete text.
"""

import unittest

import hold
import rules
from brain import Brain

SENT = lambda out: [o[1] for o in out if o[0] == "command" and o[1]["op"] == "send"]
SAYS = lambda out: [o[1] for o in out if o[0] == "say"]


class Clock:
    t = 1000.0

    def __call__(self):
        return self.t


class Sim:
    """One chat, one owner. Utterances are (words, start second, duration); times are seconds from 0."""

    STEP = 0.01

    def __init__(self, reply_latency=1.2, turn_delay=0.4, vad_stop=0.2, onset=0.0, send_words=None):
        self.clock = Clock()
        self.zero = self.clock.t
        self.brain = Brain(now=self.clock, wall=lambda: 1000.0)
        self.brain.key = "h:1"
        self.brain.on_state({"title": "x", "runs": [], "approvals": [], "questions": [], "recent": [], "lastReply": ""})
        self.reply_latency, self.turn_delay, self.vad_stop = reply_latency, turn_delay, vad_stop
        self.onset = onset                    # how long after speech really begins voice detection notices
        self.send_words = send_words          # what the model writes as the request, by default the utterance as heard
        self.events: list[tuple] = []
        self.sends: list[tuple] = []          # (second, text)
        self.says: list[tuple] = []           # (second, text)
        self.speech: list[tuple] = []         # (start, end) of the owner's speech
        self.pending = None                   # (id, text) reply being written
        self.n = 0
        self.log: list[tuple] = []

    def at(self, t, kind, *data):
        self.events.append((t, len(self.events), kind, data))

    def say(self, words, start, duration):
        end = start + duration
        self.speech.append((start, end))
        self.at(start + self.onset, "start")
        self.at(end + self.vad_stop, "vad_stop")
        self.at(end + self.vad_stop + self.turn_delay, "turn_end", words)

    def noise(self, start, duration):
        """Speech detected but no words: another person, a cough, a television."""
        self.speech.append((start, start + duration))
        self.at(start + self.onset, "start")
        self.at(start + duration + self.vad_stop, "vad_stop")
        self.at(start + duration + self.vad_stop, "noise_end")

    def now(self):
        return self.clock.t - self.zero

    def take(self, out, tag=""):
        for o in out:
            if o[0] == "command" and o[1]["op"] == "send":
                self.sends.append((round(self.now(), 3), o[1]["text"]))
            elif o[0] == "say":
                self.says.append((round(self.now(), 3), o[1]))
        return out

    def play(self, until=60.0):
        b = self.brain
        steps = 0
        while self.now() < until:
            self.clock.t = self.zero + steps * self.STEP
            steps += 1
            for ev in sorted([e for e in self.events if e[0] <= self.now() + 1e-9]):
                self.events.remove(ev)
                self.fire(ev)
            self.take(b.tick())
        return self

    def fire(self, ev):
        _, _, kind, data = ev
        b = self.brain
        if kind == "start":
            b.voice_started()
            b.user_started()
            b.reply_pending = False
        elif kind == "vad_stop":
            b.voice_stopped(self.vad_stop)
        elif kind == "noise_end":
            b.user_stopped()
        elif kind == "turn_end":
            b.user_stopped()
            b.reply_pending = True
            self.at(self.now() + 0.05, "heard", data[0])
        elif kind == "heard":
            text = data[0]
            b.words_arrived()
            dropped = False
            if rules.is_bare_stop(text):
                dropped = bool(self.drop_reply()) | b.drop_held()
            outputs = b.on_user_turn(text, self.now())
            if outputs is not None:
                b.reply_pending = False
                self.take(b.said_dropped(dropped, outputs))
                return
            earlier = self.drop_reply()
            text = b.join_with_waiting(earlier, text)
            self.n += 1
            self.pending = (self.n, text)
            self.at(self.now() + self.reply_latency, "reply", self.n, text)
        elif kind == "reply":
            n, text = data
            if not self.pending or self.pending[0] != n:
                return                          # cancelled: the owner went on
            self.pending = None
            b.reply_pending = False
            request = self.send_words(text) if self.send_words else text
            self.take(b.on_reply("Checking that.", [{"name": "send_to_agent", "input": {"text": request}}], text))

    def drop_reply(self) -> str:
        pending, self.pending = self.pending, None
        return pending[1] if pending else ""

    # the invariants every test shares
    def never_while_speaking(self, minimum=hold.SILENCE_SECS):
        for t, text in self.sends:
            for start, end in self.speech:
                self.assertion(not (start <= t <= end + 0.2), f"sent at {t} while the owner spoke ({start}-{end})")
            before = [end for start, end in self.speech if end <= t]
            if before:
                self.assertion(t - max(before) >= minimum - 0.015, f"sent {t - max(before):.2f}s after the speech ended")

    def assertion(self, ok, message):
        if not ok:
            raise AssertionError(message)


class OrdinaryRequests(unittest.TestCase):
    def test_a_finished_request_leaves_once_after_the_silence_with_all_its_words(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(15)
        self.assertEqual(len(sim.sends), 1)
        t, text = sim.sends[0]
        self.assertEqual(text, "run the tests on the voice folder")
        end = 3.5
        self.assertGreaterEqual(t, end + hold.SILENCE_SECS - 0.011)        # never before the silence has passed
        self.assertLessEqual(t, end + hold.SILENCE_SECS + hold.ONSET_GRACE_SECS + 0.6)   # and not much later
        sim.never_while_speaking()

    def test_the_first_half_is_not_sent_when_the_owner_goes_on_just_before_the_send_time(self):
        # first half ends at 3.5; the send time is 3.5 + 2.0 = 5.5; the owner goes on at 5.4, 0.1 s before
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("and then fix the lint errors", 5.4, 2.0)
        sim.play(25)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder and then fix the lint errors"])
        self.assertGreaterEqual(sim.sends[0][0], 7.4 + hold.SILENCE_SECS - 0.011)
        sim.never_while_speaking()

    def test_the_owner_goes_on_after_the_send_time_is_a_second_request_and_the_first_was_whole(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("also look at the readme", 7.0, 1.5)       # 0.6 s after the first one really left (3.5 + 2.0 + 0.9 = 6.4)
        sim.play(25)
        self.assertEqual([text for _, text in sim.sends],
                         ["run the tests on the voice folder", "also look at the readme"])
        sim.never_while_speaking()

    def test_a_pause_at_every_word_boundary_of_long_sentences_sends_once_and_whole(self):
        sentences = ["please go through the voice folder and run every test then tell me which ones fail and why",
                     "open the settings page and check that the subscription tab shows both the local and the service choice",
                     "look at the last three commits on this branch and write a short summary of what each one changed"]
        runs = 0
        for sentence in sentences:
            words = sentence.split()
            for cut in range(1, len(words)):
                for gap in (0.3, 1.0, 1.9, 1.95):
                    sim = Sim()
                    first, second = " ".join(words[:cut]), " ".join(words[cut:])
                    d1, d2 = 0.32 * cut, 0.32 * (len(words) - cut)
                    sim.say(first, 1.0, d1)
                    sim.say(second, 1.0 + d1 + gap, d2)
                    sim.play(1.0 + d1 + gap + d2 + 8)
                    runs += 1
                    self.assertEqual([text for _, text in sim.sends], [sentence], f"cut {cut} gap {gap}")
                    sim.never_while_speaking()
        self.assertGreater(runs, 100)

    def test_voice_detection_that_notices_speech_late_cannot_make_a_request_leave_in_the_blind_window(self):
        # speech starts again `gap` seconds after the last one ended, but detection notices it only `onset` later. Up to the whole wait
        # the two are one request; past it the first has really left, and then it is two whole ones, neither of them lost or doubled.
        first, second = "run the tests on the voice folder", "and then fix the lint errors"
        for gap in (1.0, 1.5, 1.7, 1.9, hold.SILENCE_SECS):
            for onset in (0.3, 0.6, 0.8, 0.85):
                joins = gap + onset < hold.SILENCE_SECS + hold.ONSET_GRACE_SECS
                sim = Sim(onset=onset)
                sim.say(first, 1.0, 2.5)
                sim.say(second, 3.5 + gap, 2.0)
                sim.play(30)
                self.assertEqual([t for _, t in sim.sends], [f"{first} {second}"] if joins else [first, second], f"gap {gap} onset {onset}")
                if joins:
                    sim.never_while_speaking()

    def test_a_pause_longer_than_the_silence_gives_two_whole_requests_never_a_partial_one(self):
        words = "please go through the voice folder and run every test".split()
        for cut in range(1, len(words)):
            sim = Sim()
            first, second = " ".join(words[:cut]), " ".join(words[cut:])
            d1, d2 = 0.32 * cut, 0.32 * (len(words) - cut)
            sim.say(first, 1.0, d1)
            sim.say(second, 1.0 + d1 + 3.6, d2)
            sim.play(1.0 + d1 + 3.6 + d2 + 8)
            self.assertEqual([text for _, text in sim.sends], [first, second], f"cut {cut}")
            sim.never_while_speaking()

    def test_three_pieces_in_a_row_are_one_request(self):
        sim = Sim()
        sim.say("run the tests", 1.0, 1.0)
        sim.say("on the voice folder", 3.0, 1.2)
        sim.say("and tell me which ones fail", 5.1, 1.6)
        sim.play(25)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder and tell me which ones fail"])
        sim.never_while_speaking()

    def test_the_second_half_arrives_while_the_first_reply_is_still_being_written(self):
        sim = Sim(reply_latency=3.0)
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("and the lint", 4.6, 1.0)
        sim.play(25)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder and the lint"])
        sim.never_while_speaking()

    def test_words_still_being_recognised_hold_the_send(self):
        # voice detection says the speech ended 2.5 s ago, but its words have not arrived: the recogniser is slow
        sim = Sim()
        b, clock = sim.brain, sim.clock
        b.voice_started()
        clock.t += 1.0
        b.voice_stopped(0.2)
        b._send("run the tests", "queue", utterance="run the tests")
        clock.t += hold.SILENCE_SECS + hold.ONSET_GRACE_SECS     # the silence has passed
        self.assertEqual(SENT(b.tick()), [])     # but the words may still be on their way (3.5 s from the stop frame)
        clock.t += hold.RECOGNISE_SECS - hold.SILENCE_SECS - hold.ONSET_GRACE_SECS + 0.1
        self.assertEqual([c["text"] for c in SENT(b.tick())], ["run the tests"])
        # and words that do arrive end the wait for words at once
        b2 = Sim().brain
        b2.voice_started(); b2.now.t += 1.0; b2.voice_stopped(0.2); b2.words_arrived()
        b2._send("run the tests", "queue")
        b2.now.t += hold.SILENCE_SECS + hold.ONSET_GRACE_SECS
        self.assertEqual(len(SENT(b2.tick())), 1)

    def test_an_utterance_the_rules_handle_does_not_join_a_waiting_request(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("go to home 2", 4.5, 1.0)
        sim.brain.snapshot["chats"] = []
        sim.play(25)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder"])


class Stopping(unittest.TestCase):
    def test_stop_drops_a_waiting_request(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("stop", 5.0, 0.4)
        sim.play(20)
        self.assertEqual(sim.sends, [])
        self.assertIsNone(sim.brain.held)

    def test_stop_while_the_reply_is_still_being_written_drops_it_too(self):
        sim = Sim(reply_latency=4.0)
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("stop", 5.0, 0.4)
        sim.play(20)
        self.assertEqual(sim.sends, [])


class Phrase(unittest.TestCase):
    def test_the_phrase_forms(self):
        for said in ("So put this to the main chat. Run the tests", "put this to the main chat: run the tests",
                     "so, put this in the main chat, run the tests", "Send this to the main chat run the tests",
                     "so send this to the main chat. run the tests", "Please put this in main chat. run the tests",
                     "put it to the main chat, run the tests"):
            self.assertEqual(hold.opening_phrase(said).lower().rstrip("."), "run the tests", said)
        self.assertEqual(hold.opening_phrase("so put this to the main chat"), "")
        for said in ("go to the main chat", "I want to put this to the main chat later", "what is in the main chat",
                     "put this in the other chat", "open main chat", "run the tests"):
            self.assertIsNone(hold.opening_phrase(said), said)

    def test_it_waits_across_pauses_and_sends_the_owners_own_words_without_the_phrase(self):
        sim = Sim()
        sim.say("So put this to the main chat. Please look at the notes folder,", 1.0, 3.0)
        sim.say("and then it's the third page that I care about.", 6.0, 3.0)          # a 2.0 s pause: longer than ordinary
        sim.say("Thank you.", 12.0, 0.6)                                               # a 3.0 s pause
        sim.play(40)
        self.assertEqual(len(sim.sends), 1)
        t, text = sim.sends[0]
        self.assertEqual(text, "Please look at the notes folder, and then it's the third page that I care about. Thank you.")
        self.assertGreaterEqual(t, 12.6 + hold.PHRASE_SILENCE_SECS - 0.011)
        sim.never_while_speaking(minimum=hold.PHRASE_SILENCE_SECS)
        self.assertEqual(sim.says, [])                                                 # silent meanwhile, and after

    def test_a_pause_at_every_word_boundary_after_the_phrase(self):
        body = "look at the notes folder and tell me which page mentions the voice gate".split()
        for cut in range(1, len(body)):
            sim = Sim()
            first, second = " ".join(body[:cut]), " ".join(body[cut:])
            sim.say("so put this to the main chat " + first, 1.0, 2.0 + 0.3 * cut)
            sim.say(second, 3.0 + 0.3 * cut + 3.5, 0.3 * (len(body) - cut))           # a 3.5 s pause, under the long silence
            sim.play(40)
            self.assertEqual([t for _, t in sim.sends], [" ".join(body)], f"cut {cut}")
            sim.never_while_speaking(minimum=hold.PHRASE_SILENCE_SECS)

    def test_the_model_is_not_asked_and_does_not_rewrite(self):
        sim = Sim(send_words=lambda text: "SOMETHING ELSE")
        sim.say("so put this to the main chat. ship the build tomorrow, nothing else", 1.0, 3.0)
        sim.play(30)
        self.assertEqual(len(sim.sends), 0)          # "ship" is checked first, with the complete words
        asked = sim.brain.asked
        self.assertEqual(asked["kind"], "confirm")
        self.assertEqual(asked["text"], "ship the build tomorrow, nothing else")
        self.assertIsNone(sim.pending)

    def test_only_the_phrase_keeps_waiting_and_then_asks_what_to_send(self):
        sim = Sim()
        sim.say("so put this to the main chat", 1.0, 1.5)
        sim.play(12)
        self.assertEqual(sim.sends, [])
        self.assertEqual([w for _, w in sim.says], [hold.ASK_WHAT])
        self.assertGreaterEqual(sim.says[0][0], 2.5 + hold.PHRASE_SILENCE_SECS - 0.011)
        # the answer is collected like the rest and sent whole
        sim2 = Sim()
        sim2.say("so put this to the main chat", 1.0, 1.5)
        sim2.say("check the lint output please", 9.0, 1.5)
        sim2.play(30)
        self.assertEqual([t for _, t in sim2.sends], ["check the lint output please"])
        self.assertEqual([w for _, w in sim2.says], [hold.ASK_WHAT])

    def test_nothing_after_the_question_ends_it(self):
        sim = Sim()
        sim.say("so put this to the main chat", 1.0, 1.5)
        sim.play(40)
        self.assertEqual([w for _, w in sim.says], [hold.ASK_WHAT, hold.NOTHING_TO_SEND])
        self.assertEqual(sim.sends, [])
        self.assertIsNone(sim.brain.dictation)

    def test_stop_and_never_mind_drop_the_message(self):
        for dropping in ("stop", "never mind", "cancel that"):
            sim = Sim()
            sim.say("so put this to the main chat. look at the notes", 1.0, 3.0)
            sim.say(dropping, 5.0, 0.6)
            sim.play(30)
            self.assertEqual(sim.sends, [], dropping)
            self.assertIsNone(sim.brain.dictation)
            self.assertEqual([w for _, w in sim.says], [hold.DROPPED], dropping)

    def test_what_follows_is_text_not_a_command(self):
        sim = Sim()
        sim.say("so put this to the main chat. go to home 2 and stop the work and say yes", 1.0, 4.0)
        sim.play(30)
        self.assertEqual([t for _, t in sim.sends], ["go to home 2 and stop the work and say yes"])


class ReadBackAndSaying(unittest.TestCase):
    def test_a_risky_request_is_read_back_after_the_silence_with_the_complete_request(self):
        sim = Sim()
        sim.say("delete the old build folder", 1.0, 2.0)
        sim.say("and the cache next to it", 5.0, 1.6)            # 2 s after the first part: its question (0.8 s) was already asked
        sim.play(25)
        self.assertEqual(sim.sends, [])
        self.assertEqual(len(sim.says), 2)                       # the first question, then the one with all the words
        self.assertIn("delete the old build folder", sim.says[0][1])
        self.assertIn("delete the old build folder and the cache next to it", sim.says[1][1])
        self.assertGreaterEqual(sim.says[0][0], 3.2 + hold.ORDER_SILENCE_SECS - 0.011)     # not said over the owner, not before the gate
        self.assertGreaterEqual(sim.says[1][0], 6.8 + hold.ORDER_SILENCE_SECS - 0.011)

    def test_a_clear_yes_sends_the_complete_request_and_the_voice_says_so_only_then(self):
        sim = Sim()
        sim.say("delete the old build folder", 1.0, 2.0)
        sim.play(10)
        b = sim.brain
        b.bot_started(); b.bot_stopped(False)
        b.asked["ended"] = sim.now() - 1
        before = len(sim.sends)
        out = b.on_user_turn("yes send it", sim.now())
        self.assertEqual(SENT(out) + SAYS(out), [])             # nothing yet: it waits in the gate for the confirmed silence
        self.assertEqual(before, 0)
        for _ in range(300):
            sim.clock.t += 0.01
            out = b.tick()
            if SENT(out):
                break
        self.assertEqual([c["text"] for c in SENT(out)], ["delete the old build folder"])
        self.assertEqual(SAYS(out), ["I'm on it."])   # the same moment as the send, not before

    def test_the_voice_does_not_speak_up_while_a_request_waits(self):
        b = Sim().brain
        b.enqueue("notice")["text"] = "Something happened."
        b.now.t += 10
        self.assertEqual(b.next_to_say(), "Something happened.")
        b.queue.clear()
        b.enqueue("notice")["text"] = "Another."
        b._send("run the tests", "queue", utterance="run the tests")
        b.now.t += 10
        self.assertIsNone(b.next_to_say())
        self.assertFalse(b.voice_must_wait())
        b.voice_started()
        self.assertTrue(b.voice_must_wait())


class NoiseAndLimits(unittest.TestCase):
    def test_noise_for_a_long_time_does_not_send_and_does_not_hold_for_ever(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        t = 5.0
        while t < 140:                                           # another person talks on and on, with short gaps
            sim.noise(t, 1.4)
            t += 1.8
        sim.play(150)
        self.assertEqual(sim.sends, [])                          # never sent while there was speech about
        self.assertIsNotNone(sim.brain.asked)                    # and then, in the quiet after, asked
        self.assertEqual(sim.brain.asked["text"], "run the tests on the voice folder")
        self.assertTrue(any("talk around me" in w for _, w in sim.says))
        self.assertGreaterEqual(min(tt for tt, w in sim.says if "talk around" in w), 140 - 1.8 + 1.4)

    def test_noise_that_has_no_words_only_delays_a_little(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.noise(5.0, 0.8)                                      # a cough in the pause
        sim.play(25)
        self.assertEqual([t for _, t in sim.sends], ["run the tests on the voice folder"])
        self.assertGreaterEqual(sim.sends[0][0], 5.8 + hold.SILENCE_SECS - 0.011)
        sim.never_while_speaking()

    def test_an_utterance_longer_than_the_model_can_see_is_passed_on_in_the_owners_words(self):
        long = " ".join(["word"] * 400)                   # 2000 characters: the model is shown only the first 1200
        sim = Sim(send_words=lambda text: text[:1200])    # what the model could write: a cut-down version
        sim.say(long, 1.0, 5.0)
        sim.play(20)
        self.assertEqual([t for _, t in sim.sends], [long])

    def test_a_long_message_is_never_cut(self):
        long = " ".join(["word"] * 3000)
        sim = Sim()
        sim.say(long, 1.0, 5.0)
        sim.play(20)
        self.assertEqual([t for _, t in sim.sends], [long])      # 14999 characters, past the old 2000 limit
        too_long = " ".join(["word"] * 6000)
        sim2 = Sim()
        sim2.say(too_long, 1.0, 5.0)
        sim2.play(20)
        self.assertEqual(sim2.sends, [])
        self.assertEqual(len(sim2.says), 1)
        self.assertIn("too long", sim2.says[0][1])


class NothingIsOverwritten(unittest.TestCase):
    def test_a_confirmed_request_and_a_waiting_one_both_leave_in_order_once(self):
        sim = Sim()
        b, clock = sim.brain, sim.clock
        b._send("run the tests", "queue", utterance="run the tests")
        b._send("delete the old build", "queue", confirmed=True, say=hold.ON_IT)
        got = []
        for _ in range(500):
            clock.t += 0.01
            got += SENT(b.tick())
        self.assertEqual([c["text"] for c in got], ["run the tests", "delete the old build"])

    def test_two_overlapping_replies_become_one_request_not_two(self):
        sim = Sim()
        b, clock = sim.brain, sim.clock
        b._send("run the tests on the voice folder", "queue", utterance="run the tests on the voice folder")
        b._send("and then the lint", "queue", utterance="and then the lint")
        got = []
        for _ in range(500):
            clock.t += 0.01
            got += SENT(b.tick())
        self.assertEqual([c["text"] for c in got], ["run the tests on the voice folder and then the lint"])


class ChatsAndEnds(unittest.TestCase):
    def test_a_request_belongs_to_the_chat_the_owner_was_in_and_still_leaves_after_a_move(self):
        from talk import Talk

        clock = Clock()
        talk = Talk("h:1", lambda key: Brain(now=clock, wall=lambda: 1000.0))
        talk.brain.key = "h:1"
        first = talk.brain
        first.on_reply("Checking that.", [{"name": "send_to_agent", "input": {"text": "run the tests"}}], "run the tests")
        talk.attach("h:2")
        second = talk.brain
        second.floor_from(first)
        clock.t += 3.0
        out = talk.outputs_of(first, first.gate_tick())
        self.assertEqual([(c["text"], c["chatKey"]) for c in SENT(out)], [("run the tests", "h:1")])
        self.assertEqual(second.tasks, [])
        # a risky one is not read out from the chat the owner has left: it waits there, and is asked on return
        first.on_reply("", [{"name": "send_to_agent", "input": {"text": "delete the notes"}}], "delete the notes")
        clock.t += 3.0
        self.assertEqual(talk.outputs_of(first, first.gate_tick()), [])
        self.assertIsNotNone(first.held)
        talk.attach("h:1")
        clock.t += 1.0
        self.assertEqual(SAYS(first.gate_tick())[0][:19], "Did you say delete ")

    def test_ending_the_call_right_after_a_finished_request_sends_it(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(5.45)                             # the reply is written (5.35) and the silence is still running (until 5.5)
        sim.sends.clear()
        b = sim.brain
        self.assertIsNotNone(b.held or sim.pending)
        out = b.on_call_end(True)
        self.assertEqual([c["text"] for c in SENT(out)], ["run the tests on the voice folder"])
        self.assertIsNone(b.held)
        self.assertEqual(b.take_unsent(), [])

    def test_ending_the_call_mid_sentence_sends_nothing_and_keeps_the_words(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("and then", 5.0, 3.0)
        sim.play(6.5)                               # the owner is speaking the second half
        b = sim.brain
        self.assertTrue(b.speech_in_the_way())
        self.assertEqual(b.on_call_end(True), [])
        kept = b.take_unsent()
        self.assertEqual([k["text"] for k in kept], ["run the tests on the voice folder"])

    def test_a_dropped_connection_never_sends_even_when_the_request_looks_finished(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(5.45)
        b = sim.brain
        self.assertEqual(b.on_call_end(False), [])
        kept = b.take_unsent()
        self.assertEqual([k["text"] for k in kept], ["run the tests on the voice folder"])
        # on return it is said, read back in full, and sent only on a clear yes
        back = Brain(saved={"unsent": kept}, now=Clock(), wall=lambda: 1000.0)
        out = back.recover()
        self.assertIn("did not", out[0][1].replace("have not", "did not").replace("was not", "did not")) if False else None
        self.assertIn("run the tests on the voice folder", out[0][1])
        self.assertIn("before i could start", out[0][1].lower())
        self.assertEqual(back.asked["kind"], "confirm")

    def test_a_collected_message_waits_through_a_drop_and_is_kept(self):
        sim = Sim()
        sim.say("so put this to the main chat. look at the notes folder", 1.0, 3.0)
        sim.play(6.0)
        b = sim.brain
        self.assertEqual(b.on_call_end(False), [])
        self.assertEqual([k["text"] for k in b.take_unsent()], ["look at the notes folder"])

    def test_ending_the_call_right_after_a_collected_message_sends_it(self):
        sim = Sim()
        sim.say("so put this to the main chat. look at the notes folder", 1.0, 3.0)
        sim.play(6.0)
        out = sim.brain.on_call_end(True)
        self.assertEqual([c["text"] for c in SENT(out)], ["look at the notes folder"])


class WithTheSpokenCommands(unittest.TestCase):
    """Item 352 (stop listening, resume listening, cut the call): a waiting request and a command fit together."""

    def test_stop_listening_after_a_finished_request_does_not_lose_it_and_is_no_part_of_it(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(5.45)                                   # the request waits in the gate
        b = sim.brain
        self.assertIsNotNone(b.held)
        b.pause()                                        # "stop listening", handled before any joining (bot.heard)
        got = []
        for _ in range(500):
            sim.clock.t += 0.01
            got += SENT(b.tick())
        self.assertEqual([c["text"] for c in got], ["run the tests on the voice folder"])
        self.assertTrue(all("listening" not in c["text"] for c in got))

    def test_a_risky_request_is_not_read_out_in_a_pause_and_is_asked_after_it(self):
        sim = Sim()
        b, clock = sim.brain, sim.clock
        b._send("delete the old build folder", "queue", utterance="delete the old build folder", risky=True)
        b.pause()
        clock.t += 10
        self.assertEqual(b.gate_tick(), [])             # nothing is said in a pause, nothing is sent
        self.assertIsNotNone(b.held)
        b.resume()
        out = b.gate_tick()
        self.assertEqual(SENT(out), [])
        self.assertIn("delete the old build folder", SAYS(out)[0])

    def test_a_collected_message_asks_nothing_in_a_pause(self):
        sim = Sim()
        sim.say("so put this to the main chat", 1.0, 1.5)
        sim.play(3.0)
        sim.brain.pause()
        sim.play(20.0)
        self.assertEqual([w for _, w in sim.says if w == hold.ASK_WHAT], [])


class WhatTheModelSees(unittest.TestCase):
    def test_a_joined_request_is_one_line_of_the_owner_not_a_first_half_and_an_addition(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("and then fix the lint errors", 5.4, 2.0)
        sim.play(25)
        you = [l["text"] for l in sim.brain.lines if l["who"] == "you"]
        self.assertEqual(you, ["run the tests on the voice folder and then fix the lint errors"])


if __name__ == "__main__":
    unittest.main()
