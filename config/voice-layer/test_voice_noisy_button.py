"""The noisy place and the button (item 350): choices, live changes, the turn strategies. Needs the voice environment's Python
(Pipecat is imported):  <venv>/Scripts/python.exe -B -m unittest test_voice_noisy_button"""

import asyncio
import unittest

import services
from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    InterimTranscriptionFrame,
    TranscriptionFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)


def run(coroutine):
    return asyncio.run(coroutine)


def started(strategy, **kwargs):
    """Records what the strategy reports instead of reaching a turn controller."""
    seen = []

    async def report_user_turn_started(**more):
        seen.append(more)

    strategy.report_user_turn_started = report_user_turn_started
    return seen


def words(text):
    return TranscriptionFrame(text, "", "2026-12-28T00:00:00Z")


class Choices(unittest.TestCase):
    def test_default_is_hands_free_and_not_noisy(self):
        out = services.choose({})
        self.assertEqual((out["input"], out["noisy"]), ("hands-free", "off"))

    def test_the_two_new_choices_are_taken_and_nothing_else(self):
        out = services.choose({"input": "button", "noisy": "on", "vad": "silero-relaxed"})
        self.assertEqual((out["input"], out["noisy"], out["vad"]), ("button", "on", "silero-relaxed"))
        out = services.choose({"input": "walkie", "noisy": "yes", "bogus": "1"})
        self.assertEqual((out["input"], out["noisy"]), ("hands-free", "off"))
        self.assertNotIn("bogus", out)

    def test_the_service_says_it_can_change_the_noisy_place_live(self):
        self.assertIn("live-noisy", services.options()["features"])


class Flags(unittest.TestCase):
    def flags(self, **more):
        return services.Flags(services.choose(more))

    def test_off_is_as_today(self):
        for interrupt in ("on", "words-2", "off"):
            f = self.flags(interrupt=interrupt, vad="silero-relaxed")
            self.assertEqual(f.interrupt_mode(), interrupt)
            self.assertEqual(f.vad_choice(), "silero-relaxed")

    def test_on_is_strict_and_two_words_unless_interruption_is_off(self):
        f = self.flags(noisy="on", interrupt="on", vad="silero-relaxed")
        self.assertEqual((f.interrupt_mode(), f.vad_choice()), ("words-2", "silero-strict"))
        self.assertEqual(self.flags(noisy="on", interrupt="off").interrupt_mode(), "off")

    def test_a_change_during_the_call_moves_the_voice_detection_and_back(self):
        f = self.flags(vad="silero-relaxed")
        params = []

        class Analyzer:
            def set_params(self, p):
                params.append((p.confidence, p.min_volume))

        f.analyzer = Analyzer()
        self.assertTrue(f.set_noisy(True))
        self.assertEqual(params[-1], (0.85, 0.7))
        self.assertFalse(f.set_noisy(True))  # no change, nothing to do
        self.assertTrue(f.set_noisy(False))
        self.assertEqual(params[-1], (0.5, 0.4))  # back to what the owner had chosen


class Modes(unittest.TestCase):
    def test_a_call_starts_in_normal_and_the_mode_changes_without_a_new_call(self):
        f = services.Flags(services.choose({}))
        told = []
        f.on_active = told.append
        self.assertEqual((f.mode, f.active), ("normal", False))
        self.assertTrue(f.set_mode("listen-done"))
        self.assertEqual((f.mode, f.active, told), ("listen-done", True, [True]))
        self.assertFalse(f.set_mode("listen-done"))  # no change, nothing told
        self.assertTrue(f.set_mode("normal"))
        self.assertEqual(told, [True, False])

    def test_a_manual_turn_in_normal_is_active_and_does_not_change_the_mode(self):
        f = services.Flags(services.choose({}))
        told = []
        f.on_active = told.append
        f.set_manual(True)
        self.assertEqual((f.mode, f.active), ("normal", True))
        f.set_manual(False)
        self.assertEqual((f.mode, f.active, told), ("normal", False, [True, False]))

    def test_in_listen_and_done_a_manual_turn_does_not_tell_twice(self):
        f = services.Flags(services.choose({"input": "button"}))
        told = []
        f.on_active = told.append
        f.set_manual(True)
        f.set_manual(False)
        self.assertEqual(told, [])

    def test_voice_detection_and_words_start_nothing_while_the_press_is_the_turn(self):
        f = services.Flags(services.choose({"input": "button"}))
        vad, words_start = services.LiveVADStart(f), services.LiveWordsStart(f)
        by_vad, by_words = started(vad), started(words_start)
        run(vad.process_frame(VADUserStartedSpeakingFrame()))
        run(words_start.process_frame(BotStartedSpeakingFrame()))
        run(words_start.process_frame(words("stop")))
        self.assertEqual((by_vad, by_words), ([], []))
        f.set_mode("normal")  # back to Normal: both work again at once
        run(vad.process_frame(VADUserStartedSpeakingFrame()))
        run(words_start.process_frame(words("stop")))
        self.assertEqual((len(by_vad), len(by_words)), (1, 1))


