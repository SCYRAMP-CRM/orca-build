"""The yes to a "Did you say ...?" is heard: over the question, after it, repeated, with words around it. All words here are made up.
python -B -m unittest test_missed_yes   (needs the voice environment's Python; no sound, no network, a controlled clock)"""

import unittest

import one_voice
import rules
from test_jobs import Chat, work

SHED = "Make shed the seed folder and push the newest list into it."
GARDEN = "Please push the garden app to trunk."


class Talk(Chat):
    """A chat where the voice's words take time to be heard, and the owner may begin to speak at any moment."""

    def order(self, text, spoken="", *actions):
        self.says.clear()
        self.hear(text, spoken, *(actions or (work(text),)))
        self.wait(4)
        return self.says[-1] if self.says else ""

    def play(self, seconds=None, ahead=""):
        """The voice says the last thing: `seconds` of it have played when this returns, or all of it."""
        text = self.says[-1]
        b = self.brain
        b.bot_started()
        if ahead:
            self.wait(1.0)
            b.tts_text(ahead)
        self.wait(len(text) / 15.0 if seconds is None else seconds)
        if seconds is None:
            b.tts_text(text)
            b.bot_stopped(False)
            self.wait(0.6)

    def answer(self, text):
        """The owner speaks now. If the voice is still sounding, their words cut it off, as in a call."""
        b = self.brain
        b.voice_started()
        started = self.clock.t
        b.user_started()
        self.clock.t += 0.6
        if b.bot_speaking:
            b.bot_stopped(True)
        b.user_stopped()
        b.voice_stopped()
        b.words_arrived()
        self.says.clear()
        out = b.on_user_turn(text, started)
        self.take(out or [])
        self.wait(3)
        return out

    def sent(self):
        return len(self.sends)


class Yes(unittest.TestCase):
    def asked(self, text=GARDEN):
        c = Talk()
        self.assertTrue(c.order(text).startswith("Did you say"), c.says)
        self.assertEqual(c.sent(), 0)
        return c

    def assertStarted(self, c):
        self.assertEqual(c.sent(), 1, c.says)
        self.assertNotIn("clear yes", " ".join(c.says))

    def test_a_single_yes_over_the_question_once_it_has_named_the_thing(self):
        c = self.asked()
        c.play(2.5)
        c.answer("Yes.")
        self.assertStarted(c)

    def test_yes_yes_yes_over_the_question(self):
        c = self.asked(SHED)
        c.play(5.0)
        c.answer("yes yes yes, that's what I said")
        self.assertStarted(c)

    def test_a_yes_as_the_last_word_sounds_then_a_plain_yes(self):
        c = self.asked()
        c.play(len(c.says[-1]) / 15.0 - 0.1)
        c.answer("Yes.")
        self.assertStarted(c)

    def test_a_single_yes_after_the_question(self):
        c = self.asked()
        c.play()
        c.answer("Yes.")
        self.assertStarted(c)

    def test_a_yes_after_the_question_was_cut_by_a_cough(self):
        c = self.asked()
        c.play(2.5)
        c.brain.bot_stopped(True)
        c.wait(6)
        c.answer("Yes.")
        self.assertStarted(c)

    def test_yes_in_other_words(self):
        for said in ("yes, that's right", "yeah do it", "haan", "correct", "yes yes yes", "yeah, yeah, go ahead", "Yes, please do it now."):
            with self.subTest(said):
                c = self.asked()
                c.play()
                c.answer(said)
                self.assertStarted(c)

    def test_no_in_the_same_forms(self):
        for said in ("No.", "no no no", "nahi", "no, don't", "no, I didn't say that"):
            for during in (2.5, None):
                with self.subTest(said=said, during=during):
                    c = self.asked()
                    c.play(during)
                    c.answer(said)
                    self.assertEqual((c.sent(), c.says), (0, ["Okay, I'll leave it."]))

    def test_a_yes_before_the_question_has_named_anything_approves_nothing_and_it_is_asked_again_short(self):
        c = self.asked()
        c.play(0.3)
        c.answer("Yes.")
        self.assertEqual(c.sent(), 0)
        self.assertEqual(c.says, ["Push the garden app to trunk: yes or no?"])
        c.play()
        c.answer("Yes.")
        self.assertStarted(c)

    def test_something_said_before_the_question_does_not_count_as_the_question(self):
        c = self.asked()
        c.play(0.3, ahead="Okay, one thing first.")
        c.answer("Yes.")
        self.assertEqual(c.sent(), 0)

    def test_yes_but_yes_stop_and_a_yes_to_something_else_are_no_plain_yes(self):
        for said in ("yes, but", "yes but not today", "yes, stop", "no, yes for the other one", "yes for the other one", "yes, wait"):
            with self.subTest(said):
                c = self.asked()
                c.play()
                c.answer(said)
                self.assertEqual(c.sent(), 0, c.says)
                self.assertNotIn("clear yes", " ".join(c.says))
                self.assertFalse(rules.explicitly_approves(said))

    def test_an_unclear_answer_is_asked_once_in_short_words_and_a_later_yes_still_counts(self):
        c = self.asked()
        c.play()
        c.answer("hmm, maybe")
        self.assertEqual(c.says, ["Push the garden app to trunk: yes or no?"])
        c.play()
        c.answer("yes, but")
        self.assertEqual(c.says, ["Okay, it waits. Say yes when you want it."])
        c.play()
        c.wait(45)
        c.answer("Yes.")
        self.assertStarted(c)

    def test_a_question_cut_off_by_a_noise_before_it_named_anything_is_said_again_short(self):
        c = self.asked()
        c.play(0.3)
        c.says.clear()
        c.brain.bot_stopped(True)
        c.wait(5)
        self.assertEqual(c.says, ["Push the garden app to trunk: yes or no?"])

    def test_a_yes_long_after_starts_nothing(self):
        c = self.asked()
        c.play()
        c.wait(120)
        c.answer("Yes.")
        self.assertEqual(c.sent(), 0)

    def test_after_a_newer_question_a_yes_is_not_for_the_old_one(self):
        c = self.asked()
        c.play()
        c.hear("what colour should the fence be", "Green or brown?")
        c.answer("Yes.")
        c.wait(3)
        self.assertEqual(c.sent(), 0)


