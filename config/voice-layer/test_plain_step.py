"""Item 357: how work stands is told in plain words: never a tool's name, a command, a path, a branch or an id.
python -B -m unittest test_plain_step   (no sound, no network, made-up steps only)"""

import re
import unittest

import plain_step
from brain import Brain

BANNED = re.compile(r"\b(?:Bash|PowerShell|Grep|Glob|mcp__)|[\\/]|\.py\b|i357-|\b47ae0770a\b|npm |git ")


class Steps(unittest.TestCase):
    def test_each_kind_of_step(self):
        for raw, said in (("using Bash", "running a check"), ("Bash: git log --oneline C:\\work\\a.py", "running a check"),
                          ("Read: src/main/a.py", "reading"), ("editing plan.md", "changing a file"), ("using mcp__crm__list", "working on it"),
                          ("Check which domains the office firewall lets through", "Check which domains the office firewall lets through"),
                          ("", "")):
            self.assertEqual(plain_step.step(raw), said, raw)

    def test_a_description_and_a_title_lose_paths_branches_and_commits(self):
        for raw in ("Compare C:\\Users\\x\\wt\\brain.py with the old one", "Join i357-call-faults at 47ae0770a", "Fix the voice in config/voice-layer/bot.py"):
            self.assertIsNone(BANNED.search(plain_step.step(raw)), plain_step.step(raw))


def call(activity, title="the BOQ"):
    clock = [1000.0]
    brain = Brain(now=lambda: clock[0], wall=lambda: clock[0])
    brain.key = "pc:1"
    brain.tasks.append({"n": 1, "id": "e1", "text": title, "title": title, "state": "running", "at": 1000.0, "told": False,
                        "run_id": "r1", "turns": 0})
    brain.on_state({"runs": [{"id": "r1", "messageId": "e1", "status": "running", "activity": activity, "result": "", "error": ""}],
                    "approvals": [], "questions": [], "recent": [], "lastReply": "",
                    "workers": [{"id": "w", "name": "floor", "title": "Build i357-context in C:\\x\\wt", "state": "running", "ended": False}]})
    return brain, clock


def notes(brain, clock, seconds):
    said = []
    for _ in range(seconds):
        clock[0] += 1
        brain._progress_notes(clock[0])
        for item in [q for q in brain.queue if q["kind"] == "progress"]:
            said.append((clock[0], item["text"]))
            brain.queue.remove(item)
    return said


class Updates(unittest.TestCase):
    def test_a_job_without_step_news_gets_one_update_at_most_one_more_and_then_silence(self):
        for activity in ("", "using Bash", "Check the rate books"):
            brain, clock = call(activity)
            said = notes(brain, clock, 1500)
            self.assertIn(len(said), (1, 2), activity)      # that there is nothing new is not said again and again
            self.assertTrue(all(a[1] != b[1] for a, b in zip(said, said[1:])), said)
            self.assertFalse([t for _, t in said if BANNED.search(t)], said)
            gaps = [b[0] - a[0] for a, b in zip(said, said[1:])]
            self.assertEqual(gaps, [300.0][:len(gaps)])

    def test_nothing_that_is_not_for_the_ear_is_in_what_the_voice_is_given(self):
        brain, _ = call("Bash: git -C C:\\x\\wt log")
        self.assertIsNone(BANNED.search(brain.state_text()), brain.state_text())


if __name__ == "__main__":
    unittest.main()
