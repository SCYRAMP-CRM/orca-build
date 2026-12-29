"""Every way a call could go round without end, with made-up words and a stand-in for the model.
python -B -m unittest test_loops   (needs the voice environment's Python; no sound, no network)"""

import asyncio
import unittest

import bot
import live
import loop_guard
from haiku import ReplyRefused
from test_call_faults import NO_SERVICE, say_turn, spoken, state
from test_live_in_bot import FakeLive, Reset, go, layer

RELEASE = "The release is planned for five o'clock today."


def play(made, text):
    """The voice played these words to their end."""
    made.brain.bot_started()
    made.brain.tts_text(text)
    made.brain.bot_stopped(False)


def panel(made):
    return made.brain.panel()


class Quick(Reset):
    LIMITS = {"SLOW_FIRST_WORD_SECS": 0.2, "WORD_GAP_SECS": 0.2, "LOOKUP_SECS": 0.2, "RETRY_CUT_SECS": 0.01, "SLOW_MOMENT_SECS": 30.0}

    def setUp(self):
        super().setUp()
        self.kept = {name: getattr(bot, name, None) for name in self.LIMITS}
        for name, value in self.LIMITS.items():
            setattr(bot, name, value)
        self.recall = bot.VoiceLayer.__dict__["recall_function"]

    def tearDown(self):
        for name, value in self.kept.items():
            setattr(bot, name, value)
        bot.VoiceLayer.recall_function = self.recall
        super().tearDown()

    def made(self):
        made, out = layer()
        made.brain.snapshot = state()
        return made, out


LOOK = 'Let me check. {marker} {{"name":"look_back","input":{{"words":"release"}}}}'


class ThinkingEnds(Quick):
    def look_up(self, made, recall, second):
        async def found(*args, **kwargs):
            return await recall()

        bot.VoiceLayer.recall_function = staticmethod(lambda: found)
        FakeLive.scripts = [[LOOK.format(marker=made.marker)], second]

        async def scenario():
            await asyncio.wait_for(say_turn(made, "When did we say the release was"), 5)

        go(scenario())

    async def quickly(self):
        return "Found: five."

    def test_a_look_up_that_never_comes_back_ends_in_a_clear_error(self):
        made, out = self.made()

        async def never():
            await asyncio.sleep(60)

        self.look_up(made, never, ["unused"])
        self.assertIn("I couldn't look that up", " ".join(spoken(out)))
        self.assertEqual(panel(made)["error"]["next"], "carries_on")

    def test_a_second_answer_that_never_begins_ends_in_a_clear_error(self):
        made, out = self.made()
        self.look_up(made, self.quickly, [60, "too late"])
        self.assertIn("I couldn't look that up", " ".join(spoken(out)))

    def test_a_second_answer_with_no_word_is_an_error_not_silence(self):
        made, out = self.made()
        self.look_up(made, self.quickly, [])
        self.assertIn("I couldn't look that up", " ".join(spoken(out)))

    def test_while_it_looks_up_it_shows_working_with_a_name(self):
        made, out = self.made()
        seen = []

        async def look():
            made.brain.bot_speaking = False
            seen.append(panel(made))
            return "Found: five."

        self.look_up(made, look, ["It is at five."])
        self.assertEqual((seen[0]["status"], seen[0]["work"]), ("working", "Checking the chat"))
        self.assertIsNone(panel(made)["work"])

    def test_an_answer_that_stops_part_way_ends_in_a_clear_error(self):
        made, out = self.made()
        FakeLive.scripts = [["Well, the thing about it is ", 60]]

        async def scenario():
            await asyncio.wait_for(say_turn(made, "How does the pump work"), 5)

        go(scenario())
        self.assertIn("The answer stopped part way", " ".join(spoken(out)))
        self.assertEqual(panel(made)["status"], "error")

    def test_a_reply_still_running_is_never_shown_as_ready(self):
        made, out = self.made()

        async def scenario():
            made.brain.reply_pending, made.reply_since = True, -100.0
            made.pending = (asyncio.ensure_future(asyncio.sleep(60)), "words")
            made.settle_pending()
            still = made.brain.reply_pending
            made.pending[0].cancel()
            await asyncio.sleep(0)
            made.settle_pending()
            return still, made.brain.reply_pending

        self.assertEqual(go(scenario()), (True, False))

    def test_a_reply_cut_again_and_again_is_asked_again_only_once(self):
        made, out = self.made()
        FakeLive.scripts = [[live.Interrupted]] * 8

        async def scenario():
            await say_turn(made, "What is the plan for the roof")
            for _ in range(8):
                await asyncio.sleep(0.05)
            return len(made.live.turns)

        self.assertEqual(go(scenario()), 2)
        self.assertEqual(panel(made)["error"]["code"], "cut")


