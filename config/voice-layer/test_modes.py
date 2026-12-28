"""Item 350, step 2: Normal and Listen and Done, switched during a call (the service half).
python -B -m unittest test_modes   (needs the voice environment's Python; no sound, no network)"""

import asyncio
import tempfile
import unittest

import bot
import services


async def _no_reply(*args, **kwargs):
    return
    yield  # a reply model that says nothing


bot.haiku.stream = _no_reply  # no model is called by these tests
bot.ARGS.data = tempfile.mkdtemp(prefix="voice-modes-test-")  # the timing log of a test goes to a folder of its own, never into the source


def layer(**choice):
    flags = services.Flags(services.choose(choice))
    services.strategies(services.choose(choice), flags)
    made = bot.VoiceLayer("t", flags=flags)
    said = []

    async def message(data):
        said.append(data)

    async def say(text, force=False):
        said.append(("say", text))

    made.message, made.say = message, say
    return made, flags, said


def run(coroutine):
    return asyncio.run(coroutine)


MODE = lambda said: [m["mode"] for m in said if isinstance(m, dict) and m.get("type") == "mode"]


class Switching(unittest.TestCase):
    def test_the_page_is_told_the_mode_once_it_first_speaks_and_every_call_starts_in_normal(self):
        made, flags, said = layer()
        run(made.client("page", {}))
        run(made.client("page", {}))
        self.assertEqual(MODE(said), ["normal"])

    def test_the_page_asks_and_is_told_the_truth(self):
        made, flags, said = layer()
        run(made.client("mode", {"mode": "listen-done"}))
        self.assertEqual((flags.mode, MODE(said)[-1]), ("listen-done", "listen-done"))
        run(made.client("mode", {"mode": "nonsense"}))  # anything else is Normal
        self.assertEqual((flags.mode, MODE(said)[-1]), ("normal", "normal"))

    def test_the_same_mode_again_changes_nothing_and_is_told_again(self):
        made, flags, said = layer()
        run(made.set_mode("normal"))
        self.assertEqual((flags.mode, MODE(said)), ("normal", ["normal"]))

    def test_by_voice_in_both_directions_with_a_short_word_back(self):
        made, flags, said = layer()
        run(made.heard("Switch to Listen and Done mode.", 0.0))
        self.assertEqual(flags.mode, "listen-done")
        self.assertIn(("say", "Listen and Done mode."), said)
        run(made.heard("please move to normal mode", 0.0))
        self.assertEqual(flags.mode, "normal")
        self.assertIn(("say", "Normal mode."), said)
        self.assertEqual(MODE(said), ["listen-done", "normal"])

    def test_the_spoken_phrase_goes_nowhere_else(self):
        made, flags, said = layer()
        run(made.heard("switch to listen and done mode", 0.0))
        self.assertFalse(made.brain.reply_pending)
        self.assertIsNone(made.pending)
        self.assertEqual(made.brain.queue, [])

    def test_a_switch_drops_a_press_that_is_open(self):
        made, flags, said = layer(input="button")
        run(made.client("ptt_start", {}))
        self.assertTrue(made.button_down)
        run(made.client("mode", {"mode": "normal"}))
        self.assertFalse(made.button_down)
        self.assertEqual(flags.mode, "normal")

    def test_a_press_opens_a_button_turn_whose_request_leaves_at_done_and_an_ordinary_turn_does_not(self):
        made, flags, said = layer(input="button")
        run(made.client("ptt_start", {}))
        run(made.heard("run the tests", 0.0))
        self.assertTrue(made.brain.button)
        run(made.client("mode", {"mode": "normal"}))
        run(made.heard("run the tests again", 0.0))
        self.assertFalse(made.brain.button)

    def test_in_listen_and_done_a_command_waits_for_done_and_in_normal_it_acts_fast(self):
        async def go(choice):
            made, flags, said = layer(**choice)
            made.command_seen("stop listening")
            fast = made.fast
            if fast:
                fast.cancel()
            return fast is not None

        self.assertFalse(run(go({"input": "button"})))
        self.assertTrue(run(go({})))


TURNS = lambda said: [m for m in said if isinstance(m, dict) and m.get("type") == "turn"]


class TurnMessages(unittest.TestCase):
    """The page is told when a turn opens and closes, whoever opened it (item 355 opens turns by voice with by="voice")."""

    def test_open_done_and_cancel_are_told_with_who_did_it(self):
        for choice in ({}, {"input": "button"}):
            made, flags, said = layer(**choice)
            run(made.button("ptt_start", by="voice"))
            run(made.button("ptt_end", by="voice"))
            run(made.button("ptt_start"))
            run(made.button("ptt_cancel"))
            self.assertEqual(TURNS(said), [
                {"type": "turn", "open": True, "by": "voice"}, {"type": "turn", "open": False, "by": "voice", "ended": "done"},
                {"type": "turn", "open": True, "by": "button"}, {"type": "turn", "open": False, "by": "button", "ended": "cancel"}])

    def test_a_cancel_with_nothing_open_says_nothing(self):
        made, flags, said = layer()
        run(made.button("ptt_cancel"))
        self.assertEqual(TURNS(said), [])

    def test_the_page_message_path_is_the_same_method(self):
        made, flags, said = layer()
        run(made.client("ptt_start", {}))
        self.assertEqual(TURNS(said), [{"type": "turn", "open": True, "by": "button"}])


class ManualTurnInNormal(unittest.TestCase):
    """Step 3: in Normal, the Listen button takes one turn by hand; the call goes on in Normal afterwards."""

    def test_a_press_in_normal_is_one_manual_turn_and_the_mode_stays_normal(self):
        made, flags, said = layer()
        run(made.client("ptt_start", {}))
        self.assertTrue(flags.manual)
        self.assertTrue(flags.active)
        self.assertEqual(flags.mode, "normal")

    def test_the_turn_ending_ends_the_manual_turn(self):
        made, flags, said = layer()

        async def go():
            await made.client("ptt_start", {})
            await flags.button_stop.handle_user_turn_started()
            await flags.button_stop.handle_user_turn_stopped()  # however the turn ended: Done, a cancel, a pause
        run(go())
        self.assertFalse(flags.manual)
        self.assertFalse(flags.active)

    def test_cancel_ends_it_at_once(self):
        made, flags, said = layer()
        run(made.client("ptt_start", {}))
        run(made.client("ptt_cancel", {}))
        self.assertFalse(flags.manual)
        self.assertFalse(made.button_down)

    def test_a_press_that_opened_no_turn_cannot_leave_normal_deaf(self):
        made, flags, said = layer()
        services.SETTLE, old = 0.01, services.SETTLE
        try:
            async def go():
                await made.client("ptt_start", {})
                await made.client("ptt_end", {})
                await asyncio.sleep(0.1)
            run(go())
        finally:
            services.SETTLE = old
        self.assertFalse(flags.manual)

    def test_the_aggregators_turn_timer_follows_a_manual_turn(self):
        made, flags, said = layer()
        timers = []
        flags.on_active = timers.append
        run(made.client("ptt_start", {}))
        flags.set_manual(False)
        self.assertEqual(timers, [True, False])

    def test_a_manual_turn_request_leaves_at_done(self):
        made, flags, said = layer()
        run(made.client("ptt_start", {}))
        run(made.heard("run the tests", 0.0))
        self.assertTrue(made.brain.button)


if __name__ == "__main__":
    unittest.main()
