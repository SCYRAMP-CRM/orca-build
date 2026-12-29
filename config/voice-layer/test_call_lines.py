import asyncio
import unittest

from brain import Brain
from call_lines import LineKeeper


class Bridge:
    def __init__(self, answer=3, fail=0):
        self.calls, self.answer, self.fail = [], answer, fail

    async def keep_lines(self, key, lines):
        if self.fail:
            self.fail -= 1
            raise RuntimeError("down")
        self.calls.append((key, [dict(l) for l in lines]))
        return self.answer


class Clock:
    t = 0.0

    def __call__(self):
        return self.t


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


class Keeping(unittest.TestCase):
    def setUp(self):
        ticks = iter(range(1, 10_000))
        self.brain = Brain(wall=lambda: float(next(ticks)))  # the clock of a real call does not repeat
        self.brain.key = "chat-a"

    def test_new_lines_go_once_and_a_changed_line_goes_again(self):
        bridge, keeper = Bridge(), LineKeeper()
        self.brain.line("you", "Make a building.")
        self.brain.line("voice", "Got it.")
        run(keeper.flush(bridge, self.brain))
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(len(bridge.calls), 1)
        self.assertEqual([l["who"] for l in bridge.calls[0][1]], ["you", "voice"])
        self.brain.lines[0]["messageId"] = "m1"
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(len(bridge.calls), 2)
        self.assertEqual([l["messageId"] for l in bridge.calls[1][1]], ["m1"])

    def test_the_command_carries_no_copy_when_the_server_keeps_the_lines(self):
        bridge, keeper = Bridge(answer=2), LineKeeper()
        self.brain.line("you", "Hello there.")
        self.assertFalse(self.brain.server_keeps_lines)
        run(keeper.flush(bridge, self.brain))
        self.assertTrue(self.brain.server_keeps_lines)

    def test_an_older_server_keeps_nothing_and_is_not_asked_again(self):
        clock, bridge = Clock(), Bridge(answer=0)
        keeper = LineKeeper(clock)
        self.brain.line("you", "Hello there.")
        run(keeper.flush(bridge, self.brain))
        self.brain.line("you", "And again.")
        clock.t = 60
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(len(bridge.calls), 1)
        self.assertFalse(self.brain.server_keeps_lines)

    def test_a_failed_try_is_repeated_after_a_few_seconds(self):
        clock, bridge = Clock(), Bridge(fail=1)
        keeper = LineKeeper(clock)
        self.brain.line("you", "Hello there.")
        run(keeper.flush(bridge, self.brain))
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(len(bridge.calls), 0)
        clock.t = 6
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(len(bridge.calls), 1)

    def test_other_lines_are_not_sent(self):
        bridge, keeper = Bridge(), LineKeeper()
        self.brain.lines.append({"who": "other", "text": "x", "at": 1.0})
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(bridge.calls, [])

    def test_a_line_the_service_no_longer_holds_is_told_as_gone_once(self):
        bridge, keeper = Bridge(), LineKeeper()
        self.brain.line("you", "Also, make a report.")
        self.brain.line("you", "Also, make a report on a plot.")
        run(keeper.flush(bridge, self.brain))
        del self.brain.lines[0]  # a joined request replaced the first half
        run(keeper.flush(bridge, self.brain))
        run(keeper.flush(bridge, self.brain))
        self.assertEqual(len(bridge.calls), 2)
        self.assertEqual([(l["text"], l.get("gone")) for l in bridge.calls[1][1]], [("Also, make a report.", True)])

    def test_a_line_that_only_fell_off_the_end_of_a_long_list_is_not_told_as_gone(self):
        bridge, keeper = Bridge(), LineKeeper()
        for i in range(205):
            self.brain.line("you", f"line {i}")
        run(keeper.flush(bridge, self.brain))
        sent = bridge.calls[0][1]
        self.assertEqual(len(sent), 200)
        self.brain.line("you", "one more")
        run(keeper.flush(bridge, self.brain))
        self.assertEqual([l["text"] for l in bridge.calls[1][1]], ["one more"])


if __name__ == "__main__":
    unittest.main()