class SaidAgain(unittest.TestCase):
    def test_the_instruction_said_again_is_the_yes(self):
        # with a yes in front it counts at any moment (the voice's own echo has no yes); with no yes it counts once the question has been heard
        # (about 2.4 s for this one) or has ended: over the first words it could be the voice's own sound coming back (see the next tests)
        for said, during in (("Yes, that's right, push the garden app to trunk.", 0.3), ("Yes, that's right, push the garden app to trunk.", 2.5),
                             ("Yes, that's right, push the garden app to trunk.", None), ("push the garden app to trunk", 2.5), ("push the garden app to trunk", None)):
            with self.subTest(said=said, during=during):
                c = Talk()
                c.order(GARDEN)
                c.play(during)
                c.answer(said)
                self.assertEqual(c.sent(), 1, c.says)
                self.assertFalse([s for s in c.says if s.startswith("Did you say")], c.says)

    def test_the_voices_own_sound_coming_back_never_confirms_anything(self):
        # the sound of the question, heard again by the microphone while it still plays (the recogniser writes the instruction), at several moments
        for during in (0.2, 0.6, 1.2, 1.8):
            with self.subTest(during=during):
                c = Talk()
                c.order(GARDEN)
                c.play(during)
                c.answer("push the garden app to trunk")
                self.assertEqual(c.sent(), 0, c.says)

    def test_the_echo_of_the_short_repeat_never_confirms_either_and_is_not_asked_again_and_again(self):
        c = Talk()
        c.order(GARDEN)
        c.play(0.3)
        c.answer("Yes.")                                   # too early: asked again short
        self.assertEqual(c.says, ["Push the garden app to trunk: yes or no?"])
        c.play(0.4)
        c.answer("push the garden app to trunk")           # its own sound coming back
        self.assertEqual(c.sent(), 0, c.says)
        self.assertLessEqual(len([s for s in c.says if "yes or no" in s]), 0, c.says)       # no third question
        c.play()
        c.answer("Yes.")                                   # the real answer still counts
        self.assertEqual(c.sent(), 1, c.says)

    def test_the_tail_of_the_short_question_coming_back_is_not_a_yes(self):
        c = Talk()
        c.order(GARDEN)
        c.play(0.3)
        c.answer("Yes.")                                   # too early: asked again short
        c.play(0.4)
        c.answer("push the garden app to trunk")           # the first half of its own sound coming back
        for tail in ("Yes or no?", "yes or no", "Yes or no please."):
            c.wait(0.3)
            c.answer(tail)                                 # the second half: it has the word yes in it, but it is the question
            self.assertEqual(c.sent(), 0, (tail, c.says))
        c.wait(2)
        c.answer("Yes.")                                   # the real answer still counts
        self.assertEqual(c.sent(), 1, c.says)

    def test_said_again_after_other_talk_it_is_not_asked_about_twice(self):
        c = Talk()
        c.order(GARDEN)
        c.play()
        c.answer("how long will the seedlings need")
        c.says.clear()
        c.hear(GARDEN, "", work(GARDEN))
        c.wait(5)
        self.assertEqual(c.sent(), 1, c.says)
        self.assertFalse([s for s in c.says if s.startswith("Did you say")], c.says)

    def test_another_target_is_not_the_same_instruction(self):
        self.assertFalse(one_voice.restates("push the garden app to staging", GARDEN))
        self.assertFalse(one_voice.restates("don't push the garden app to trunk", GARDEN))

    def test_a_repeat_heard_after_the_question_ended_is_not_taken_for_the_voice_itself(self):
        c = Talk()
        c.order(GARDEN)
        c.play()
        self.assertTrue(c.brain.not_an_echo(c.clock.t))