class OneFailureOnce(Quick):
    def test_the_same_failure_is_told_once_then_the_card_stays(self):
        made, out = self.made()

        async def scenario():
            said = []
            for i, words in enumerate(("How is the roof", "And the floor", "What of the door", "And the gate")):
                FakeLive.scripts = [[]] * 2
                out["frames"].clear()
                await say_turn(made, words)
                said.append(" ".join(spoken(out)))
            return said

        first, second, third, fourth = go(scenario())
        self.assertIn("empty answer", first)
        self.assertIn("failed again", second)
        self.assertEqual((third, fourth), ("", ""))
        self.assertEqual((panel(made)["error"]["next"], panel(made)["error"]["retry"]), ("stopped", True))

    def test_try_again_asks_the_same_words_and_clears_the_error(self):
        made, out = self.made()
        FakeLive.scripts = [[], []]

        async def scenario():
            await say_turn(made, "How is the roof")
            FakeLive.scripts = [["The roof is finished."]]
            out["frames"].clear()
            await made.client("try_again", {})
            await asyncio.wait({made.pending[0]})

        go(scenario())
        self.assertEqual(spoken(out), ["The roof is finished."])
        self.assertIsNone(panel(made)["error"])

    def test_a_talk_refused_at_the_answer_never_flaps_between_cannot_and_can_again(self):
        made, out = self.made()

        async def scenario():
            for words in ("How is the roof", "And the floor", "And the door"):
                FakeLive.fail_turn = ReplyRefused(NO_SERVICE)
                await say_turn(made, words)
                made.live_retry_at = 0.0
                await made.probe()

        go(scenario())
        queued = [q["text"] for q in made.brain.queue]
        self.assertLessEqual(queued.count(bot.THINK_AGAIN), 1, queued)
        self.assertEqual(len([l for l in made.brain.lines if "can't think" in l["text"]]), 2)

    def test_a_talk_that_cannot_be_opened_is_shown_as_an_error_until_it_opens(self):
        made, out = self.made()
        FakeLive.fail_open = ReplyRefused(NO_SERVICE)

        async def scenario():
            await made.probe()
            bad = panel(made)["error"]
            FakeLive.fail_open, made.live_retry_at = None, 0.0
            await made.probe()
            return bad, panel(made)["error"]

        bad, good = go(scenario())
        self.assertEqual((bad["code"], good), ("refused", None))

    def test_the_error_is_its_own_state_and_goes_when_an_answer_comes(self):
        made, out = self.made()
        FakeLive.scripts = [[], []]

        async def scenario():
            await say_turn(made, "How is the roof")
            made.brain.reply_pending = False
            bad = panel(made)
            FakeLive.scripts = [["The floor is laid."]]
            await say_turn(made, "And the floor")
            return bad, panel(made)

        bad, good = go(scenario())
        self.assertEqual(bad["status"], "error")
        self.assertTrue(bad["error"]["say"])
        self.assertIsNone(good["error"])


