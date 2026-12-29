"""Without a model: each fact of a made-up chat of 118 messages is in what the voice is given, or in what it is told next, as intended
(item 357 part 2). The three reports in fixtures/chat-120 were written by the bridge's real reading code from a private Orca server
(a stand-in for Claude, made-up chat): snap1 when the call opens, snap2 while a step runs, snap3 after a typed message."""

import json
import os
import unittest

import chat_memory

HERE = os.path.join(os.path.dirname(__file__), "fixtures", "chat-120")


class Brain:
    def __init__(self, snapshot):
        self.snapshot, self.tasks, self.key = snapshot, [], snapshot["key"]

    def active_run(self):
        return next((r for r in self.snapshot.get("runs", []) if r["status"] in ("running", "waiting")), None)


def load(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as handle:
        return json.load(handle)


class ChatFacts(unittest.TestCase):
    def setUp(self):
        self.brain = Brain(load("snap1.json"))
        self.full = chat_memory.full(self.brain)
        self.brain.snapshot = load("snap2.json")
        self.running = chat_memory.changes(self.brain)
        self.brain.snapshot = load("snap3.json")
        self.typed = chat_memory.changes(self.brain)

    def test_something_said_fifty_messages_back_is_given_at_the_start(self):
        self.assertIn("plot size is 2.5 acres", self.full)

    def test_a_number_only_in_a_tool_result_is_looked_up_not_given(self):
        self.assertNotIn("187", self.full)
        self.assertIn("1 step; files read: soil report.pdf", self.full)

    def test_a_step_running_now_is_told_when_it_starts(self):
        self.assertIn("reading the soil report again, still running", self.running)
        self.assertNotIn("dark green", self.full)

    def test_a_message_typed_during_the_call_is_told_once(self):
        self.assertIn("dark green", self.typed)
        self.assertEqual(chat_memory.changes(self.brain), "")


if __name__ == "__main__":
    unittest.main()
