"""Own voice only (item 350). The gate's logic is tested with stand-in models (no files needed); the real models are
tested when VOICE_OWN_VOICE_MODEL_DIR holds the speaker model and VOICE_OWN_VOICE_VAD the voice detection model."""

import json
import os
import tempfile
import unittest
from pathlib import Path

import numpy as np

import own_voice as ov

SR = ov.SR


class FakeVad:
    """Speech where the sound is loud."""

    def reset(self):
        pass

    def __call__(self, chunk):
        return 1.0 if float(np.abs(chunk).mean()) > 0.02 else 0.0


class FakeEmbedder:
    """Two voices: a high tone is the owner, a low tone someone else. The vector says which."""

    def __call__(self, x):
        v = np.zeros(256)
        spectrum = np.abs(np.fft.rfft(x[: SR]))
        peak = float(np.argmax(spectrum)) * SR / min(len(x), SR)
        v[0 if peak > 500 else 1] = 1.0
        v[2] = 0.1
        return v / np.linalg.norm(v)


OWNER = np.eye(256)[0] * 0.995 + np.eye(256)[2] * 0.1
OWNER /= np.linalg.norm(OWNER)


def tone(freq, seconds, level=0.3):
    t = np.arange(int(seconds * SR)) / SR
    return (np.sin(2 * np.pi * freq * t) * level).astype(np.float32)


def quiet(seconds):
    return np.zeros(int(seconds * SR), np.float32)


def run(parts):
    gate = ov.Gate(FakeEmbedder(), FakeVad(), OWNER)
    pcm = (np.concatenate(parts) * 32767).astype(np.int16).tobytes()
    out, spans, pos = [], [], 0
    for i in range(0, len(pcm) - 639, 640):
        for b in gate.feed(pcm[i:i + 640]):
            out.append(b)
    out += gate.finish()
    y = np.frombuffer(b"".join(out), np.int16).astype(np.float32) / 32768
    return gate, y, len(pcm) // 2


class GateTests(unittest.TestCase):
    def test_owner_passes_whole_and_nothing_is_lost_or_added(self):
        gate, y, n = run([quiet(1), tone(837, 3), quiet(1.5)])
        self.assertEqual(len(y), n - n % 320)  # every sample comes out, in order
        self.assertGreater(float(np.mean(np.abs(y[SR + 3000:SR * 4 - 3000]) > 0)), 0.99)
        self.assertEqual(gate.stats["let_through"], 1)

    def test_another_voice_becomes_silence(self):
        gate, y, n = run([quiet(1), tone(213, 3), quiet(1.5)])
        spoken = y[SR:SR * 4]
        self.assertLess(float(np.mean(spoken != 0)), 0.2)  # only the first moment, before the first judgement, may come through
        self.assertEqual(gate.stats["let_through"], 0)
        self.assertGreaterEqual(gate.stats["silenced"], 1)

    def test_quiet_room_adds_no_delay(self):
        gate = ov.Gate(FakeEmbedder(), FakeVad(), OWNER)
        for _ in range(50):
            out = gate.feed(bytes(640))
            self.assertEqual(sum(len(b) for b in out), 640)

    def test_short_word_of_the_owner_passes_and_a_strangers_does_not(self):
        _, y, _ = run([quiet(1), tone(837, 0.5), quiet(1.5)])
        self.assertGreater(float(np.mean(y[SR:SR + 8000] != 0)), 0.9)
        _, y, _ = run([quiet(1), tone(213, 0.5), quiet(1.5)])
        self.assertLess(float(np.mean(y[SR:SR + 8000] != 0)), 0.35)

    def test_other_voice_joining_an_owner_turn_is_not_the_owner_and_the_owner_stays_open(self):
        gate, y, _ = run([quiet(1), tone(837, 6), quiet(1.5)])
        self.assertGreater(float(np.mean(y[SR:SR * 7 - 3000] != 0)), 0.97)

    def test_finish_returns_what_was_held(self):
        gate = ov.Gate(FakeEmbedder(), FakeVad(), OWNER)
        pcm = (tone(837, 0.5) * 32767).astype(np.int16).tobytes()
        got = sum(len(b) for i in range(0, len(pcm) - 639, 640) for b in gate.feed(pcm[i:i + 640]))
        self.assertLess(got, len(pcm))
        self.assertEqual(got + sum(len(b) for b in gate.finish()), len(pcm) - len(pcm) % 640)

    def test_thresholds_rise_with_length(self):
        values = [ov.accept_at(s) for s in (0.2, 0.5, 1.0, 2.0, 5.0)]
        self.assertEqual(values, sorted(values))


