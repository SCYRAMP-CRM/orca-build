"""Only the owner's words (item 355). The rules are tested with stand-in models: the owner is a high tone, someone else a low one, and
the stand-in for the model takes out the low one. The real models are tested when their folders are named by
VOICE_OWN_WORDS_MODEL_DIR and VOICE_OWN_VOICE_MODEL_DIR.   python -B -m unittest test_own_words"""

import asyncio
import tempfile
import time
import unittest

import numpy as np

import own_voice as ov
import own_words as ow
from test_own_voice import OWNER, FakeEmbedder, FakeVad, quiet, tone

SR = ow.SR
MINE, OTHER = 837, 213


def split(x, keep_high=True):
    f = np.fft.rfft(x)
    hz = np.fft.rfftfreq(len(x), 1 / SR)
    f[(hz < 500) if keep_high else (hz >= 500)] = 0
    return np.fft.irfft(f, len(x)).astype(np.float32)


class FakeStream:
    """Takes the low tone out. `wrong` takes the owner out instead; `error` breaks; `slow` takes that many seconds."""

    def __init__(self, wrong=False, error=False, slow=0.0):
        self.wrong, self.error, self.slow = wrong, error, slow

    def push(self, x):
        time.sleep(self.slow)
        if self.error:
            raise RuntimeError("broken")
        return split(x, not self.wrong)


class FakeModel:
    def __init__(self, **how):
        self.how = how

    def stream(self, voice):
        return FakeStream(**self.how)


def pcm(x):
    return ow.as_pcm(x)


def turn(*parts, **how):
    t = ow.Turn(FakeStream(**how), FakeEmbedder(), OWNER)
    x = np.concatenate(parts)
    for a in range(0, len(x), 320):
        t.feed(pcm(x[a:a + 320]))
        if t.pending() >= ow.BLOCK * SR:
            t.work()
    t.work()
    return t, len(x)


def loud(x, freq):
    f = np.abs(np.fft.rfft(x)) / len(x)
    k = int(freq * len(x) / SR)
    return float(f[max(0, k - 3):k + 4].max())


