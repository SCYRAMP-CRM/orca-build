"""Item 357: the job board. One name, what it holds, its rows in the live news, and short right answers without the model.
python -B -m unittest test_job_board   (made-up jobs, no sound, no network)"""

import unittest

import chat_memory
import job_board
import prompts
from test_jobs import Chat, work
from test_running_work import worker


def board(*workers):
    """Two made-up jobs: the first running with a step, the second finished."""
    c = Chat()
    c.hear("Write the report on lamps.", "Got it, the lamp report.", work("Write the report on lamps.", "the lamp report"))
    c.wait(6)
    c.hear("Write a poem on rain.", "Got it, the rain poem.", work("Write a poem on rain.", "the rain poem"))
    c.wait(6)
    first, second = c.brain.tasks
    first["state"], second["state"] = "running", "completed"
    second["told"] = True
    name = "Job 1: the lamp report"
    c.brain.snapshot = {**c.brain.snapshot, "jobs": [{"id": "a", "name": name, "activity": "Read: C:\\made up\\notes\\lamps.md"}],
                        "workers": list(workers), "workersKnown": True}
    return c


def ask(c, words):
    out = c.brain.on_user_turn(words, c.clock.t)
    return None if out is None else " ".join(o[1] for o in out if o[0] == "say")


class Told(unittest.TestCase):
    def test_the_finished_system_prompt_holds_name_contents_and_that_rows_come_live(self):
        kept_open = prompts.INSTRUCTIONS + "\n\n" + prompts.ACTIONS.format(marker="@@")
        old_way = prompts.turn_messages("@@", "state", [])[0]["content"]
        for system in (kept_open, old_way):
            self.assertIn("is called the job board", system)
            self.assertIn("It holds each job of this call with its number, name, current step and state", system)
            self.assertIn("what was asked and not started yet", system)
            self.assertEqual(system.count("name and current step"), 0)
            self.assertIn("Its rows are not in this text: they arrive as live news during the call, and the newest news counts.", system)
            self.assertNotIn("list of jobs", system)
            self.assertNotIn("job in the list", system)

    def test_the_instructions_do_not_change_with_the_jobs(self):
        before = prompts.INSTRUCTIONS
        board()
        self.assertEqual(before, prompts.INSTRUCTIONS)
        self.assertNotIn("lamp", before)

    def test_the_live_news_holds_the_rows_and_both_groups(self):
        c = board(worker("Fix the login page"))
        for news in (chat_memory.now_text(c.brain), c.brain.state_text()):
            self.assertIn("The job board:\nJob 1, the lamp report: running, step: Read: ", news)
            self.assertIn("Job 2, the rain poem: done", news)
            self.assertIn("Second group on the job board, without a number", news)
            self.assertIn("Worker Fix the login page", news)

    def test_a_running_job_with_no_step_says_so(self):
        c = board()
        c.brain.snapshot = {**c.brain.snapshot, "jobs": []}
        c.brain.tasks[0].pop("seen_child", None)
        self.assertIn("running, step: not known yet", c.brain.jobs_text())
        self.assertIn("running, no step known yet", ask(c, "What is job 1 doing?"))

    def test_a_minute_passing_is_no_news(self):
        c = board(worker("Fix the login page"))
        c.clock.t = 1100.0
        before = chat_memory._still(chat_memory.now_text(c.brain))
        c.clock.t = 1400.0
        self.assertEqual(before, chat_memory._still(chat_memory.now_text(c.brain)))


class Asked(unittest.TestCase):
    def test_the_whole_board(self):
        for words in ("What is on the job board?", "Read me the job board.", "What's on the job board now?"):
            said = ask(board(), words)
            self.assertEqual(said, "On the job board: Job 1, the lamp report, running, reading lamps.md. Job 2, the rain poem, done.", words)

    def test_one_job_by_its_number(self):
        for words in ("What is job 1 doing?", "What's job one doing?"):
            self.assertEqual(ask(board(), words), "Job 1, the lamp report, running, reading lamps.md.")
        self.assertEqual(ask(board(), "What is job 3 doing?"), "There is no job 3 on the job board.")

    def test_workers_are_a_group_without_a_number(self):
        said = ask(board(worker("Fix the login page")), "Read me the job board")
        self.assertIn("Without a number, 1 worker: Fix the login page, running. I can't stop workers by voice.", said)

    def test_an_unread_worker_list_hands_over(self):
        c = board()
        c.brain.snapshot = {k: v for k, v in c.brain.snapshot.items() if k != "workersKnown"}
        self.assertIsNone(ask(c, "What is on the job board?"))

    def test_an_empty_board_is_not_called_empty_without_looking(self):
        self.assertIsNone(ask(Chat(), "What is on the job board?"))     # the chat's items may hold work: the model looks back

    def test_a_waiting_message_is_on_the_board(self):
        c = board()
        c.brain.snapshot = {**c.brain.snapshot, "queued": [{"id": "q9", "text": "then price the lift"}]}
        self.assertIn("Asked and not started yet: 1 message waiting for a turn", ask(c, "Read me the job board"))

    def test_asking_is_never_a_new_job_even_when_the_model_writes_one(self):
        c = board()
        sent = len(c.sends)
        c.hear("Tell me which jobs you see on the job board.", "Sure.", work("Tell me the job board.", "the board"))
        c.wait(6)
        self.assertEqual(len(c.sends), sent)

    def test_work_about_a_job_board_is_still_work(self):
        self.assertIsNone(job_board.answer(Chat().brain, "Add a job board page to the website."))
        self.assertFalse(job_board.asks_only("Add a job board page to the website."))

    def test_a_step_is_said_without_paths_or_commands(self):
        self.assertEqual(job_board.step_words("Bash: rm -r /made/up/folder"), "running a command")
        self.assertEqual(job_board.step_words("editing made/up/notes.md"), "editing notes.md")


if __name__ == "__main__":
    unittest.main()
