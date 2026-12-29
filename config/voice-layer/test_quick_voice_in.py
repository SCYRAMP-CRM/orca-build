"""Item 357, part 4: the quicker jitter buffer for the owner's voice gives the same frames in the same order, only sooner."""

import unittest

import aiortc.rtcrtpreceiver as receiver
from aiortc.jitterbuffer import JitterBuffer
from aiortc.rtp import RtpPacket

import quick_voice_in

ORIGINAL = JitterBuffer


def packet(n: int) -> RtpPacket:
    made = RtpPacket(payload_type=111, sequence_number=n, timestamp=960 * n, payload=n.to_bytes(2, "big"))
    made._data = made.payload      # what the receiver sets when it parses a packet
    return made


def run(buffer, arrivals) -> list[int]:
    out = []
    for n in arrivals:
        _, frames = buffer.add(packet(n))
        out += [int.from_bytes(f.data, "big") for f in frames]
    return out


class QuickVoiceIn(unittest.TestCase):
    def setUp(self):
        self.saved = receiver.JitterBuffer
        receiver.JitterBuffer = ORIGINAL
        self.assertTrue(quick_voice_in.install())
        self.quick = receiver.JitterBuffer
        self.addCleanup(setattr, receiver, "JitterBuffer", self.saved)

    def same_but_sooner(self, arrivals):
        theirs = run(ORIGINAL(16, 4), arrivals)
        ours = run(self.quick(16, 4), arrivals)
        self.assertEqual(ours[:len(theirs)], theirs)                  # the same frames in the same order
        self.assertEqual(ours, sorted(ours))                          # and in order
        self.assertEqual(len(ours) - len(theirs), 3)                  # exactly the three frames (0.06 s) they kept back come out in addition
        return theirs, ours

    def test_in_order_every_frame_leaves_three_sooner(self):
        theirs, ours = self.same_but_sooner(list(range(40)))
        self.assertEqual(len(theirs), 36)        # four 20 ms frames stay in their buffer
        self.assertEqual(ours, list(range(39)))  # one (a frame is complete when the next packet shows it ended)

    def test_two_packets_swapped(self):
        arrivals = list(range(10)) + [11, 10] + list(range(12, 40))
        _, ours = self.same_but_sooner(arrivals)
        self.assertEqual(ours, list(range(39)))

    def test_a_burst_of_five_late_ones_waits_for_them_and_loses_none(self):
        arrivals = list(range(10)) + list(range(15, 25)) + list(range(10, 15)) + list(range(25, 40))
        _, ours = self.same_but_sooner(arrivals)
        self.assertEqual(ours, list(range(39)))

    def test_one_lost_packet_is_given_up_on_at_the_same_time_and_nothing_else_is_lost(self):
        arrivals = [n for n in range(80) if n != 20]
        theirs, ours = self.same_but_sooner(arrivals)
        # the lost packet and the frame before it (it ends only when the next packet shows it) are missing in both; nothing else
        self.assertEqual(set(range(80)) - set(theirs), {19, 20, 76, 77, 78, 79})
        self.assertEqual(set(range(80)) - set(ours), {19, 20, 79})

    def test_only_the_incoming_voice_changes(self):
        video = receiver.JitterBuffer(capacity=512, is_video=True)
        self.assertEqual(video._keep, 0)
        self.assertEqual(self.quick(16, 4)._keep, 0)
        self.assertEqual(self.quick(16, 8)._keep, 7)                  # another request is left as it was
        self.assertEqual(ORIGINAL(16, 4)._keep, 3)

    def test_it_does_nothing_when_aiortc_looks_different(self):
        class Other:
            def __init__(self, capacity, other=0):
                pass

        receiver.JitterBuffer = Other
        self.assertFalse(quick_voice_in.install())
        self.assertIs(receiver.JitterBuffer, Other)


if __name__ == "__main__":
    unittest.main()