class Decisions(unittest.TestCase):
    def test_someone_talking_at_the_same_time_is_taken_out_and_the_owner_stays(self):
        t, n = turn(tone(MINE, 6) + tone(OTHER, 6))
        sound, kind, _ = t.result(0, n)
        self.assertEqual((kind, len(sound)), ("clean", n))
        self.assertGreater(loud(sound, MINE), 0.1)
        self.assertLess(loud(sound, OTHER), 0.005)

    def test_in_quiet_the_untouched_sound_is_used(self):
        x = tone(MINE, 5)
        t, n = turn(x)
        sound, kind, _ = t.result(0, n)
        self.assertEqual(kind, "raw")
        self.assertTrue(np.allclose(sound, x, atol=1e-4))

    def test_a_turn_without_the_owner_becomes_nothing(self):
        t, n = turn(quiet(0.5), tone(OTHER, 5), quiet(0.5))
        sound, kind, _ = t.result(0, n)
        self.assertEqual((sound, kind), (None, "nobody"))

    def test_a_voice_a_little_like_the_owners_is_left_out_only_when_the_model_kept_nothing_of_it(self):
        between = np.zeros(256)
        between[0], between[3] = 0.36, np.sqrt(1 - 0.36 ** 2)  # matches the print 0.36: neither clearly the owner nor clearly not
        for wrong, kind in ((False, "nobody"), (True, "clean")):  # the stand-in takes the low tone out, or keeps only it
            t = ow.Turn(FakeStream(wrong=wrong), lambda x: between, np.eye(256)[0])
            t.feed(pcm(tone(OTHER, 5)))
            t.work()
            self.assertEqual(t.result(0, 5 * SR)[1], kind)

    def test_the_owner_taken_out_by_mistake_is_put_back(self):
        t, n = turn(tone(MINE, 5) + tone(OTHER, 5, 0.03), wrong=True)
        sound, kind, numbers = t.result(0, n)
        self.assertEqual((kind, numbers["unsure"]), ("raw", True))
        self.assertGreater(loud(sound, MINE), 0.1)

    def test_a_sound_too_short_to_judge_is_never_thrown_away(self):
        for freq in (MINE, OTHER):
            t, n = turn(quiet(0.5), tone(freq, 0.12), quiet(0.5))
            self.assertIsNotNone(t.result(0, n)[0])

    def test_the_exact_silence_of_a_closed_microphone_is_not_given_to_the_model_and_nothing_shifts(self):
        x = np.concatenate([np.zeros(12345, np.float32), tone(MINE, 3) + tone(OTHER, 3)])
        t, n = turn(x)
        given = []
        s = FakeStream()
        t2 = ow.Turn(type("S", (), {"push": lambda self, y: (given.append(len(y)), s.push(y))[1]})(), FakeEmbedder(), OWNER)
        t2.feed(pcm(x))
        t2.work()
        self.assertLess(abs(sum(given) - 3 * SR), 5)
        self.assertEqual((t.n_out, t2.n_out), (n, n))
        self.assertLess(ow.loudness(t2.cleaned(0, 12300)), -100)
        self.assertGreater(loud(t2.cleaned(12345, n), MINE), 0.1)

    def test_a_short_word_of_the_owner_is_kept(self):
        t, n = turn(quiet(0.5), tone(MINE, 0.4), quiet(0.5))
        self.assertIsNotNone(t.result(0, n)[0])

    def test_a_part_of_the_turn_is_the_right_part(self):
        t, n = turn(tone(MINE, 3), quiet(1), tone(OTHER, 4))
        self.assertIsNotNone(t.result(0, 3 * SR)[0])
        self.assertIsNone(t.result(4 * SR, n)[0])

    def test_short_speech_needs_less_of_a_match_but_someone_else_always_scores_below_the_owner(self):
        for points in (ow.OWNER_AT, ow.NOT_OWNER):
            at = [ow.by_length(points, s) for s in (0.1, 0.5, 1, 2, 9)]
            self.assertEqual(at, sorted(at))
        for s in (0.1, 0.5, 1, 2, 9):
            self.assertLess(ow.by_length(ow.NOT_OWNER, s), ow.by_length(ow.OWNER_AT, s))

    def test_too_few_words_for_the_speech_is_not_understood(self):
        self.assertFalse(ow.understood("", tone(MINE, 1)))
        self.assertTrue(ow.understood("yes", tone(MINE, 1)))
        self.assertFalse(ow.understood("one two", tone(MINE, 10)))
        self.assertTrue(ow.understood("one two three four five six", tone(MINE, 10)))


