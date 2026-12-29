"""Item 357, the pause inside a sentence, round 2 (r13c): the rest of a sentence joins the job it belongs to also when the job has already ended a few
seconds ago (a short job), and also when it begins with a share-out ("One for goods and one for people.") or a "But" + order ("But change the staircase to
the north side."). A real new request must never join: every wrong join is a fault, every missed join is a fault.
Sentences are made up; the first seven are the tester's race sentences (pause 1.4 s), the others are new.
python -B -m unittest test_pause_join"""

import unittest

from test_jobs import Chat, work

# (first half, title of its job, second half): the second half belongs to the first
JOIN = [
    ("Add two lifts.", "the lifts", "One for goods and one for people."),
    ("Open the soil report.", "the soil report", "And read the part about water."),
    ("I like the first drawing.", "the first drawing", "But change the staircase to the north side."),
    ("Make a feasibility report.", "the feasibility report", "It should cover the Bhubaneshwar plot."),
    # new sentences
    ("Add three windows to the hall.", "the windows", "Two for the north wall and one for the east wall."),
    ("Paint the two bedrooms.", "the bedrooms", "The first for the guests and the other for the staff."),
    ("Write the site notes for Monday.", "the site notes", "But leave out the part about the crane."),
    ("Draw the ground floor plan.", "the plan", "But put the stairs on the left."),
    ("List the contractors for the roof.", "the contractors", "And include the phone numbers."),
    ("Prepare the drawing for the gate.", "the gate drawing", "It needs to show the guard room."),
    ("Add two parking rows.", "the parking rows", "Each with room for ten cars."),
    ("Write a short note about the lift.", "the lift note", "And highlight the part about safety."),
    ("Mark the exits on the plan.", "the exits", "But move the east one to the corner."),
    ("Plan the steel order.", "the steel order", "Both of them for the second tower."),
    ("Add two gates.", "the gates", "Two are for guests."),
    ("Order the tiles.", "the tiles", "One is for the kitchen and one is for the bath."),
]

# second halves that are real new requests, remarks, questions or risky: they must NOT join the job just before
NEW = [
    "Also make a feasibility report for the housing project.",
    "And write a packing list.",
    "Who is Narendra Modi?",
    "But what about the lift?",
    "But I am not sure about that.",
    "One moment please.",
    "Two people are coming tomorrow.",
    "It should be fine.",
    "It should work now.",
    "And send it to the client.",
    "But delete the old report.",
    "Make the basement parking for about one hundred cars.",
    "The weather is nice today.",
    "By the way, who won yesterday?",
    "And then I will go home.",
    "Both are fine.",
    "Another job: make a table of the planets.",
    "For example the roof.",
    "The other day I met the contractor.",
    "Each person gets a copy.",
    "One of my friends is a builder.",
    "Two of us are going to the site.",
    "One in the morning and one at night.",
]


def job_before(first, title, ended):
    c = Chat()
    c.hear(first, "Got it.", work(first, title))
    c.wait(1.3)
    assert [s["text"] for s in c.sends] == [first], c.sends
    if ended:
        c.turn("m-" + c.sends[-1]["id"], "completed", f"{title}: done.")
    c.clock.t += 0.4
    return c


def joined(c):
    return [s["text"] for s in c.sends if s["text"].startswith("Add to")]


class TheRestOfASentence(unittest.TestCase):
    def test_every_second_half_joins_its_job_open_or_ended_a_moment_ago(self):
        missed = []
        for ended in (False, True):
            for first, title, second in JOIN:
                c = job_before(first, title, ended)
                c.hear(second, "Got it.")
                c.wait(5)
                if len(joined(c)) != 1 or len(c.brain.tasks) != 1:
                    missed.append((ended, first, second, [s["text"] for s in c.sends]))
        self.assertEqual(missed, [])

    def test_a_real_new_request_remark_question_or_risky_one_never_joins(self):
        wrong = []
        for ended in (False, True):
            for second in NEW:
                c = job_before("Add two lifts.", "the lifts", ended)
                c.hear(second, "Okay.")
                c.wait(5)
                if joined(c):
                    wrong.append((ended, second, joined(c)))
        self.assertEqual(wrong, [])

    def test_not_when_the_new_speech_began_more_than_three_seconds_after(self):
        for ended in (False, True):
            for first, title, second in JOIN[:6]:
                c = job_before(first, title, ended)
                c.clock.t += 3.0
                c.hear(second, "Okay.")
                c.wait(5)
                self.assertEqual(joined(c), [], (ended, second))

    def test_not_when_the_job_ended_long_ago_or_was_stopped(self):
        c = job_before("Add two lifts.", "the lifts", True)
        c.clock.t += 20.0
        c.brain.tasks[0]["ended"] -= 40.0
        c.hear("One for goods and one for people.", "Okay.")
        c.wait(5)
        self.assertEqual(joined(c), [])
        c = job_before("Add two lifts.", "the lifts", False)
        c.brain.tasks[0].update(state="cancelled", told=True)
        c.hear("One for goods and one for people.", "Okay.")
        c.wait(5)
        self.assertEqual(joined(c), [])

    def test_a_job_that_ended_and_takes_its_second_half_is_open_again_and_reports_once(self):
        c = job_before("Add two lifts.", "the lifts", True)
        c.hear("One for goods and one for people.", "Got it.")
        c.wait(5)
        self.assertEqual(len(c.brain.tasks), 1)
        self.assertIn(c.brain.tasks[0]["state"], ("queued", "running"))
        c.turn("m-" + c.sends[-1]["id"], "completed", "The lifts: one for goods and one for people.")
        c.wait(5)
        said = " ".join(c.spoken_up())
        self.assertEqual(said.count("one for goods"), 1, said)


if __name__ == "__main__":
    unittest.main()
