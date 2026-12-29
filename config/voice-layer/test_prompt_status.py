"""Item 357 (r13, fault 5): the speaking model answers only what was asked. python -B -m unittest test_prompt_status"""

import unittest

import prompts

RULE = "Answer only what was asked. The state of a job is told only when they ask for it, or once when the job has finished"


class AnswerOnlyWhatWasAsked(unittest.TestCase):
    def test_the_rule_is_in_the_instructions_of_every_turn(self):
        system = prompts.turn_messages("@@", "Job 1, the fruits file: you are working on it", [])[0]["content"]
        self.assertIn(RULE, system)
        self.assertLess(system.index(RULE), system.index("What you look up in this chat"))       # with the answers given at once

    def test_the_rest_of_the_answer_rules_are_as_before(self):
        system = prompts.turn_messages("@@", "x", [])[0]["content"]
        for kept in ("Small talk and general questions", "What was said earlier in this conversation", "A new job: start_work"):
            self.assertIn(kept, system)


if __name__ == "__main__":
    unittest.main()