class Call(unittest.TestCase):
    def go(self, work, **how):
        logged, told = [], []

        async def tell(data):
            told.append(data)

        async def run():
            own = ow.OwnWords(FakeModel(**how), FakeEmbedder(), OWNER, {}, lambda e, **n: logged.append((e, n)), tell)
            try:
                return await work(own)
            finally:
                own.shut()

        return asyncio.run(run()), logged, told

    def speak(self, x):
        async def work(own):
            own.open()
            for a in range(0, len(x), 320):
                own.feed(pcm(x[a:a + 320]))
                await asyncio.sleep(0)
            return await own.take(own.turn, 0, len(x))

        return work

    def test_most_of_the_work_is_done_while_the_owner_speaks(self):
        async def work(own):
            x = tone(MINE, 4) + tone(OTHER, 4)
            own.open()
            for a in range(0, len(x), 320):
                own.feed(pcm(x[a:a + 320]))
                await asyncio.sleep(0.0005)
            await asyncio.sleep(0.1)
            return own.turn.pending() / SR, own.turn.n_out / SR

        (left, done), _, _ = self.go(work)
        self.assertLess(left, 1.0)
        self.assertGreater(done, 3.0)

    def test_an_error_gives_the_untouched_sound_and_says_so(self):
        x = tone(MINE, 3) + tone(OTHER, 3)
        (sound, kind, numbers), logged, _ = self.go(self.speak(x), error=True)
        self.assertEqual((kind, len(sound), numbers), ("raw", len(x), {"failed": True}))
        self.assertIn("own_words_error", [e for e, _ in logged])

    def test_too_slow_gives_the_untouched_sound(self):
        was, ow.WAIT_SECS = ow.WAIT_SECS, 0.1
        try:
            (_, kind, numbers), _, _ = self.go(self.speak(tone(MINE, 1)), slow=0.4)
        finally:
            ow.WAIT_SECS = was
        self.assertEqual((kind, numbers), ("raw", {"failed": True}))

    def test_a_sample_deleted_during_the_call_is_forgotten_at_once(self):
        async def work(own):
            own.open()
            own.feed(pcm(tone(MINE, 1)))
            held = own.turn
            own.forget()
            got = await own.take(held, 0, SR)
            own.open()
            return got[1], own.turn, own.voice, own.print, held.print

        self.assertEqual(self.go(work)[0], ("raw", None, None, None, None))

    def test_the_log_holds_numbers_only(self):
        _, logged, _ = self.go(self.speak(tone(MINE, 3)))
        for _, numbers in logged:
            for key, value in numbers.items():
                self.assertTrue(isinstance(value, (int, float)) or value in ("clean", "raw", "nobody"), key)

    def test_the_page_hears_how_the_turn_went(self):
        async def work(own):
            await own.report()  # nothing was heard at all: the page must say that nothing was sent
            own.left_out = 1
            await own.report()

        _, _, told = self.go(work)
        self.assertEqual([(t["heard"], t["leftOut"]) for t in told], [(0, 0), (0, 1)])