class Interruptions(unittest.TestCase):
    def setUp(self):
        self.flags = services.Flags(services.choose({}))

    def test_voice_detection_interrupts_only_when_the_mode_is_on(self):
        for noisy, interrupts in ((False, True), (True, False)):
            self.flags.set_noisy(noisy)
            s = services.LiveVADStart(self.flags)
            seen = started(s)
            run(s.process_frame(VADUserStartedSpeakingFrame()))
            self.assertEqual(seen, [{"enable_interruptions": interrupts}], noisy)

    def feed(self, strategy, *texts, speaking=True):
        async def go():
            if speaking:
                await strategy.process_frame(BotStartedSpeakingFrame())
            for t in texts:
                await strategy.process_frame(words(t))

        run(go())

    def test_off_one_word_interrupts_as_today(self):
        s = services.LiveWordsStart(self.flags)
        seen = started(s)
        self.feed(s, "hello")
        self.assertEqual(seen, [{"enable_interruptions": True}])

    def test_on_one_word_does_not_but_two_words_do(self):
        self.flags.set_noisy(True)
        s = services.LiveWordsStart(self.flags)
        seen = started(s)
        self.feed(s, "cough")
        self.assertEqual(seen, [])
        self.feed(s, "excuse me")
        self.assertEqual(len(seen), 1)

    def test_on_stop_alone_and_the_stop_words_still_interrupt(self):
        self.flags.set_noisy(True)
        for word in ("stop", "Stop.", "wait", "hold on", "no", "cancel", "enough", "pause", "quiet"):
            s = services.LiveWordsStart(self.flags)
            seen = started(s)
            self.feed(s, word)
            self.assertEqual(len(seen), 1, word)

    def test_on_with_the_voice_quiet_one_word_still_starts_a_turn(self):
        # only the bot's speech is protected: when it is not speaking, one word is a turn (as in "needs 2 words" today)
        self.flags.set_noisy(True)
        s = services.LiveWordsStart(self.flags)
        seen = started(s)
        self.feed(s, "hello", speaking=False)
        self.assertEqual(len(seen), 1)

    def test_the_switch_changes_a_running_strategy_at_once(self):
        s = services.LiveWordsStart(self.flags)
        seen = started(s)
        self.feed(s, "ah")
        self.assertEqual(len(seen), 1)
        self.flags.set_noisy(True)
        self.feed(s, "ah")
        self.assertEqual(len(seen), 1)
        self.flags.set_noisy(False)
        self.feed(s, "ah")
        self.assertEqual(len(seen), 2)

    def test_interruption_off_never_interrupts_with_either_switch(self):
        for noisy in (False, True):
            f = services.Flags(services.choose({"interrupt": "off", "noisy": "on" if noisy else "off"}))
            s = services.LiveWordsStart(f)
            seen = started(s)
            self.feed(s, "stop")
            self.assertEqual(seen, [{"enable_interruptions": False}])


