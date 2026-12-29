"""Item 357: the voice of a busy chat knows the latest. A made-up chat of 220 messages with long answers, ten finished helpers, mail
between spoken turns, a summary in the middle and a second call; the checks are on the text the voice's model is given.
python -B -m unittest test_latest_news   (no sound, no network, made-up chats only)"""

import time
import unittest

import chat_memory
from brain import Brain

START = 1_800_000_000_000


def entry(n, who, text, **more):
    return {"id": f"e{n}", "rev": f"{n}:{len(text)}", "who": who, "text": text, "at": START + n * 60_000, **more}


def busy(n=220):
    rows = []
    for i in range(n):
        if i == n // 2:
            rows.append(entry(i, "note", "The chat's history was summarised."))
        else:
            who = ("owner", "you", "mail", "you")[i % 4]
            rows.append(entry(i, who, f"made-up {who} message {i}. " + "long detail " * (300 if who == "you" else 20)))
    return rows


HELPERS = [{"id": f"h{i}", "name": f"survey part {i}", "activity": "", "ended": True, "outcome": "completed", "result": f"Part {i} is measured."}
           for i in range(10)]
ASKED = [{"id": "q#1", "answerable": True, "questions": [{"id": "a", "question": "Shall the gate face north?", "options": []}]}]


def snap(entries, jobs=(), questions=()):
    return {"title": "Made-up chat", "approvals": [], "questions": list(questions), "recent": [], "lastReply": "", "runs": [],
            "jobs": list(jobs), "record": {"entries": entries, "older": 0}}


class Call:
    def __init__(self, snapshot):
        self.clock = START / 1000 + 300 * 60
        self.brain = Brain(now=lambda: self.clock, wall=lambda: self.clock)
        self.brain.key = "pc:1"
        self.brain.on_state(snapshot)
        self.first = chat_memory.full(self.brain)

    def hear(self, snapshot):
        self.clock += 60
        self.brain.on_state(snapshot)
        return chat_memory.changes(self.brain)


def news(text):
    return text.split("Right now:")[0]


class BusyChat(unittest.TestCase):
    def setUp(self):
        self.items = busy()
        self.call = Call(snap(self.items))
        self.items += [entry(220, "you", "The firewall blocked two domains; both are now allowed and the fix is done. " + "detail " * 900),
                       entry(221, "mail", "Worker report: the drawings are checked. " + "row " * 2000),
                       entry(222, "you", "All ten survey parts are in. The plot is 4312 square feet.")]
        self.after = snap(self.items, HELPERS, ASKED)

    def test_what_is_the_latest(self):
        text = self.call.hear(self.after)
        self.assertIn("The plot is 4312 square feet", text)
        self.assertIn("The firewall blocked two domains", text)
        self.assertIn("Worker report: the drawings are checked", text)
        lines = news(text)
        self.assertLess(lines.index("4312 square feet"), lines.index("Worker report"))
        self.assertLess(lines.index("Worker report"), lines.index("firewall"))

    def test_what_finished_and_what_waits(self):
        lines = news(self.call.hear(self.after))
        self.assertIn("10 helpers and workers ended: survey part 0, ", lines)
        self.assertIn("survey part 9", lines)
        self.assertIn("waits for the owner's answer: Shall the gate face north?", lines)
        self.assertLess(lines.index("Shall the gate"), lines.index("4312"))

    def test_one_turn_stays_short_and_is_not_told_twice(self):
        text = self.call.hear(self.after)
        self.assertLess(len(news(text)), 1700)           # about 300 tokens and the frame
        self.assertNotIn("4312", self.call.hear(self.after))

    def test_a_second_call_starts_with_the_state_of_now(self):
        first = Call(self.after).first
        top = first[first.index("State of now"):]
        for words in ("Shall the gate face north?", "survey part 3", "4312 square feet"):
            self.assertIn(words, top)

    def test_news_of_a_message_that_got_no_answer_is_told_again(self):
        self.call.clock += 60
        self.call.brain.on_state(self.after)
        marked = chat_memory.mark(self.call.brain)
        self.assertIn("4312", chat_memory.changes(self.call.brain))
        chat_memory.rewind(self.call.brain, marked)
        self.assertIn("4312", chat_memory.changes(self.call.brain))

    def test_making_the_news_costs_next_to_nothing(self):
        self.call.brain.on_state(self.after)
        began = time.perf_counter()
        chat_memory.changes(self.call.brain)
        self.assertLess(time.perf_counter() - began, 0.05)


if __name__ == "__main__":
    unittest.main()
