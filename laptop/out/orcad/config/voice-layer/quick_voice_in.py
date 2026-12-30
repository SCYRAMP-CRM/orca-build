"""Item 357, part 4: the owner's voice reaches the voice detection 0.06 s sooner.

aiortc builds the receiver's audio jitter buffer as JitterBuffer(capacity=16, prefetch=4); that buffer keeps prefetch-1 = 3 complete 20 ms frames
back at all times, so every frame of the owner's voice leaves it 0.06 s late. With prefetch=1 a frame leaves as soon as it is complete. Order and
the waiting for a missing packet stay as they are; only the three frames kept back are given up. aiortc itself is not edited: this replaces the
class its receiver module uses, for audio only, and does nothing if aiortc looks different from what was checked.
"""

import inspect

PREFETCH = 1       # frames of the owner's voice kept back (aiortc's own: 4 means 3 kept back)
THEIRS = 4


def install() -> bool:
    try:
        import aiortc.rtcrtpreceiver as receiver
        from aiortc.jitterbuffer import JitterBuffer

        names = list(inspect.signature(JitterBuffer.__init__).parameters)
        if names[:4] != ["self", "capacity", "prefetch", "is_video"] or receiver.JitterBuffer is not JitterBuffer:
            return False
        if getattr(receiver.JitterBuffer, "quick_voice_in", False):
            return True
        if JitterBuffer(16, THEIRS)._keep != THEIRS - 1:
            return False

        class QuickVoiceIn(JitterBuffer):
            quick_voice_in = True

            def __init__(self, capacity: int, prefetch: int = 0, is_video: bool = False) -> None:
                super().__init__(capacity, PREFETCH if (not is_video and prefetch == THEIRS) else prefetch, is_video)

        receiver.JitterBuffer = QuickVoiceIn
        return True
    except Exception:
        return False
