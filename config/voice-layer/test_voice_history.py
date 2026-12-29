"""Item 357: the voice can tell its own version history, only to the owner, and a flaw told in a call reaches the chat as such a job.
python -B -m unittest test_voice_history   (made-up history, no sound, no network)"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import prompts
import voice_history
from test_jobs import Chat, work
from test_live_in_bot import FakeLive, Reset, go, layer

MADE_UP = """# Live voice: version history

## In short

- The voice no longer cuts words off.

## Versions

### Update 7, test name z2. LIVE NOW

- Date: 3 May. Code aaaa1111, release bbbb2222.
- Was wrong: the last word was cut.
- Changed: the end is waited for.
- Measured: 1.20 s typical.

### Update 6

- Date: 2 May. Code cccc3333, release dddd4444.
- Changed: a second older thing.

## Open flaws

- A made-up lamp flickers in the voice.
"""


class History(unittest.TestCase):
    def setUp(self):
        folder = Path(tempfile.mkdtemp())
        self.file = folder / "bot-a" / "memory" / voice_history.FILE
        self.file.parent.mkdir(parents=True)
        self.file.write_text(MADE_UP, encoding="utf-8")
        release = folder / "RELEASE.json"
        release.write_text(json.dumps({"commit": "dddd4444" + "0" * 32, "builtAtUtc": "2026-05-02T06:00:00.000Z"}))
        for patch in (mock.patch.dict("os.environ", {"VOICE_HISTORY_DIR": str(folder)}),
                      mock.patch.object(voice_history, "RELEASE", release), mock.patch.object(voice_history, "owner_call", True)):
            patch.start()
            self.addCleanup(patch.stop)

    def test_what_was_fixed_and_what_is_still_wrong(self):
        told = voice_history.look()
        self.assertIn("the end is waited for", told)
        self.assertIn("A made-up lamp flickers", told)

    def test_the_live_version_is_the_running_builds_not_the_files_mark(self):
        told = voice_history.look()
        self.assertIn("runs now is build dddd4444", told)
        self.assertIn("The history calls this build: Update 6.", told)

    def test_a_build_the_history_does_not_know(self):
        voice_history.RELEASE.write_text(json.dumps({"commit": "eeee5555" * 5}))
        self.assertIn("no entry for this build", voice_history.look())

    def test_nothing_is_told_in_a_call_that_is_not_the_owners(self):
        voice_history.owner_call = False
        told = voice_history.look()
        self.assertEqual(told, voice_history.NOT_YOURS)
        self.assertNotIn("lamp", told)

    def test_no_file_is_a_plain_no_record(self):
        self.file.unlink()
        told = voice_history.look()
        self.assertIn('"I have no record of that."', told)
        self.assertIn("build dddd4444", told)
        self.assertNotIn("lamp", told)

    def test_the_look_up_stays_within_its_limit(self):
        self.file.write_text(MADE_UP + "- more\n" * 3000, encoding="utf-8")
        self.assertLess(len(voice_history.look()), voice_history.LIMIT + 800)

    def test_the_instructions_say_when_to_ask(self):
        self.assertIn('"what":"voice"', prompts.INSTRUCTIONS)
        self.assertIn('"about":"voice_flaw"', prompts.INSTRUCTIONS)
        self.assertNotIn("lamp", prompts.INSTRUCTIONS)

    def flaw(self, said="The voice cuts me off.", **more):
        c = Chat()
        c.hear(said, "Got it, the cut off words.", work(said, "the cut off words", **more))
        c.wait(6)
        return c

    def test_a_told_flaw_arrives_as_a_voice_flaw_job(self):
        c = self.flaw(about="voice_flaw")
        note = c.sends[0]["job"]
        self.assertIn("VOICE FLAW", note)
        self.assertIn(str(self.file), note)
        self.assertIn("needs the owner's yes", note)
        self.assertIn("cuts me off", c.sends[0]["text"])

    def test_an_ordinary_job_and_another_persons_call_carry_no_such_mark(self):
        self.assertNotIn("VOICE FLAW", self.flaw("Write down that the voice cuts me off.").sends[0]["job"])
        voice_history.owner_call = False
        self.assertNotIn("VOICE FLAW", self.flaw(about="voice_flaw").sends[0]["job"])


class Wiring(Reset):
    """In the call itself: the look-up line with "what":"voice" is answered from the history."""

    def setUp(self):
        super().setUp()
        History.setUp(self)

    def test_the_models_line_gets_the_history_and_not_the_chats_look_up(self):
        made, out = layer()
        given = []
        made.brain.on_reply = lambda spoken, actions, utterance: given.append(spoken) or []
        FakeLive.scripts = [[f'Let me check.\n{made.marker} {{"name":"look_back","input":{{"what":"voice"}}}}\n'], ["The last word is no longer cut."]]
        go(made.reply("what did you fix in the voice", made.generation, made.brain))
        self.assertIn("A made-up lamp flickers", FakeLive.made[-1].turns[1])
        self.assertIn("The last word is no longer cut.", given[0])


if __name__ == "__main__":
    unittest.main()
