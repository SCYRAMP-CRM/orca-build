"""Items 344 and 357: "I'm on it" is a promise that the work has started, so it is never said before the request has left. What was
understood ("Got it, the feasibility report") is true at once, and is said at once: the owner never waits in silence for the gate.
python -B -m unittest test_passing_it_on   (no sound, no network, a controlled clock; uses the clock simulation of test_whole_utterance)"""

import unittest

import hold
from test_whole_utterance import Sim


class PassingItOn(unittest.TestCase):
    def test_understood_is_said_at_once_and_the_request_still_waits_for_the_silence(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(15)
        self.assertEqual(len(sim.sends), 1)
        self.assertEqual([w for _, w in sim.says], ["Got it, the tests on the voice folder."])            # once: nothing more when it leaves
        self.assertLess(sim.says[0][0], 3.5 + hold.SILENCE_SECS)
        self.assertGreaterEqual(sim.sends[0][0], 3.5 + hold.SILENCE_SECS)

    def test_a_request_in_two_parts_leaves_once(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("and then fix the lint errors", 5.4, 2.0)
        sim.play(25)
        self.assertEqual(len(sim.sends), 1)

    def test_i_am_on_it_is_never_said_before_the_request_has_left(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("also look at the readme", 9.0, 1.5)
        sim.play(30)
        self.assertEqual(len(sim.sends), 2)
        self.assertFalse([w for _, w in sim.says if "on it" in w])

    def test_it_is_not_said_over_the_owner_but_when_the_request_leaves(self):
        sim = Sim()
        b = sim.brain
        b.voice_started()
        out = b.on_reply("", [{"name": "start_work", "input": {"text": "run the tests", "title": "the tests"}}], "run the tests")
        self.assertEqual(out, [])
        b.voice_stopped(0.2)
        said = []
        for _ in range(700):
            sim.clock.t += 0.01
            out = b.tick()
            said += [o[1] for o in out if o[0] == "say"]
            if said:
                self.assertEqual([o[0] for o in out], ["command", "say"])
                break
        self.assertEqual(said, ["I'm on it."])


class Acknowledgements(unittest.TestCase):
    def test_what_begins_like_a_promise_is_recognised(self):
        for words in ("Checking that, I'll get back to you.", "Okay, I'll check that now.", "Let me look into it.", "On it.",
                      "Sure, I will ask the chat.", "One moment, checking.", "I'm checking that for you"):
            self.assertTrue(hold.begins_like_acknowledgement(words), words)

    def test_an_answer_is_not(self):
        for words in ("The chat is working on the second task.", "Sure, the answer is four.", "It is half past four in London.",
                      "Nothing has failed so far.", "Two plus two is four."):
            self.assertFalse(hold.begins_like_acknowledgement(words), words)


if __name__ == "__main__":
    unittest.main()
