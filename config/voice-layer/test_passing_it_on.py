"""Item 344: "Checking that, I'll get back to you" is not said before the request has left; "Passing it on" is said once, when it leaves.
python -B -m unittest test_passing_it_on   (no sound, no network, a controlled clock; uses the clock simulation of test_whole_utterance)"""

import unittest

import hold
from test_whole_utterance import Sim


class PassingItOn(unittest.TestCase):
    def test_said_once_at_the_moment_the_request_leaves_and_never_before(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(15)
        self.assertEqual(len(sim.sends), 1)
        self.assertEqual(len(sim.says), 1)
        send_at, say_at = sim.sends[0][0], sim.says[0][0]
        self.assertEqual(sim.says[0][1], hold.PASSING_IT_ON)
        self.assertEqual(send_at, say_at)                        # the same moment, not earlier, not later

    def test_a_request_in_two_parts_leaves_once_and_says_it_once(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("and then fix the lint errors", 5.4, 2.0)
        sim.play(25)
        self.assertEqual(len(sim.sends), 1)
        self.assertEqual([w for _, w in sim.says], [hold.PASSING_IT_ON])
        self.assertEqual(sim.sends[0][0], sim.says[0][0])

    def test_two_requests_say_it_twice_each_when_it_leaves(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.say("also look at the readme", 9.0, 1.5)
        sim.play(30)
        self.assertEqual(len(sim.sends), 2)
        self.assertEqual([t for t, _ in sim.says], [t for t, _ in sim.sends])

    def test_nothing_is_said_while_a_request_waits(self):
        sim = Sim()
        sim.say("run the tests on the voice folder", 1.0, 2.5)
        sim.play(5.0)                                            # reply written, the silence has not passed
        self.assertEqual(sim.sends, [])
        self.assertEqual(sim.says, [])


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
