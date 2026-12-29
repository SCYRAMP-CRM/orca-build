"""Item 357, the job list: a job whose message waited in the chat's queue is sent again under a key of its own when its turn comes. Seen in a
made-up chat (rig run r13-state3a): the voice's job stayed 'queued' for ever, its report was told as 'That one is finished.' and 'Still on ...' came
for jobs that were done. The page now names the turn by both keys (chat-voice-snapshot.ts); this is the voice's side: a job is finished when the run
that took its message ends, and when the chat gives no link at all, only a report that begins with the job's name closes the oldest open job it names.
python -B -m unittest test_job_links"""

import unittest

from brain import FIRST_NOTE_SECS
from test_jobs import Chat, work


def sent(c, said, title):
    c.hear(said, "", work(said, title))
    c.wait(4)


class TheTurnAnswersToBothKeys(unittest.TestCase):
    def test_a_report_under_the_new_key_and_the_cards_key_finishes_its_job_and_is_told_once_by_name(self):
        c = Chat()
        sent(c, "Make a file called cities.", "cities file")
        card = "m-" + c.sends[-1]["id"]
        c.runs.append({"id": "queued:" + card, "messageId": card, "status": "queued", "activity": "", "result": "", "error": ""})
        c.state()
        self.assertEqual(c.brain.tasks[0]["state"], "queued")
        # its turn comes: one run, named by the new key and by the card's key (the page's output)
        c.runs = [{"id": "t1", "messageId": "m-new-key", "status": "completed", "activity": "", "result": "Cities file: ten cities are in it.", "error": ""},
                  {"id": "t1", "messageId": card, "status": "completed", "activity": "", "result": "Cities file: ten cities are in it.", "error": ""}]
        c.state()
        self.assertEqual(c.brain.tasks[0]["state"], "completed")
        self.assertEqual([r["result"] for r in c.reports], ["Cities file: ten cities are in it."])
        said = " ".join(c.spoken_up())
        self.assertEqual(said.count("ten cities"), 1)
        self.assertEqual(c.spoken_up(), [])


class NoLinkAtAll(unittest.TestCase):
    def test_a_report_that_begins_with_a_jobs_name_closes_that_job_and_no_other(self):
        c = Chat()
        sent(c, "Make a file called fruits.", "fruits file")
        sent(c, "Make a file called cities.", "cities file")
        self.assertEqual([t["state"] for t in c.brain.tasks], ["queued", "queued"])
        c.runs.append({"id": "x1", "messageId": "unknown-key", "status": "completed", "activity": "", "result": "Cities file: ten cities are in it.", "error": ""})
        c.state()
        self.assertEqual([t["state"] for t in c.brain.tasks], ["queued", "completed"])
        self.assertEqual([r["result"] for r in c.reports], ["Cities file: ten cities are in it."])
        self.assertEqual([r["title"].split(":")[0] for r in c.reports], ["cities file"])

    def test_a_report_that_names_no_job_closes_none(self):
        c = Chat()
        sent(c, "Make a file called fruits.", "fruits file")
        c.runs.append({"id": "x1", "messageId": "unknown-key", "status": "completed", "activity": "", "result": "Narendra Modi is the Prime Minister.", "error": ""})
        c.state()
        self.assertEqual([t["state"] for t in c.brain.tasks], ["queued"])

    def test_a_report_naming_two_open_jobs_goes_to_the_oldest(self):
        c = Chat()
        sent(c, "Make a file called cities.", "cities file")
        sent(c, "Make a second cities file.", "cities file")
        c.runs.append({"id": "x1", "messageId": "unknown-key", "status": "completed", "activity": "", "result": "Cities file: done.", "error": ""})
        c.state()
        self.assertEqual([t["state"] for t in c.brain.tasks], ["completed", "queued"])

    def test_a_job_that_has_a_turn_of_its_own_is_not_closed_by_another_report(self):
        c = Chat()
        sent(c, "Make a file called cities.", "cities file")
        c.turn("m-" + c.sends[-1]["id"], "running", "")
        c.runs.append({"id": "x1", "messageId": "unknown-key", "status": "completed", "activity": "", "result": "Cities file: done.", "error": ""})
        c.state()
        self.assertEqual(c.brain.tasks[0]["state"], "running")

    def test_a_report_that_was_already_there_when_the_call_began_closes_nothing(self):
        c = Chat()
        c.runs.append({"id": "old", "messageId": "before", "status": "completed", "activity": "", "result": "Cities file: made yesterday.", "error": ""})
        c.brain.first_state = True
        c.state()
        sent(c, "Make a file called cities.", "cities file")
        c.state()
        self.assertEqual(c.brain.tasks[0]["state"], "queued")

    def test_a_job_with_its_report_is_never_noted_as_still_going(self):
        c = Chat()
        sent(c, "Make a file called cities.", "cities file")
        c.runs.append({"id": "x1", "messageId": "unknown-key", "status": "completed", "activity": "", "result": "Cities file: ten cities are in it.", "error": ""})
        c.state()
        c.spoken_up()
        c.wait(FIRST_NOTE_SECS + 30)
        said = " ".join(c.spoken_up())
        self.assertNotIn("Still on", said)

    def test_a_report_closed_by_its_name_is_not_told_again_when_the_link_turns_up_later(self):
        c = Chat()
        sent(c, "Make a file called cities.", "cities file")
        c.runs.append({"id": "x1", "messageId": "unknown-key", "status": "completed", "activity": "", "result": "Cities file: ten cities are in it.", "error": ""})
        c.state()
        first = " ".join(c.spoken_up())
        self.assertEqual(first.count("ten cities"), 1)
        c.runs.append({"id": "x1", "messageId": "m-" + c.sends[-1]["id"], "status": "completed", "activity": "", "result": "Cities file: ten cities are in it.", "error": ""})
        c.state()
        c.wait(30)
        self.assertEqual(c.spoken_up(), [])
        self.assertEqual(len(c.reports), 1)


if __name__ == "__main__":
    unittest.main()
