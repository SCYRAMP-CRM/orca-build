"""Item 357: the voice is the chat. It never names a second one, never asks whether to send, and checks only what is hard to undo.
python -B -m unittest test_one_voice   (no sound, no network, a controlled clock)"""

import re
import unittest
from pathlib import Path

import one_voice
import prompts
import rules
from test_whole_utterance import SAYS, SENT, Sim

SECOND_ONE = re.compile(r"main chat|the chat\b|other claude|pass(?:ing)? (?:it|that|this) on|should i (?:send|pass)|sen[dt] (?:it|that|this)\b|hand(?:ed|ing)? (?:it|that)? ?(?:down|over)", re.I)


class WhatIsChecked(unittest.TestCase):
    def test_hard_to_undo_or_reaches_people(self):
        for said in ("delete the old drafts", "Please remove the old backup folder.", "can you wipe the test database", "publish the new version",
                     "Release it to the laptop.", "deploy the site", "push it to GitHub", "push the branch", "pay the hosting bill", "buy the domain",
                     "send the report to Priya", "email the client the summary", "Send Priya the report.", "write an answer and mail it to him",
                     "send an email about the delay", "message the team that we are late", "post it on LinkedIn", "check the draft and then delete it",
                     "What about deleting the old drafts?", "Fix the test and push it.", "How are the drafts, and then delete them."):
            self.assertTrue(rules.is_risky(said), said)

    def test_everything_else_starts_without_a_question(self):
        for said in ("run the tests", "send this to the main chat", "tell the chat to look at the notes", "send me a summary", "message me when it is done",
                     "send it", "Post the result to the item.", "write a message about the delay", "what changed in the last release?", "fix the delete button",
                     "the push notifications are late, look into it", "write the release notes", "why did you delete it?", "Did you push the branch?",
                     "fix the login but don't push it", "do it without deleting anything", "remove the blue line from the page", "restart the server",
                     "reset the counter in the demo", "share your thoughts with me", "order the list by date", "move the picture to the top",
                     "send the numbers to the notes file", "merge the two paragraphs", "format the table nicely", "drop the second paragraph"):
            self.assertFalse(rules.is_risky(said), said)


class TheCheck(unittest.TestCase):
    def ask(self, said):
        sim = Sim()
        sim.say(said, 1.0, 2.0)
        sim.play(10)
        self.assertEqual(sim.sends, [])
        sim.brain.bot_started()
        sim.brain.bot_stopped(False)
        sim.brain.asked["ended"] = sim.now() - 1
        return sim

    def test_it_asks_what_it_heard_and_starts_only_after_a_clear_yes(self):
        for yes in ("yes", "Yes, delete them.", "Yes I did.", "that's right", "go ahead"):
            sim = self.ask("Delete the old drafts.")
            self.assertEqual([w for _, w in sim.says], ["Did you say delete the old drafts?"])
            out = sim.brain.on_user_turn(yes, sim.now())
            self.assertEqual(SENT(out) + SAYS(out), [])
            sent = []
            for _ in range(300):
                sim.clock.t += 0.01
                out = sim.brain.tick()
                sent += SENT(out)
                if sent:
                    break
            self.assertEqual([c["text"] for c in sent], ["Delete the old drafts."], yes)
            self.assertEqual(SAYS(out), ["I'm on it."])

    def test_no_or_an_unclear_answer_starts_nothing(self):
        for no in ("no", "ok", "maybe yes", "no, stop"):
            sim = self.ask("Delete the old drafts.")
            sim.brain.on_user_turn(no, sim.now())
            for _ in range(300):
                sim.clock.t += 0.01
                self.assertEqual(SENT(sim.brain.tick()), [], no)

    def test_a_correction_is_a_new_wording_and_not_an_answer(self):
        sim = self.ask("Delete the old drafts.")
        self.assertIsNone(sim.brain.on_user_turn("No, the old backups.", sim.now()))
        self.assertIsNone(sim.brain.asked)


class WhatItSays(unittest.TestCase):
    def test_the_words_at_the_start_are_true(self):
        self.assertEqual(one_voice.starting("run the tests", False, False), "I'm on it.")
        self.assertEqual(one_voice.starting("Why did the build fail?", False, False), "Let me check.")
        self.assertEqual(one_voice.starting("run the tests", True, False), "I'll do that next.")
        self.assertEqual(one_voice.starting("run the tests", True, True), "Got it, I'll take that in.")

    def test_no_fixed_sentence_names_a_second_chat_or_asks_to_send(self):
        for name in ("brain.py", "hold.py", "bot.py", "one_voice.py"):
            code = Path(__file__).with_name(name).read_text(encoding="utf-8")
            for said in re.findall(r'(?:\("say", |\["text"\] = |line\("voice", |lead = |question = |text = \(?)f?"([^"]+)"', code):
                self.assertIsNone(SECOND_ONE.search(said), f"{name}: {said}")

    def test_the_instructions_say_so(self):
        system = prompts.turn_messages("@@", "nothing yet", [])[0]["content"]
        self.assertIn("in the first person", system)
        self.assertNotIn("Passing it on", system)
        self.assertNotIn("send_to_agent", system)


if __name__ == "__main__":
    unittest.main()