class ShortReadBack(unittest.TestCase):
    def test_only_the_action_and_its_target_are_read_back(self):
        text = ("Please push the garden app to trunk, because the planting times on the second page are old and I want the whole family to "
                "see the new ones when they open it next week, and keep the colours as they are.")
        c = Talk()
        self.assertEqual(c.order(text), "Did you say push the garden app to trunk?")

    def test_what_it_points_at_is_named(self):
        self.assertEqual(one_voice.short_action(SHED), "Make shed the seed folder and push the newest list into it")

    def test_words_that_narrow_the_target_stay_in_the_question(self):
        self.assertEqual(one_voice.short_action("Delete the old drafts. From last week."), "Delete the old drafts From last week")

    def test_every_risky_action_is_named_and_so_is_who_it_reaches(self):
        short = one_voice.short_action("Delete the old drafts and then email the seed list with all of the prices and the notes "
                                       "from the last three meetings to the whole team.")
        self.assertIn("Delete the old drafts", short)
        self.assertIn("to the whole team", short)
        self.assertLess(len(short.split()), 24)


class NotAsked(unittest.TestCase):
    def after_a_question(self, question, said, *actions):
        c = Talk()
        c.hear("tidy the garden app", question)
        c.says.clear()
        c.hear(said, "", *(actions or (work(said),)))
        c.wait(4)
        return c

    def test_a_clear_instruction_that_answers_the_voice_is_not_asked_back(self):
        c = self.after_a_question("What should I do with the finished work?", SHED)
        self.assertEqual(c.sent(), 1, c.says)
        self.assertFalse([s for s in c.says if s.startswith("Did you say")])

    def test_a_yes_to_the_voices_own_question_that_named_it_all_is_the_one_confirmation(self):
        c = Talk()
        question = "Shall I delete the old drafts?"
        c.hear("tidy the garden app", question)
        c.brain.tts_text(question)
        c.brain.bot_stopped(False)
        c.says.clear()
        c.hear("yes", "", work("Delete the old drafts."))
        c.wait(4)
        self.assertEqual(c.sent(), 1, c.says)

    def test_what_is_truly_risky_is_still_asked_once(self):
        for said in ("Delete the old drafts.", "Put the garden app live.", "Pay the seed invoice.", "Send the plan to the whole team.",
                     "Force push the garden app.",
                     "Push the garden app to production."):
            with self.subTest(said):
                c = self.after_a_question("What should I do next?", said)
                self.assertEqual(c.sent(), 0, c.says)
                self.assertEqual(len([s for s in c.says if s.startswith("Did you say")]), 1, c.says)
                c.play()
                c.answer("Yes.")
                self.assertEqual(c.sent(), 1, c.says)

    def test_noting_a_fault_is_never_asked_about(self):
        for said in ("Add this flaw to the fix: the clock showed the wrong day and then delete stayed grey.",
                     "Note a bug, the timer beeps twice when I push the button to send the list to the club."):
            with self.subTest(said):
                c = Talk()
                c.order(said, "", {"name": "start_work", "input": {"text": said, "title": "the fault note"}})
                self.assertEqual(c.sent(), 1, c.says)
                self.assertFalse([s for s in c.says if s.startswith("Did you say")])

    def test_a_fault_note_that_also_orders_something_risky_is_still_asked(self):
        c = Talk()
        c.order("Note this bug and then delete the old drafts.")
        self.assertEqual(c.sent(), 0)


class Noise(unittest.IsolatedAsyncioTestCase):
    async def test_a_sound_with_no_words_is_not_the_beginning_of_the_next_yes(self):
        from test_live_in_bot import layer

        made, _ = layer()
        made.turn_started = 100.0       # voice detection heard a cough
        made.nothing_said()
        self.assertIsNone(made.turn_started)

    async def test_words_already_heard_keep_their_beginning(self):
        from test_live_in_bot import layer

        made, _ = layer()
        made.turn_started = 100.0
        made.command_seen("delete the old")
        made.nothing_said()
        self.assertEqual(made.turn_started, 100.0)

    async def test_a_yes_over_a_question_of_the_voice_is_not_a_listening_sound(self):
        from test_live_in_bot import layer

        made, _ = layer()
        made.brain.proposal = {"parts": [], "utterance": "", "options": [], "at": 0}
        self.assertTrue(made.brain.expects_answer())


if __name__ == "__main__":
    unittest.main()
