"""Item 357: the owner deleted the saved call text. The live call forgets its lines too: nothing of them goes to the chat with the next message
and nothing is sent to the server again. python -B -m unittest test_forget_lines   (voice venv)"""

import asyncio
import unittest

import said_in_call
from brain import Brain
from call_lines import LineKeeper
from test_live_in_bot import layer


class Forget(unittest.TestCase):
    def brain(self):
        b = Brain()
        b.key = "local:11111111-1111-4111-8111-111111111111"
        b.on_state({"title": "x", "runs": [], "approvals": [], "questions": [], "recent": [], "lastReply": ""})
        b.line("you", "the roof is green")
        b.line("voice", "Noted, a green roof.")
        return b

    def test_nothing_of_the_call_goes_to_the_chat_with_the_next_message(self):
        b = self.brain()
        self.assertEqual(len(said_in_call.since_last_request(b.lines)), 2)
        b.forget_lines()
        self.assertEqual(said_in_call.since_last_request(b.lines), [])
        self.assertEqual((b.lines, b.open_lines, b.sent_lines), ([], [], {}))
        b.line("you", "a new thing")                                   # what is said after goes on as usual
        self.assertEqual([x["text"] for x in said_in_call.since_last_request(b.lines)], ["a new thing"])

    def test_the_live_call_forgets_on_the_pages_word_and_keeps_nothing_to_send_again(self):
        made, out = layer()
        brain = made.brain
        brain.key = "local:11111111-1111-4111-8111-111111111111"
        brain.line("you", "the roof is green")
        made.keepers[brain.key] = LineKeeper()
        made.keepers[brain.key].known[(1.0, "you")] = "x"
        asyncio.run(made.client("forget_lines", {"keys": [brain.key]}))
        self.assertEqual(brain.lines, [])
        self.assertNotIn(brain.key, made.keepers)                      # a fresh keeper tells nothing of old lines as gone

    def test_only_the_chats_named_are_forgotten(self):
        made, out = layer()
        brain = made.brain
        brain.key = "local:11111111-1111-4111-8111-111111111111"
        brain.line("you", "stays")
        asyncio.run(made.client("forget_lines", {"keys": ["local:22222222-2222-4222-8222-222222222222"]}))
        self.assertEqual([l["text"] for l in brain.lines if l["who"] == "you"], ["stays"])
        asyncio.run(made.client("forget_lines", {}))                  # no names: every chat of this call
        self.assertEqual(brain.lines, [])


if __name__ == "__main__":
    unittest.main()
