"""The small pieces of the speed work: a prepared reply's system text."""

import re
import unittest

import prompts

SOURCE = open(__file__.replace("test_voice_speed.py", "bot.py"), encoding="utf-8").read()
NS: dict = {}
# Only the two small functions, taken from the source: bot.py itself needs the whole voice stack to import.
for name in ("warm_key",):
    start = SOURCE.index(f"def {name}(")
    end = SOURCE.index("\n\n\n", start)
    exec("import re\n_STOP = re.compile(r'[.!?](?=\\s|$)')\n_COMMA = re.compile(r'[,;:](?=\\s)')\n" + SOURCE[start:end], NS)


class PreparedSystem(unittest.TestCase):
    def test_the_seconds_that_tick_by_do_not_change_the_key(self):
        a = "The chat is idle. Tasks: 1. fix it [working, sent 12 seconds ago]"
        b = "The chat is idle. Tasks: 1. fix it [working, sent 15 seconds ago]"
        c = "The chat is working. Tasks: 1. fix it [working, sent 15 seconds ago]"
        self.assertEqual(NS["warm_key"](a), NS["warm_key"](b))
        self.assertNotEqual(NS["warm_key"](a), NS["warm_key"](c))

    def test_a_prepared_system_text_is_used_as_it_is(self):
        messages = prompts.turn_messages("@act-1", "state", [{"who": "you", "text": "hello"}])
        again = prompts.turn_messages("@act-1", "state", [{"who": "you", "text": "hello"}], system=messages[0]["content"])
        self.assertEqual(messages[0]["content"], again[0]["content"])
        self.assertEqual(messages[1:], again[1:])
        # Without it, the chat material is framed with a new random tag each time.
        other = prompts.turn_messages("@act-1", "state", [])
        self.assertNotEqual(messages[0]["content"], other[0]["content"])


if __name__ == "__main__":
    unittest.main()