class NoRepeats(Quick):
    def ask(self, made, out, words, answer):
        FakeLive.scripts = [[answer]]
        out["frames"].clear()
        go(say_turn(made, words))
        said = "".join(spoken(out))
        if said:
            play(made, said)
        return said.strip()

    def test_an_answer_already_heard_is_not_given_to_another_question(self):
        made, out = self.made()
        self.assertEqual(self.ask(made, out, "When is the release", RELEASE), RELEASE)
        second = self.ask(made, out, "Did the roof work finish", RELEASE)
        self.assertEqual(second, bot.SAME_ANSWER)
        third = self.ask(made, out, "Who is bringing the tiles", RELEASE)
        self.assertIn("same answer", third)
        self.assertEqual(panel(made)["error"]["code"], "loop")
        self.assertEqual(self.ask(made, out, "And the windows then", RELEASE), "")

    def test_only_the_repeated_sentence_is_left_out(self):
        made, out = self.made()
        self.ask(made, out, "When is the release", RELEASE)
        self.assertEqual(self.ask(made, out, "Did the roof work finish", RELEASE + " The roof was finished this morning."),
                         "The roof was finished this morning.")

    def test_it_is_said_again_when_asked(self):
        made, out = self.made()
        self.ask(made, out, "When is the release", RELEASE)
        self.assertEqual(self.ask(made, out, "Say that again please", RELEASE), RELEASE)
        self.assertEqual(self.ask(made, out, "When is the release", RELEASE), RELEASE)

    def test_an_answer_never_heard_may_be_given(self):
        made, out = self.made()
        for words in ("When is the release", "Did the roof work finish"):
            FakeLive.scripts = [[RELEASE]]
            out["frames"].clear()
            go(say_turn(made, words))
            self.assertEqual("".join(spoken(out)), RELEASE)

    def test_a_new_answer_is_not_held_back(self):
        said = loop_guard.Said()
        said.add(RELEASE, "when", 0.0)
        fresh = loop_guard.Fresh(said, "roof", lambda: 1.0)
        self.assertEqual(fresh.push("The roof "), "The roof ")
        self.assertEqual(fresh.push("is done."), "is done.")

    def test_another_figure_is_news(self):
        self.assertFalse(loop_guard.same("The release is planned for 5 today.", "The release is planned for 6 today."))

    def test_the_voice_hearing_itself_is_not_answered(self):
        made, out = self.made()
        self.ask(made, out, "When is the release", RELEASE)
        before = len(made.live.turns)
        go(say_turn(made, "release is planned for five o'clock"))
        self.assertEqual(len(made.live.turns), before)

    def test_a_step_already_told_is_not_told_again_and_no_news_is_said_once(self):
        made, out = self.made()
        brain, clock = made.brain, [1000.0]
        brain.now = lambda: clock[0]
        brain.tasks = [{"n": 1, "title": "the floor list", "text": "floor list", "state": "running", "at": 0.0, "id": "a"}]
        step = ["reading the plans"]
        brain.activity_of = lambda task: step[0]
        brain.last_activity = 0.0
        notes = []
        for minute in range(1, 200):
            clock[0] = 1000.0 + 60 * minute
            step[0] = "writing the list" if minute == 40 else "reading the plans" if minute == 80 else step[0]
            brain._progress_notes(clock[0])
            notes += [q["text"] for q in brain.queue if q["kind"] == "progress"]
            brain.queue = []
        self.assertEqual(len([n for n in notes if "reading the plans" in n]), 1, notes)
        self.assertEqual(len([n for n in notes if "writing the list" in n]), 1, notes)
        self.assertLessEqual(len(notes), 5, notes)


class Deaf(Quick):
    def test_speech_recognition_failing_is_said_once_and_shown(self):
        made, out = self.made()
        made.hearing_failed()
        made.hearing_failed()
        self.assertEqual(len([q for q in made.brain.queue if "can't hear you" in q["text"]]), 1)
        self.assertEqual((panel(made)["status"], panel(made)["error"]["next"]), ("error", "needs_you"))

    def test_three_turns_with_speech_and_no_words_are_a_hearing_fault(self):
        made, out = self.made()
        made.turn_over()
        made.turn_over()
        self.assertIsNone(panel(made)["error"])
        made.turn_over()
        self.assertEqual(panel(made)["error"]["code"], "hearing")

    def test_a_cough_is_not_a_hearing_fault(self):
        made, out = self.made()
        for _ in range(4):
            made.nothing_said()
            made.turn_over()
        self.assertIsNone(panel(made)["error"])

    def test_turns_that_never_get_to_be_answered_are_noticed(self):
        made, out = self.made()

        async def scenario():
            for i in range(6):
                FakeLive.scripts = [["Right."]]
                await say_turn(made, f"Thought number {i} about the kitchen")

        go(scenario())
        self.assertEqual(panel(made)["error"]["code"], "cut_off")
        self.assertEqual(len([q for q in made.brain.queue if "cut off" in q["text"]]), 1)

    def test_a_chat_link_that_stays_broken_is_told_once(self):
        made, out = self.made()
        for n in range(1, 30):
            made.chat_link(n)
        self.assertEqual(len([q for q in made.brain.queue if "lost touch" in q["text"]]), 1)
        made.chat_link(0)
        self.assertIsNone(panel(made)["error"])


if __name__ == "__main__":
    unittest.main()
