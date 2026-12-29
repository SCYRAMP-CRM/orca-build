"""Item 357, "go and find out": a question the voice cannot answer goes to the chat, the owner talks on, and the answer is told by itself,
once, at a free moment, beginning with what it was about. python -B -m unittest test_find_out"""

import unittest

from test_jobs import Chat, work

PUMP = "When was the pump last serviced?"
LORRY = "Why did the delivery from the supplier come late?"
ROSES = "How many roses did we sell in March?"


def ask(c, question, spoken="I don't know that; I'll find out.", title=""):
    sent = len(c.sends)
    c.hear(question, spoken, work(question, title))
    c.wait(4)
    if len(c.sends) > sent:
        c.taken(c.brain.tasks[-1]["n"])


class FindOutAndComeBack(unittest.TestCase):
    def test_the_question_goes_down_in_their_words_and_the_answer_comes_back_once(self):
        c = Chat()
        ask(c, PUMP)
        self.assertEqual(c.sends[0]["text"], PUMP)
        self.assertIn("could not find it", c.sends[0]["job"])
        c.hear("How are you doing?", "Fine, thanks.")
        c.wait(90)                                      # longer than a minute
        self.assertEqual(c.brain.tasks[0]["state"], "running")
        c.agent_over(1, "It was serviced on 3 May.")
        said = c.spoken_up()
        self.assertEqual(len([s for s in said if "3 May" in s]), 1, said)
        self.assertIn("About the pump:", [s for s in said if "3 May" in s][0])

    def test_it_waits_while_they_are_speaking(self):
        c = Chat()
        ask(c, PUMP)
        c.agent_over(1, "It was serviced on 3 May.")
        c.brain.user_started()
        self.assertIsNone(c.brain.next_to_say())

    def test_an_unrelated_reply_with_your_or_about_does_not_swallow_the_answer(self):
        c = Chat()
        ask(c, PUMP)
        c.agent_over(1, "It was serviced on 3 May.")
        c.brain.jobs_text()                             # the finished answer is offered to the next reply
        c.hear("How are you doing?", "Fine. And what about your morning?")
        self.assertIn("3 May", " ".join(c.spoken_up()))

    def test_a_reply_that_told_it_is_not_repeated(self):
        c = Chat()
        ask(c, PUMP)
        c.agent_over(1, "It was serviced on 3 May.")
        c.brain.jobs_text()
        c.hear("Anything on the pump?", "The pump was serviced on 3 May.")
        self.assertEqual([s for s in c.spoken_up() if "3 May" in s], [])

    def test_not_found_is_told_too(self):
        c = Chat()
        ask(c, ROSES)
        c.agent_over(1, "I could not find any record of it.")
        said = " ".join(c.spoken_up())
        self.assertIn('You asked, "How many roses did we sell in March". Report: I could not find', said)

    def test_three_at_once_are_each_told_once_with_what_they_were_about(self):
        c = Chat()
        for q in (PUMP, LORRY, ROSES):
            ask(c, q)
        c.agent_over(2, "The lorry broke down.")
        c.agent_over(1, "It was serviced on 3 May.")
        c.agent_over(3, "Forty.")
        said = " ".join(c.spoken_up())
        for words in ("About the pump: ", "About the delivery: ", "You asked, \"How many roses"):
            self.assertEqual(said.count(words), 1, said)
        self.assertNotIn("more on screen", said)

    def test_i_will_find_out_without_a_line_still_asks_the_chat(self):
        c = Chat()
        c.hear(PUMP, "I don't know that. I'll find out.")
        c.wait(4)
        self.assertEqual([s["text"] for s in c.sends], [PUMP])

    def test_the_call_ended_before_the_answer_the_next_call_tells_it(self):
        later = Chat()                                  # a new call: nothing of the last one is kept
        later.runs.append({"id": "old", "messageId": "m-old", "status": "running", "activity": "", "result": "", "error": ""})
        later.state()
        later.runs[-1].update(status="completed", result="Your question about the pump: it was serviced on 3 May.")
        later.state()
        said = later.spoken_up()
        self.assertEqual(len([s for s in said if "3 May" in s]), 1, said)


if __name__ == "__main__":
    unittest.main()
