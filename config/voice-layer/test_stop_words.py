"""Item 357 (r13, fault 3): stopping one job says one thing, "I'm stopping the packing list."; the chat is never named as someone else, and
only a stop that really fails is told, in one sentence. python -B -m unittest test_stop_words"""

import unittest

from test_cancel import ops, two_jobs
from test_whole_utterance import SENT

STOP = {"name": "stop_work", "input": {"job": 2}}
FAILED = "I couldn't stop the packing list in time."


def every_word(c):
    return [*c.says, *c.spoken_up(), *[item["text"] for item in c.brain.queue if item.get("text")]]


class OnlyTheFirstIsSaid(unittest.TestCase):
    def test_a_stop_the_chat_takes_out_of_its_queue_says_one_thing(self):
        c = two_jobs(packing_waits=True)
        before = len(c.says)
        c.hear("Never mind the packing list. Drop it.", "I'm stopping the packing list.", STOP)
        c.wait(8)
        heard = [w for w in [*c.says[before:], *c.spoken_up()] if "packing" in w or "chat" in w.lower()]
        self.assertEqual(heard.count("I'm stopping the packing list."), 1, heard)
        self.assertEqual([w for w in heard if w != "I'm stopping the packing list."], [])

    def test_a_refused_queue_stop_goes_to_a_message_without_a_word_about_it(self):
        c = two_jobs(packing_waits=True)
        c.hear("Drop the packing list", "Okay.", STOP)
        command = ops(c, "cancel_queued")[0]
        c.take(c.brain.on_command_result(command["id"], False, "It was already handed over."))
        c.wait(10)
        heard = every_word(c)
        self.assertEqual([w for w in heard if "chat" in w.lower() or "queue" in w or "under way" in w or "would not" in w], [])
        self.assertEqual([s["text"] for s in c.sends if s["text"].startswith("Stop")], ["Stop the packing list."])

    def test_a_job_the_chat_started_in_the_meantime_is_stopped_without_a_word_about_it(self):
        c = two_jobs(packing_waits=True)
        c.hear("Drop the packing list", "Okay.", STOP)
        c.runs[:] = [r for r in c.runs if not str(r["id"]).startswith("queued:")]
        c.runs.append({"id": "started", "messageId": "m-" + c.sends[1]["id"], "status": "running", "activity": "", "result": "", "error": ""})
        c.state()
        c.wait(8)
        self.assertEqual([w for w in every_word(c) if "under way" in w or "chat" in w.lower()], [])


class OnlyARealFailureIsTold(unittest.TestCase):
    def test_a_stop_by_message_the_chat_refuses_is_told_in_one_sentence(self):
        c = two_jobs(packing_waits=False)
        out = c.brain._deliver("Stop the packing list.", kind="stop", job=2)      # as the gate sends it; the chat then answers no
        self.assertEqual(c.brain.tasks[1]["state"], "cancelled")
        c.brain.on_command_result(SENT(out)[0]["id"], False, "busy")
        self.assertEqual(c.brain.tasks[1]["state"], "running")
        self.assertEqual([w for w in every_word(c) if "couldn't stop" in w], [FAILED])

    def test_an_agent_stop_that_is_refused_is_told_in_the_same_words(self):
        c = two_jobs(packing_waits=False)
        c.agent(2)
        c.hear("Drop the packing list", "Okay.", STOP)
        stop = ops(c, "stop_background")[-1]
        c.take(c.brain.on_command_result(stop["id"], False, "refused"))
        self.assertEqual(c.brain.tasks[1]["state"], "running")
        self.assertEqual([w for w in every_word(c) if "couldn't stop" in w], [FAILED])


if __name__ == "__main__":
    unittest.main()
