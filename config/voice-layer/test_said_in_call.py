import unittest

from brain import Brain


class SaidInCall(unittest.TestCase):
    def test_each_request_carries_what_was_said_since_the_one_before(self):
        brain = Brain(now=lambda: 100.0, wall=lambda: 1000.0)
        brain.line("you", "who is Narendra Modi")
        brain.line("voice", "He is the prime minister of India.")
        brain.line("note", "not for the chat")
        brain.line("you", "make a building")
        first = brain._deliver("Make a building.")[0][1]
        self.assertEqual([(l["who"], l["text"]) for l in first["call"]],
                         [("owner", "who is Narendra Modi"), ("voice", "He is the prime minister of India."), ("owner", "make a building")])
        brain.line("you", "make it taller")
        second = brain._deliver("Make it taller.")[0][1]
        self.assertEqual([l["text"] for l in second["call"]], ["make it taller"])


if __name__ == "__main__":
    unittest.main()