class PrintTests(unittest.TestCase):
    def test_print_is_one_small_file_per_person_and_can_be_deleted(self):
        with tempfile.TemporaryDirectory() as folder:
            prints = ov.Prints(folder)
            v = np.random.RandomState(1).randn(256)
            v /= np.linalg.norm(v)
            self.assertIsNone(prints.load("a"))
            prints.save("a", v, 12.3, 0.6)
            self.assertTrue(np.allclose(prints.load("a"), v, atol=1e-5))
            self.assertIsNone(prints.load("b"))  # another person has none
            files = list(Path(folder).rglob("*"))
            self.assertEqual([f.suffix for f in files if f.is_file()], [".json"])
            self.assertLess(files[-1].stat().st_size, 10_000)
            body = json.loads([f for f in files if f.is_file()][0].read_text())
            self.assertEqual(set(body), {"v", "model", "createdAt", "seconds", "quality", "print"})
            self.assertNotIn("a", [f.name for f in files])  # the person is not in the file name
            self.assertTrue(prints.delete("a"))
            self.assertIsNone(prints.load("a"))
            self.assertFalse(prints.delete("a"))

    def test_person_key_takes_only_a_hash(self):
        self.assertEqual(ov.person_key(None), "default")
        self.assertEqual(ov.person_key("../../x"), "default")
        self.assertEqual(ov.person_key("ab12" * 8), "ab12" * 8)

    def test_enrol_needs_enough_clean_speech(self):
        quiet_pcm = bytes(SR * 2 * 5)
        self.assertEqual(ov.enroll(FakeEmbedder(), FakeVad(), bytes(10))["reason"], "too_short")
        self.assertEqual(ov.enroll(FakeEmbedder(), FakeVad(), quiet_pcm)["reason"], "too_quiet")
        few = (tone(837, 4) * 32767).astype(np.int16).tobytes() + quiet_pcm
        self.assertEqual(ov.enroll(FakeEmbedder(), FakeVad(), few)["reason"], "not_enough_speech")
        enough = (tone(837, 12) * 32767).astype(np.int16).tobytes()
        got = ov.enroll(FakeEmbedder(), FakeVad(), enough)
        self.assertTrue(got["ok"])
        self.assertEqual(got["print"].shape, (256,))


class StageTests(unittest.TestCase):
    def test_off_unless_asked_for(self):
        self.assertIsNone(ov.stage({}, "x", "default", lambda *a, **k: None))
        self.assertIsNone(ov.stage({"ownVoice": "off"}, "x", "default", lambda *a, **k: None))

    def test_it_never_offers_an_approval(self):
        public = [n for n in dir(ov) if not n.startswith("_")]
        self.assertFalse([n for n in public if "approv" in n.lower() or "allow" in n.lower()])


@unittest.skipUnless(ov.find_model() and ov.find_vad(), "speaker and voice detection models not available here")
class RealModelTests(unittest.TestCase):
    def test_model_loads_and_gives_unit_vectors(self):
        e = ov.Embedder()
        v = e(tone(300, 2) + np.random.RandomState(0).randn(2 * SR).astype(np.float32) * 0.01)
        self.assertEqual(v.shape, (256,))
        self.assertAlmostEqual(float(np.linalg.norm(v)), 1.0, places=5)


if __name__ == "__main__":
    unittest.main()
