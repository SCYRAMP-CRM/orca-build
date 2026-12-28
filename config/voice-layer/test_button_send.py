"""Item 350 on item 353: in Button mode the owner's Done sends at once; with Button mode off the gate is exactly item 353's.
python -B -m unittest test_button_send   (in this folder; no sound, no network, a controlled clock)

Plays what a call does with the button: a press (the turn opens), Done (the microphone closes, the turn ends a short time later
because the sound still on its way and the words still being recognised are waited for), the words, the reply being written, and
the gate in Brain."""

import unittest

import hold
from test_whole_utterance import Sim


class ButtonSim(Sim):
    def __init__(self, button=True, **kwargs):
        kwargs.setdefault("turn_delay", 0.35)   # the settle after Done: the sound on its way and the words being recognised
        super().__init__(**kwargs)
        self.brain.button = button
        self.button = button

    def drop_reply(self) -> str:
        if self.button:
            return ""                           # Button mode: a new press never cancels or joins an earlier request
        return super().drop_reply()

    def press(self, words, start, duration):
        self.say(words, start, duration)


class DoneSendsAtOnce(unittest.TestCase):
    def test_a_done_request_leaves_as_soon_as_its_reply_is_written_with_no_silence_wait(self):
        sim = ButtonSim(reply_latency=1.2)
        sim.press("run the tests on the voice folder", 1.0, 2.5)    # Done at 3.5
        sim.play(15)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder"])
        done = 3.5 + 0.2 + 0.35
        sent = sim.sends[0][0]
        self.assertLessEqual(sent, done + 0.05 + 1.2 + 0.25)         # the reply was written ~1.25 s after the words; then at once
        self.assertLess(sent, 3.5 + hold.SILENCE_SECS)                # well before the hands-free wait could even have ended

    def test_the_same_clip_with_button_mode_off_waits_as_item_353_does(self):
        sim = ButtonSim(button=False, reply_latency=1.2)
        sim.press("run the tests on the voice folder", 1.0, 2.5)
        sim.play(15)
        self.assertEqual(len(sim.sends), 1)
        self.assertGreaterEqual(sim.sends[0][0], 3.5 + hold.SILENCE_SECS - 0.011)

    def test_done_then_a_quick_new_press_are_two_requests_in_order_none_lost_none_joined(self):
        # the second press begins 0.15 s after the first Done, while the first reply is still being written
        sim = ButtonSim(reply_latency=1.2)
        sim.press("run the tests on the voice folder", 1.0, 2.5)
        sim.press("also open the readme", 3.85, 1.5)
        sim.play(20)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder", "also open the readme"])
        self.assertLess(sim.sends[0][0], 3.5 + hold.SILENCE_SECS)     # the first did not wait for the second to finish

    def test_with_button_mode_off_the_same_two_are_joined_as_before(self):
        sim = ButtonSim(button=False, reply_latency=1.2)
        sim.press("run the tests on the voice folder", 1.0, 2.5)
        sim.press("also open the readme", 3.85, 1.5)
        sim.play(20)
        self.assertEqual([text for _, text in sim.sends], ["run the tests on the voice folder also open the readme"])

    def test_done_closes_a_request_begun_with_so_put_this_to_the_main_chat(self):
        sim = ButtonSim()
        sim.press("so put this to the main chat the build is green and the tests pass", 1.0, 4.0)   # Done at 5.0
        sim.play(15)
        self.assertEqual([text for _, text in sim.sends], ["the build is green and the tests pass"])
        self.assertLess(sim.sends[0][0], 5.0 + 1.0)                    # hands-free would wait 4.0 s + 1.0 s

    def test_so_put_this_to_the_main_chat_with_button_mode_off_still_waits(self):
        sim = ButtonSim(button=False)
        sim.press("so put this to the main chat the build is green and the tests pass", 1.0, 4.0)
        sim.play(20)
        self.assertEqual(len(sim.sends), 1)
        self.assertGreaterEqual(sim.sends[0][0], 5.0 + hold.PHRASE_SILENCE_SECS - 0.011)

    def test_the_phrase_alone_then_done_asks_what_to_send_at_once_and_the_next_press_is_the_message(self):
        sim = ButtonSim()
        sim.press("so put this to the main chat", 1.0, 2.0)            # Done at 3.0
        sim.press("remember to rotate the keys on friday", 8.0, 2.5)   # the next press, Done at 10.5
        sim.play(25)
        self.assertEqual([text for _, text in sim.sends], ["remember to rotate the keys on friday"])
        self.assertTrue(any(hold.ASK_WHAT in said for _, said in sim.says))
        asked = [t for t, said in sim.says if hold.ASK_WHAT in said][0]
        self.assertLess(asked, 3.0 + 1.5)                              # asked at once, not after 4 s of silence
        self.assertLess(sim.sends[0][0], 10.5 + 1.2)


if __name__ == "__main__":
    unittest.main()
