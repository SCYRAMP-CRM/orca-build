"""A call taken up again (item 357): the same device carries on silently, another device is told after the running sentence, an answer
that was cut stays in the chat and can be told again, and no other program can end the call at the voice service's door.
python -B -m unittest test_takeover   (needs the voice environment's Python; no sound, no network)"""

import asyncio
import os
import unittest
from unittest import mock

import bot
from test_live_in_bot import FakeLive, Reset, go, layer


def speaking(made, words):
    made.brain.line("voice", words)
    made.brain.bot_started()
    made.brain.tts_text(words)


class Kinds(unittest.TestCase):
    def test_a_takeover_is_named_by_kind_only(self):
        self.assertEqual(bot.takeover_kind("a" * 32, "a" * 32), "same-device")
        self.assertEqual(bot.takeover_kind("a" * 32, "b" * 32), "other-device")
        self.assertEqual(bot.takeover_kind("", "b" * 32), "unknown-device")


class HandOver(Reset):
    def setUp(self):
        super().setUp()
        bot.CUT.clear()

    def test_another_device_is_told_where_the_call_went_after_the_running_sentence(self):
        made, out = layer()
        order = []

        async def scenario():
            await made.reply("hello", made.generation, made.brain)
            out["frames"].clear()
            speaking(made, "The plan has three parts.")
            made.step_down()
            leaving = asyncio.create_task(made.hand_over("other-device"))
            await asyncio.sleep(0.3)
            order.append([f for f in out["frames"] if "TTSSpeak" in f])
            made.brain.bot_stopped(False)
            await asyncio.sleep(0.2)
            made.brain.bot_started()
            await asyncio.sleep(0.2)
            made.brain.bot_stopped(False)
            await asyncio.wait_for(leaving, 5)

        go(scenario())
        self.assertEqual(order, [[]])                                   # nothing is said over the running sentence
        self.assertEqual([f for f in out["frames"] if "TTSSpeak" in f], [f"TTSSpeakFrame:{bot.MOVED_SAID}"])
        self.assertNotIn("newer", bot.MOVED_SAID)
        self.assertIn({"type": "taken_over", "elsewhere": True}, out["said"])
        self.assertNotIn("InterruptionFrame", out["frames"])
        self.assertFalse(FakeLive.made[0].closed)                        # the connector's conversation is the new call's now

    def test_the_same_device_coming_back_is_not_spoken_to(self):
        made, out = layer()

        async def scenario():
            made.step_down()
            await asyncio.wait_for(made.hand_over("same-device"), 2)

        go(scenario())
        self.assertIn({"type": "taken_over", "elsewhere": False}, out["said"])
        self.assertEqual([f for f in out["frames"] if "TTSSpeak" in f], [])

    def test_a_call_that_stepped_down_takes_no_more_words_and_speaks_no_more(self):
        made, out = layer()

        async def scenario():
            made.step_down()
            await made.heard("send the report", 0.0)

        go(scenario())
        self.assertEqual(FakeLive.made, [])
        self.assertFalse(made.live_wanted())

    def test_an_answer_cut_off_stays_in_the_chat_and_the_next_call_can_tell_it_again(self):
        old, _ = layer()
        new, _ = layer()

        async def scenario():
            old.brain.key = new.brain.key = "h:cut"
            speaking(old, "The plan has three parts.")
            old.close()                                                  # the connection dropped in the middle of it
            await asyncio.sleep(0)

        go(scenario())
        self.assertIn("The plan has three parts.", [line["text"] for line in old.brain.lines])
        first = new.chat_first(new.brain)
        self.assertIn("cut off", first)
        self.assertIn("The plan has three parts.", first)
        self.assertIn("The plan has three parts.", new.chat_first(new.brain))     # also when the conversation is opened again

    def test_a_call_the_owner_ended_carries_nothing_over(self):
        made, _ = layer()

        async def scenario():
            speaking(made, "The plan has three parts.")
            await made.end_by_owner(wait=0.1)
            made.close()

        go(scenario())
        self.assertEqual(bot.CUT, {})


class Door(unittest.TestCase):
    def test_only_the_servers_own_route_may_end_a_call_at_the_voice_service(self):
        with mock.patch.dict(os.environ, {"VOICE_ROUTE_KEY": "k" * 20}):
            self.assertFalse(bot.route_allows({}))
            self.assertFalse(bot.route_allows({"x-voice-route": "other"}))
            self.assertTrue(bot.route_allows({"x-voice-route": "k" * 20}))
        with mock.patch.dict(os.environ, {"VOICE_ROUTE_KEY": ""}):
            self.assertTrue(bot.route_allows({}))                        # a test's own service has no route


if __name__ == "__main__":
    unittest.main()