class Service(unittest.TestCase):
    """The speech-to-text service with a stand-in recogniser that writes a word for each tone it hears."""

    def talk(self, pieces, own=True, blank=0, **how):
        import stt_sidecar
        from pipecat.frames.frames import InputAudioRawFrame, VADUserStoppedSpeakingFrame

        told, texts, sent = [], [], []

        async def tell(data):
            told.append(data)

        async def run():
            s = stt_sidecar.SidecarSTTService(url="ws://none", model="parakeet-unified")
            s._sample_rate = SR
            s._speech_buffer.set_sample_rate(SR)

            async def transcribe(audio):
                x = ov.as_float(audio)
                sent.append(x)
                heard = [w for w, f in (("mine", MINE), ("other", OTHER)) if loud(x, f) > 0.02]
                return "" if len(sent) <= blank else " ".join(heard * 20)

            s._client.transcribe = transcribe
            s.gate = lambda: True
            s.own = ow.OwnWords(FakeModel(**how), FakeEmbedder(), OWNER, {}, None, tell) if own else None
            frame = lambda x: s.process_audio_frame(InputAudioRawFrame(audio=pcm(x), sample_rate=SR, num_channels=1), None)
            s.turn_opened()
            for x in pieces:
                s._speech_buffer.start()
                for a in range(0, len(x), 320):
                    await frame(x[a:a + 320])
                    await asyncio.sleep(0)
                await s._handle_user_stopped_speaking(VADUserStoppedSpeakingFrame())
                audio, _ = await s._segment_queue.get()
                texts.append([f.text async for f in s.run_stt(audio)])
            s.hear()  # the turn has ended; no more sound comes, as when the page closes its microphone at Done
            await asyncio.sleep(0.01)
            live = s._own_live
            if s.own:
                s.own.shut()
            return live

        live = asyncio.run(run())
        return [" ".join(sorted(set(" ".join(t).split()))) for t in texts], told, sent, live

    def test_only_the_owners_words_reach_the_text(self):
        texts, told, _, live = self.talk([tone(MINE, 4) + tone(OTHER, 4), tone(MINE, 3)])
        self.assertEqual(texts, ["mine", "mine"])
        self.assertEqual(told, [{"type": "own_words", "heard": 2, "leftOut": 0, "unread": 0, "failed": False}])
        self.assertFalse(live)  # nothing is cleaned once the turn is over

    def test_someone_elses_piece_is_left_out_and_a_turn_of_only_those_is_told(self):
        texts, told, _, _ = self.talk([tone(OTHER, 4)])
        self.assertEqual(texts, [""])
        self.assertEqual((told[0]["heard"], told[0]["leftOut"]), (0, 1))

    def test_the_report_waits_for_the_last_words_and_a_cancelled_turn_has_none(self):
        import stt_sidecar

        told = []

        async def tell(data):
            told.append(data["heard"])

        async def run():
            s = stt_sidecar.SidecarSTTService(url="ws://none", model="parakeet-unified")
            s._sample_rate = SR
            s.own = ow.OwnWords(FakeModel(), FakeEmbedder(), OWNER, {}, None, tell)
            s.turn_opened()
            s._transcribing = True
            s.hear()
            await asyncio.sleep(0.05)
            self.assertEqual(told, [])
            s.own.heard, s._transcribing = 1, False
            await asyncio.sleep(0.05)
            self.assertEqual(told, [1])
            s.hear()  # it is told once
            s.turn_opened()
            s.drop()  # cancelled
            s.hear()
            s.turn_opened()
            s.hear()
            s.turn_opened()  # the next turn is open before the last could be told
            await asyncio.sleep(0.05)
            self.assertEqual(told, [1])
            s.own.shut()

        asyncio.run(run())

    def test_a_piece_is_found_however_it_was_cut_and_a_strange_one_is_not(self):
        async def work(own):
            x = pcm(tone(MINE, 2) + np.random.default_rng(3).standard_normal(2 * SR).astype(np.float32) * 0.01)
            own.open(x[:32000])
            first = own.turn
            own.feed(x[32000:])
            own.open()
            pad = bytes(16000)
            got = own.find(x[8000:40000] + pad, len(pad))  # the turn before, while the next one is open already
            return got[0] is first, got[1:], own.find(pcm(tone(OTHER, 1)) + pad, len(pad)), own.find(pad, len(pad))

        self.assertEqual(Call.go(self, work)[0], (True, (4000, 20000), None, None))

    def test_people_who_talk_on_after_done_do_not_keep_the_owners_words_back(self):
        import stt_sidecar
        from pipecat.frames.frames import InputAudioRawFrame

        async def run():
            s = stt_sidecar.SidecarSTTService(url="ws://none", model="parakeet-unified")
            s._sample_rate = SR
            s._speech_buffer.set_sample_rate(SR)
            frame = lambda x: s.process_audio_frame(InputAudioRawFrame(audio=pcm(x), sample_rate=SR, num_channels=1), None)
            s._speech_buffer.start()
            await frame(tone(MINE, 2))
            await s.end()  # Done, with no pause for voice detection to see
            sizes = [s._segment_queue.qsize(), len((await s._segment_queue.get())[0]) // 2]
            await frame(tone(OTHER, 2))
            await s._handle_user_stopped_speaking(None)
            sizes.append(s._segment_queue.qsize())  # what came after Done is nobody's turn
            s.hear()
            await frame(tone(OTHER, 2))
            s.turn_opened(True)  # they are still talking: voice detection will not tell of a new start
            await frame(tone(MINE, 2))
            await s.end()
            return [*sizes, s._segment_queue.qsize(), len((await s._segment_queue.get())[0]) // 2]

        pad = SR // 2
        self.assertEqual(asyncio.run(run()), [1, 2 * SR + pad, 0, 1, 3 * SR + pad])  # the second starts with the second before Listen

    def test_the_noise_filter_steps_aside_while_the_owner_holds_the_turn(self):
        import services

        seen = []

        class Filter:
            async def process_frame(self, frame):
                seen.append(frame.enable)

        async def run():
            services.noise_aside(Filter(), True)
            services.noise_aside(Filter(), False)
            services.noise_aside(None, True)
            await asyncio.sleep(0)

        asyncio.run(run())
        self.assertEqual(seen, [False, True])

    def test_without_the_step_everything_is_as_it_was(self):
        texts, told, _, _ = self.talk([tone(MINE, 3) + tone(OTHER, 3)], own=False)
        self.assertEqual((texts, told), (["mine other"], []))

    def test_cleaned_sound_that_gives_no_words_is_read_again_and_untouched_last(self):
        both = tone(MINE, 4, 0.1) + tone(OTHER, 4, 0.1)
        for blank, text, tries in ((0, "mine", 1), (1, "mine", 2), (2, "mine other", 3)):
            texts, told, sent, _ = self.talk([both], blank=blank)
            self.assertEqual((texts, len(sent), told[0]["unread"]), ([text], tries, 0))

    def test_the_owner_heard_but_no_words_made_out_is_told(self):
        texts, told, sent, _ = self.talk([tone(MINE, 4) + tone(OTHER, 4)], blank=9)
        self.assertEqual((texts, len(sent), told[0]["heard"], told[0]["unread"]), ([""], 3, 1, 1))

    def test_an_error_reads_the_untouched_sound(self):
        texts, told, _, _ = self.talk([tone(MINE, 3) + tone(OTHER, 3)], error=True)
        self.assertEqual((texts, told[0]["failed"]), (["mine other"], True))


class Sample(unittest.TestCase):
    def test_three_seconds_are_kept_beside_the_print_and_go_with_it(self):
        with tempfile.TemporaryDirectory() as folder:
            prints = ov.Prints(folder)
            x = np.concatenate([quiet(2), tone(MINE, 12), quiet(2)])
            sample = ow.pick_sample(x, FakeVad(), FakeEmbedder(), OWNER)
            self.assertEqual(len(sample), 3 * SR * 2)
            self.assertGreater(ow.active_seconds(ov.as_float(sample)), 2.7)  # speech, not the quiet around it
            prints.save("a", OWNER, 12, 0.9)
            self.assertIsNone(prints.sample("a"))  # a print from before: the page asks to record again
            prints.save_sample("a", sample)
            self.assertEqual(prints.sample("a"), sample)
            prints.save_sample("a", None)
            self.assertIsNone(prints.sample("a"))
            prints.save_sample("a", sample)
            prints.delete("a")
            self.assertEqual(list(prints.dir.iterdir()), [])

    def test_each_microphone_has_its_own_and_delete_takes_them_all(self):
        phone, headset = "a" * 32, "b" * 32
        with tempfile.TemporaryDirectory() as folder:
            for microphone, sound in ((phone, b"\1\0"), (headset, b"\2\0")):
                prints = ov.Prints(folder, microphone)
                prints.save("a", OWNER, 12, 0.9)
                prints.save_sample("a", sound * 3 * SR)
            ov.Prints(folder, phone).save("other", OWNER, 12, 0.9)
            self.assertEqual(ov.Prints(folder, phone).sample("a")[:2], b"\1\0")
            self.assertEqual(ov.Prints(folder, headset).sample("a")[:2], b"\2\0")
            self.assertIsNone(ov.Prints(folder, "c" * 32).load("a"))  # a microphone without one gets none of the others
            self.assertIsNone(ov.Prints(folder).load("a"))
            self.assertTrue(ov.status(folder, "a")["enrolled"])
            self.assertFalse(ov.status(folder, "other")["enrolled"])  # a print without its sound
            self.assertTrue(ov.Prints(folder).delete("a"))
            self.assertEqual(len(list(ov.Prints(folder).dir.iterdir())), 1)  # only the other person's
            self.assertFalse(ov.status(folder, "a")["enrolled"])

    def test_only_the_pages_hash_names_a_microphone(self):
        self.assertEqual(ov.microphone_key("AB" * 16), "ab" * 16)
        for wrong in (None, 5, "", "ab", "../" + "a" * 29, "a" * 33):
            self.assertEqual(ov.microphone_key(wrong), "")

    def test_without_the_three_seconds_it_says_so(self):
        log = lambda *a, **k: None
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(ow.for_call(folder, "a", log), (None, "no_sample"))
            ov.Prints(folder).save("a", OWNER, 12, 0.9)
            self.assertEqual(ow.for_call(folder, "a", log), (None, "no_sample"))


class TheSwitch(unittest.TestCase):
    def test_on_and_off_during_the_call_and_a_new_recording_is_taken(self):
        import stt_sidecar

        told, made, aside = [], [], []

        async def tell(data):
            told.append((data["state"], data["why"]))

        async def run():
            s = stt_sidecar.SidecarSTTService(url="ws://none", model="parakeet-unified")
            s._sample_rate = SR
            s._speech_buffer.set_sample_rate(SR)
            answers = [(None, "no_sample")]

            def make(microphone):
                made.append(microphone)
                return answers.pop() if answers else (ow.OwnWords(FakeModel(), FakeEmbedder(), OWNER, {}), "")

            switch = ow.Switch(s, make, lambda: aside.append(s.own is not None), tell)
            await switch.change(True)  # no sample yet
            self.assertIsNone(s.own)
            await switch.change(True)
            first = s.own
            s.turn_opened()
            self.assertTrue(s._own_live)
            await switch.change(False)  # off at once, also in an open turn
            self.assertEqual((s.own, s._own_live, first.turn), (None, False, None))
            await switch.change(True)
            self.assertIs(s.own, first)  # nothing is loaded again
            switch.forget()  # deleted, or recorded again
            await switch.change(True)
            self.assertIsNot(s.own, first)
            self.assertIsNone(first.voice)
            switch.shut()

        asyncio.run(run())
        self.assertEqual(told, [("off", "no_sample"), ("on", ""), ("off", ""), ("on", ""), ("on", "")])
        self.assertEqual((len(made), aside), (3, [False, True, False, True, True]))

    def test_another_microphone_during_the_call(self):
        import stt_sidecar

        told, made = [], []

        async def tell(data):
            told.append((data["state"], data["why"]))

        async def run():
            s = stt_sidecar.SidecarSTTService(url="ws://none", model="parakeet-unified")
            s._sample_rate = SR
            s._speech_buffer.set_sample_rate(SR)

            def make(microphone):
                made.append(microphone)
                return (ow.OwnWords(FakeModel(), FakeEmbedder(), OWNER, {}), "") if microphone == "phone" else (None, "no_sample")

            switch = ow.Switch(s, make, lambda: None, tell, "phone")
            await switch.moved("headset")  # not switched on: nothing to do
            await switch.moved("phone")
            await switch.change(True)
            first = s.own
            await switch.moved("phone")  # the same one
            self.assertIs(s.own, first)
            await switch.moved("headset")  # none for it: everyone is heard, and nothing of the phone's sample is used
            self.assertIsNone(s.own)
            self.assertIsNone(first.voice)
            await switch.moved("phone")
            self.assertIsNotNone(s.own)
            switch.shut()

        asyncio.run(run())
        self.assertEqual(told, [("on", ""), ("off", "no_sample"), ("on", "")])
        self.assertEqual(made, ["phone", "headset", "phone"])


@unittest.skipUnless(ow.find_model(), "model files not available here")
class RealModel(unittest.TestCase):
    def test_sound_comes_out_in_step_and_in_any_size_of_piece(self):
        model = ow.Model()
        rng = np.random.default_rng(1)
        x = (tone(300, 4, 0.1) * (1 + np.sin(np.arange(4 * SR) / 900)) + rng.standard_normal(4 * SR) * 0.01).astype(np.float32)
        voice = model.voice(x[: 3 * SR])
        whole = model.stream(voice).push(x)
        s = model.stream(voice)
        small = np.concatenate([s.push(x[a:a + 700]) for a in range(0, len(x), 700)])
        self.assertLess(len(x) - len(whole), 0.03 * SR)
        self.assertEqual(len(whole), len(small))
        self.assertGreater(ow.loudness(whole) - ow.loudness(whole - small), 25)  # the compressed model rounds a little by piece size

    def test_a_changed_model_file_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            for name in ow.FILES:
                (ow.Path(folder) / name).write_bytes(b"x")
            with self.assertRaises(ValueError):
                ow.Model(ow.Path(folder))


if __name__ == "__main__":
    unittest.main()
