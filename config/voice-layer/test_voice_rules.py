"""Rules that need no sound or network: python -B -m unittest discover config/voice-layer"""

import unittest

import rules
from brain import Brain


class SpokenApproval(unittest.TestCase):
    def test_every_mark_of_a_command_is_said(self):
        self.assertEqual(rules.speakable('git commit -m "fix: a.b"'),
                         "git commit dash m quote fix colon a dot b quote")
        self.assertEqual(rules.speakable("rm -rf ./out"), "rm dash rf dot slash out")
        self.assertEqual(rules.speakable("ls (x) [y]"),
                         "ls open bracket x close bracket open square bracket y close square bracket")

    def test_what_cannot_be_said_in_full_needs_a_tap(self):
        for command in ("a && b", "cat x | grep y", "curl -H 'Authorization: x'", "x" * 130, "echo é"):
            self.assertIsNone(rules.speakable(command), command)

    def test_only_a_plain_yes_approves(self):
        self.assertTrue(rules.explicitly_approves("Yes, go ahead."))
        for said in ("ok", "sure", "yes but wait", "don't allow it", "yes and also delete it"):
            self.assertFalse(rules.explicitly_approves(said), said)

    def test_yes_send_it_answers_only_the_pass_it_on_question(self):
        for said in ("Yes, send it.", "yeah pass it on", "Yes please send that through."):
            self.assertTrue(rules.confirms_passing_on(said), said)
            self.assertFalse(rules.explicitly_approves(said), said)
        for said in ("send it", "ok send it", "yes don't send it", "yes send it to everyone"):
            self.assertFalse(rules.confirms_passing_on(said), said)


class SentMessages(unittest.TestCase):
    def test_a_sent_task_follows_the_name_the_chat_gave_its_message(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        command = brain._deliver("run the tests", "queue")[0][1]
        brain.on_command_result(command["id"], True, "", "journal-key-1")
        self.assertEqual(brain.tasks[0]["id"], "journal-key-1")
        brain.on_state({"runs": [{"id": "turn-1", "messageId": "journal-key-1", "status": "running"}]})
        self.assertEqual(brain.tasks[0]["state"], "running")

    def test_the_sent_line_learns_the_chats_message_id_for_the_page_to_match_by(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        command = brain._deliver("run the tests", "queue")[0][1]
        self.assertNotIn("messageId", brain.lines[-1])
        brain.on_command_result(command["id"], True, "", "journal-key-1")
        self.assertEqual(brain.lines[-1]["who"], "sent")
        self.assertEqual(brain.lines[-1]["messageId"], "journal-key-1")
        self.assertEqual(brain.panel()["lines"][-1]["messageId"], "journal-key-1")

    def test_a_sent_line_stays_without_an_id_when_the_chat_gave_none_or_refused(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        first = brain._deliver("run the tests", "queue")[0][1]
        brain.on_command_result(first["id"], True, "", "")
        self.assertNotIn("messageId", brain.lines[-1])
        second = brain._deliver("run them again", "queue")[0][1]
        brain.on_command_result(second["id"], False, "busy", "ignored")
        self.assertNotIn("messageId", brain.lines[-1])
        self.assertEqual(brain.sent_lines, {})

    def test_a_joined_line_replaces_the_first_half_in_the_service(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        brain.on_user_turn("check the", 99.0)
        brain.merge_lines("check the tests")
        self.assertEqual([l["text"] for l in brain.lines if l["who"] == "you"], ["check the tests"])

    def test_a_refused_send_is_said_and_marked_failed(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        command = brain._deliver("run the tests", "queue")[0][1]
        brain.on_command_result(command["id"], False, "busy")
        self.assertEqual(brain.tasks[0]["state"], "failed")
        self.assertIn("couldn't start", brain.queue[0]["text"])

    def test_a_voice_refusal_is_not_logged_again_as_a_screen_answer(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        brain.seen_requests = {"item#1": "answered", "item#2": "waiting"}
        brain.queue = [{"request": "item#2", "what": "Edit: notes.md", "kind": "approval"}]
        brain._requests({"approvals": [], "questions": []})
        self.assertEqual(brain.records, [])

    def test_an_answered_request_still_listed_is_not_asked_again(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        brain.seen_requests = {"item#1": "answered"}
        still = {"approvals": [{"id": "item#1", "kind": "other", "detail": "Bash: mkdir notes"}], "questions": []}
        brain._requests(still)
        brain._requests({"approvals": [], "questions": []})
        self.assertEqual((brain.queue, brain.records), ([], []))

    def test_a_plain_no_still_refuses_a_request_left_on_screen(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        brain.snapshot = {"approvals": [{"id": "item#1", "kind": "other", "detail": "Bash: mkdir notes"}]}
        self.assertIsNone(brain.on_user_turn("no", 100.0))
        brain.left.add("item#1")
        out = brain.on_user_turn("No.", 101.0)
        self.assertEqual(out[0][1]["decision"], "decline")


if __name__ == "__main__":
    unittest.main()