class Button(unittest.TestCase):
    def test_nothing_heard_or_seen_starts_a_turn(self):
        s = services.ButtonStart()
        seen = started(s)

        async def go():
            await s.process_frame(VADUserStartedSpeakingFrame())
            await s.process_frame(words("hello there my friend"))
            await s.process_frame(InterimTranscriptionFrame("hello", "", "2026-12-28T00:00:00Z"))

        run(go())
        self.assertEqual(seen, [])

    def test_a_press_starts_a_turn_that_interrupts_the_voice(self):
        s = services.ButtonStart()
        seen = started(s)
        run(s.press())
        self.assertEqual(seen, [{"enable_interruptions": True}])

    def test_both_ways_of_taking_a_turn_are_always_there_and_the_flag_says_which_is_on(self):
        for choice in ({}, {"input": "button"}):
            f = services.Flags(services.choose(choice))
            strategies = services.strategies(services.choose(choice), f)
            self.assertEqual([type(s) for s in strategies.start], [services.LiveVADStart, services.LiveWordsStart, services.ButtonStart])
            self.assertEqual(len(strategies.stop), 2)
            self.assertIsInstance(strategies.stop[1], services.ButtonStop)
            self.assertIs(f.button_start, strategies.start[2])

    def test_a_turn_ends_on_the_first_stop_strategy_that_decides_not_on_all_of_them(self):
        # with Pipecat's default (ALL) the switched-off ordinary end, or the unused button end, would hold every turn open
        from pipecat.turns.user_turn_strategies import StrategyMode

        self.assertEqual(services.TURN_PARAMS.stop_mode, StrategyMode.FIRST)
        self.assertEqual(services.TURN_PARAMS.start_mode, StrategyMode.FIRST)

    def test_the_ordinary_stop_is_switched_off_while_the_owners_press_is_the_turn(self):
        f = services.Flags(services.choose({}))
        stop = services.strategies(services.choose({}), f).stop[0]
        seen = []

        async def decide(self_, frame):
            seen.append(frame)

        base = type(stop).__mro__[1]
        base.process_frame, old = decide, base.process_frame
        try:
            run(stop.process_frame(words("one")))
            f.set_mode("listen-done")
            run(stop.process_frame(words("two")))
            f.set_mode("normal")
            f.set_manual(True)
            run(stop.process_frame(words("three")))
            f.set_manual(False)
            run(stop.process_frame(words("four")))
        finally:
            base.process_frame = old
        self.assertEqual([x.text for x in seen], ["one", "four"])

    def stop(self, busy=lambda: False):
        s = services.ButtonStop(busy=busy)
        reports = []

        async def report_user_turn_stopped(**more):
            reports.append(more)

        s.report_user_turn_stopped = report_user_turn_stopped
        s.open = True
        return s, reports

    def test_send_ends_the_turn_after_the_sound_on_its_way_and_no_sooner(self):
        services.SETTLE, old = 0.05, services.SETTLE
        try:
            s, reports = self.stop()

            async def go():
                s.send()
                await asyncio.sleep(0.02)
                self.assertEqual(reports, [])
                await asyncio.sleep(0.1)

            run(go())
            self.assertEqual(len(reports), 1)
        finally:
            services.SETTLE = old

    def test_send_waits_for_words_still_being_recognised_and_for_speech_still_heard(self):
        services.SETTLE, old = 0.01, services.SETTLE
        try:
            work = {"busy": True}
            s, reports = self.stop(busy=lambda: work["busy"])

            async def go():
                s.speaking = True
                s.send()
                await asyncio.sleep(0.15)
                self.assertEqual(reports, [], "still speaking and recognising")
                s.speaking = False
                await asyncio.sleep(0.1)
                self.assertEqual(reports, [], "still recognising")
                work["busy"] = False
                await asyncio.sleep(0.1)

            run(go())
            self.assertEqual(len(reports), 1)
        finally:
            services.SETTLE = old

    def test_done_ends_the_piece_being_said_when_people_nearby_never_pause(self):
        services.SETTLE, old = 0.01, services.SETTLE
        try:
            ended, closed = [], []
            s, reports = self.stop()
            s.on_closed = lambda: closed.append(1)

            async def end():
                ended.append(1)

            async def go():
                s.speaking = True
                s.send(end=end)
                await asyncio.sleep(0.1)
                await s.handle_user_turn_stopped()

            run(go())
            self.assertEqual((len(ended), len(reports), closed), (1, 1, [1]))
        finally:
            services.SETTLE = old

    def test_words_that_arrive_are_counted_so_none_is_lost_in_the_queue(self):
        s, _ = self.stop()
        run(s.process_frame(words("one")))
        run(s.process_frame(words("two")))
        self.assertEqual(s.received, 2)

    def test_a_new_press_or_a_cancel_abandons_the_ending(self):
        services.SETTLE, old = 0.05, services.SETTLE
        try:
            s, reports = self.stop()

            async def go():
                s.send()
                await asyncio.sleep(0.01)
                s.abandon()
                await asyncio.sleep(0.15)

            run(go())
            self.assertEqual(reports, [])
        finally:
            services.SETTLE = old

    def test_it_never_ends_a_turn_on_its_own(self):
        s, reports = self.stop()

        async def go():
            for frame in (VADUserStartedSpeakingFrame(), VADUserStoppedSpeakingFrame(), words("a sentence that is complete.")):
                await s.process_frame(frame)
            await asyncio.sleep(0.1)

        run(go())
        self.assertEqual(reports, [])


if __name__ == "__main__":
    unittest.main()
