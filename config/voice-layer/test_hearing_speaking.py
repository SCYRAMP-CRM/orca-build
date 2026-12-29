"""Item 357, part 4: the end of a turn, the sound gate, figures read aloud. Needs the voice environment's Python:
<venv>/Scripts/python.exe -B -m unittest test_hearing_speaking"""

import asyncio
from unittest import mock
import os
import time
import unittest

import say_words
import services
import speaking
import turn_end
from pipecat.frames.frames import (
    InterruptionFrame, TranscriptionFrame, TTSAudioRawFrame, TTSStartedFrame, TTSStoppedFrame, VADUserStartedSpeakingFrame, VADUserStoppedSpeakingFrame,
)
from pipecat.processors.frame_processor import FrameDirection

# Written after the rule, and not used to set it.
CLOSED = """Who won the match yesterday?|Turn the lights off.|What is it for?|Yes I do.|Delete the third row.|Where are you from?|That is what I want.|
Is it raining?|How many people work there?|Put it back.|Tell me what you have.|I think so.|Which one do you like?|Draw a small house.|Not now.|
Where is it?|Book a table for two.|What are they?|Check the plumbing again.|When the report is ready, read me the summary.|
If it fails, tell me.|How much does it have?|Look around.|Say that again.|Can you do this?|Name the tallest tower.|Stop.|Good morning.""".replace("\n", "").split("|")
OPEN = """Turn off the lights in the|Delete the third row and|I need a table for|The walls should be|Draw a small house with|She told me that|
Put the kitchen next to|Check the plumbing because|When the drawing is finished|If the ground is too soft|Book a room at|Compare it with the|
The total is about|What I want is|We should ask our|Make it blue or|The height must be at least 20 metres and|Write to the client that is,|Let me see, um|
There are two things|My question is|So the|I think we should|How about a""".replace("\n", "").split("|")


class TurnEnd(unittest.TestCase):
    def test_new_finished_sentences_are_not_held_open(self):
        wrong = [t for t in CLOSED if turn_end.look(t, 0.9) != turn_end.FINISHED]
        self.assertEqual(wrong, [])

    def test_new_thoughts_left_open_are_seen(self):
        wrong = [t for t in OPEN if turn_end.look(t, 0.95) == turn_end.FINISHED]
        self.assertEqual(wrong, [])

    def test_a_full_stop_from_the_recogniser_does_not_close_an_open_thought(self):
        self.assertEqual(turn_end.look("Make a feasibility report for.", 0.98), turn_end.UNFINISHED)
        self.assertEqual(turn_end.look("Make it G plus.", 0.95), turn_end.UNFINISHED)

    def test_the_owners_four_sentences_are_finished_even_when_smart_turn_is_not_sure(self):
        self.assertEqual(turn_end.look("Who is Narendra Modi?", 0.2), turn_end.FINISHED)
        for text in ("Make a G plus 22 building.", "How far is the building?", "Make it G plus 25 instead."):
            self.assertEqual(turn_end.look(text, 0.9), turn_end.FINISHED)

    def test_a_question_or_order_that_stands_whole_is_finished_to_speak_without_a_full_stop(self):
        for text in ("Make a G plus 22 building", "Who is Narendra Modi", "How far is the building", "Make it G plus 25 instead", "Delete the old drafts",
                     "Send me a short summary here", "Show me the cost sheet", "Go ahead", "Yes", "No", "Stop", "No need to do anything", "The first one",
                     "When will the Navi Mumbai site be ready", "When will the Navi Mumbai site be ready?"):
            self.assertEqual(turn_end.look_to_speak(text, 0.3), turn_end.FINISHED, text)

    def test_when_a_request_may_leave_for_the_chat_look_is_unchanged(self):
        # "Also make a feasibility report for a housing project." stands whole too, and must not leave alone: hold.py keeps look()
        self.assertEqual(turn_end.look("Also make a feasibility report for a housing project", 0.3), turn_end.DOUBTFUL)
        self.assertEqual(turn_end.look("Make a G plus 22 building", 0.79), turn_end.DOUBTFUL)
        self.assertEqual(turn_end.look("Make a G plus 22 building.", 0.79), turn_end.FINISHED)

    def test_the_sound_waits_by_kind(self):
        wait = lambda text, smart=0.9: turn_end.sound_wait(turn_end.look_to_speak(text, smart), text)
        self.assertEqual(wait("Who is Narendra Modi?"), 1.0)
        self.assertEqual(wait("How far is the building"), 1.0)
        self.assertEqual(wait("Make a G plus 22 building."), 1.2)
        self.assertEqual(wait("Yes."), 1.0)
        self.assertEqual(wait("The first one"), 1.0)
        self.assertEqual(wait("Make a report for", 0.9), turn_end.SOUND[turn_end.UNFINISHED])

    def test_orders_and_questions_that_hang_stay_open(self):
        for text in ("Make it G plus", "Send the report to", "Can you check whether", "Make a feasibility report for", "Who is the", "When the report is ready",
                     "If the plot is smaller than one acre", "And then also add", "Please send the Hyderabad report to"):
            self.assertNotEqual(turn_end.look_to_speak(text, 0.3), turn_end.FINISHED, text)

    def test_the_times_grow_with_the_doubt(self):
        for table in (turn_end.DECIDE, turn_end.SOUND, turn_end.SEND):
            self.assertEqual(sorted(table[k] for k in turn_end.ORDER), [table[k] for k in turn_end.ORDER])


def words(text, finalized=True):
    frame = TranscriptionFrame(text, "", "2026-12-29T00:00:00Z")
    frame.finalized = finalized
    return frame


class FakeAnalyzer:
    _model_executor, _audio_buffer = None, []

    def __init__(self, probability):
        self.probability = probability

    def update_vad_start_secs(self, _):
        pass

    def clear(self):
        pass

    def _process_speech_segment(self, _):
        return None, type("R", (), {"probability": self.probability})()


class Stop(unittest.IsolatedAsyncioTestCase):
    def make(self, smart):
        self.flags = services.Flags(services.choose({}))
        stop = services.WordsAndSmartTurn(self.flags, turn_analyzer=FakeAnalyzer(smart))
        self.ends = []

        async def report(**_):
            self.ends.append(time.monotonic())

        stop.report_user_turn_stopped = report
        return stop

    async def turn(self, stop, text, wait):
        await stop.handle_user_turn_started()
        await stop.process_frame(VADUserStartedSpeakingFrame(start_secs=0.2))
        await stop.process_frame(VADUserStoppedSpeakingFrame(stop_secs=0.2))
        began = time.monotonic() - 0.2
        await stop.process_frame(words(text))
        await asyncio.sleep(wait)
        return [round(t - began, 1) for t in self.ends]

    async def test_a_finished_sentence_ends_at_once_and_its_sound_waits_until_it_is_safe(self):
        self.assertEqual(await self.turn(self.make(0.9), "How far is the building?", 0.05), [0.2])
        self.assertAlmostEqual(self.flags.sound_from - self.flags.speech_end, turn_end.SOUND_KIND["question"], 1)

    async def test_an_open_thought_waits_and_speech_cancels_the_wait(self):
        stop = self.make(0.98)
        self.assertEqual(await self.turn(stop, "Make a report for", 0.3), [])
        await stop.process_frame(VADUserStartedSpeakingFrame(start_secs=0.2))
        await asyncio.sleep(1.5)
        self.assertEqual(self.ends, [])

    async def test_an_open_thought_that_was_the_end_is_answered_after_1_6_s_not_3(self):
        ended = await self.turn(self.make(0.1), "Make a report for", 1.7)
        self.assertEqual(len(ended), 1)
        self.assertTrue(1.6 <= ended[0] <= 1.8, ended)

    async def test_after_an_early_answer_was_dropped_the_next_one_waits(self):
        stop = self.make(0.9)
        await self.turn(stop, "Make a report.", 0.05)
        self.flags.spoke_again()
        self.ends.clear()
        ended = await self.turn(stop, "Include the parking.", 0.85)
        self.assertEqual(len(ended), 1)
        self.assertTrue(0.8 <= ended[0] <= 1.0, ended)     # a busy computer wakes the timer a little late

    async def test_a_sound_without_words_ends_its_empty_turn(self):
        stop = self.make(0.9)
        await stop.handle_user_turn_started()
        await stop.process_frame(VADUserStoppedSpeakingFrame(stop_secs=0.2))
        await stop.no_words()
        self.assertEqual(len(self.ends), 1)


class Gate(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.flags = services.Flags(services.choose({}))
        self.gate = self.flags.gate = speaking.SoundGate(self.flags)
        self.out = []

        async def push(frame, direction=FrameDirection.DOWNSTREAM):
            self.out.append((time.monotonic(), frame))

        async def base(*_):
            pass

        self.gate.push_frame = push
        self.base, speaking.FrameProcessor.process_frame = speaking.FrameProcessor.process_frame, base
        self.addCleanup(setattr, speaking.FrameProcessor, "process_frame", self.base)

    async def asyncTearDown(self):
        await self.gate.stop()

    async def give(self, seconds=1.0):
        for frame in (TTSStartedFrame(), TTSAudioRawFrame(audio=b"\1\0" * int(24000 * seconds), sample_rate=24000, num_channels=1), TTSStoppedFrame()):
            await self.gate.process_frame(frame, FrameDirection.DOWNSTREAM)

    def heard(self):
        return round(sum(len(f.audio) for _, f in self.out if isinstance(f, TTSAudioRawFrame)) / 48000, 2)

    async def test_sound_waits_for_its_time_and_keeps_speaking_pace(self):
        self.flags.sound_from = time.monotonic() + 0.3
        await self.give()
        await asyncio.sleep(0.2)
        self.assertEqual(self.heard(), 0)
        await asyncio.sleep(0.3)
        self.assertTrue(0.2 <= self.heard() <= 0.6, self.heard())

    async def test_nothing_starts_while_the_owner_speaks(self):
        await self.gate.process_frame(VADUserStartedSpeakingFrame(start_secs=0.2), FrameDirection.DOWNSTREAM)
        await self.give()
        await asyncio.sleep(0.2)
        self.assertEqual(self.heard(), 0)
        await self.gate.process_frame(VADUserStoppedSpeakingFrame(stop_secs=0.2), FrameDirection.DOWNSTREAM)
        await asyncio.sleep(0.2)
        self.assertGreater(self.heard(), 0)

    async def test_in_listen_and_done_a_television_does_not_hold_the_answer_but_an_open_press_does(self):
        self.flags.set_mode("listen-done")
        self.flags.button_stop = services.ButtonStop(flags=self.flags)
        await self.gate.process_frame(VADUserStartedSpeakingFrame(start_secs=0.2), FrameDirection.DOWNSTREAM)
        self.flags.button_stop.open = True
        await self.give()
        await asyncio.sleep(0.15)
        self.assertEqual(self.heard(), 0)
        self.flags.button_stop.open = False
        await asyncio.sleep(0.15)
        self.assertGreater(self.heard(), 0)

    async def test_a_pause_holds_the_rest_and_nothing_is_lost(self):
        await self.give(0.6)
        await asyncio.sleep(0.1)
        self.gate.pause()
        before = self.heard()
        await asyncio.sleep(0.3)
        self.assertEqual(self.heard(), before)
        self.gate.resume()
        await asyncio.sleep(0.7)
        self.assertEqual(self.heard(), 0.6)

    async def test_an_interruption_drops_the_rest(self):
        await self.give()
        await asyncio.sleep(0.1)
        await self.gate.process_frame(InterruptionFrame(), FrameDirection.DOWNSTREAM)
        before = self.heard()
        await asyncio.sleep(0.3)
        self.assertEqual(self.heard(), before)
        self.assertFalse(self.gate.busy() and self.gate.waiting)

    async def start(self, frame):
        s, seen = services.LiveVADStart(self.flags), []

        async def report(**more):
            seen.append(more)

        s.report_user_turn_started = report
        await s.process_frame(frame)
        return s, seen

    async def test_a_sound_over_the_voice_pauses_it_at_once_and_its_length_alone_does_not_cut_it(self):
        await self.give()
        s, seen = await self.start(VADUserStartedSpeakingFrame(start_secs=0.2))
        self.assertIsNotNone(self.gate.paused_at)
        await asyncio.sleep(2.5)          # a long cough, a door, a fan: no words
        self.assertEqual(seen, [])

    async def test_a_sound_that_never_ends_is_taken_as_the_owner_in_the_end(self):
        await self.give()
        with mock.patch.object(services, "CONFIRM_SECS", 0.2):
            s, seen = await self.start(VADUserStartedSpeakingFrame(start_secs=0.2))
            await asyncio.sleep(0.35)
        self.assertEqual(seen, [{"enable_interruptions": True}])

    async def test_after_long_speech_the_voice_waits_for_its_words_and_does_not_start_again_under_them(self):
        with mock.patch.object(speaking, "PAUSE_LIMIT", 0.3):
            await self.give(0.6)
            await asyncio.sleep(0.1)
            await self.gate.process_frame(VADUserStartedSpeakingFrame(start_secs=0.2), FrameDirection.DOWNSTREAM)
            self.gate.pause()
            before = self.heard()
            await asyncio.sleep(0.5)      # longer than the limit, still speaking
            await self.gate.process_frame(VADUserStoppedSpeakingFrame(stop_secs=0.2), FrameDirection.DOWNSTREAM)
            await asyncio.sleep(0.15)     # the words are on their way
            self.assertEqual(self.heard(), before)
            await asyncio.sleep(0.8)      # none came: it goes on by itself
            self.assertEqual(self.heard(), 0.6)

    async def test_mm_lets_the_voice_go_on_and_stop_does_not(self):
        for text, goes_on, reports in (("Mm-hmm.", True, 0), ("Okay.", True, 0), ("Stop.", False, 1), ("Who is that?", False, 1)):
            s, seen, dropped = services.LiveWordsStart(self.flags), [], []

            async def report(**more):
                seen.append(more)

            async def drop():
                dropped.append(1)

            s.report_user_turn_started, s.trigger_reset_aggregation = report, drop
            self.gate.pause()
            await s._handle_transcription(words(text))
            self.assertEqual((self.gate.paused_at is None, len(seen)), (goes_on, reports), text)
            self.gate.resume()

    async def test_yes_to_a_question_is_an_answer(self):
        self.flags.asking = lambda: True
        s, seen = services.LiveWordsStart(self.flags), []

        async def report(**more):
            seen.append(more)

        s.report_user_turn_started = report
        self.gate.pause()
        await s._handle_transcription(words("Yes."))
        self.assertEqual(len(seen), 1)


class Aloud(unittest.TestCase):
    def test_figures_units_and_signs(self):
        for text, want in {
            "A G+22 tower.": "A G plus 22 tower.", "It costs ₹40 crore.": "It costs 40 crore rupees.", "It is 1,200 sq ft.": "It is 1200 square feet.",
            "About 3.5% more.": "About 3.5 percent more.", "Use 10-12 floors.": "Use 10 to 12 floors.", "Rs. 1,50,000 a month": "1 lakh 50 thousand rupees a month",
            "4,047 m² & a road": "4047 square metres and a road", "**Done**": "Done", "$2.5 million": "2.5 million dollars",
        }.items():
            self.assertEqual(say_words.spoken(text), want)

    def test_dates_and_plain_words_stay(self):
        for text in ("Since May 2014 it is open.", "I'm on it.", "Version 5-6 is out."):
            self.assertEqual(say_words.spoken(text), text)

    def test_the_first_piece_is_short_and_no_word_is_lost(self):
        text = ("Narendra Modi is the Prime Minister of India, and he has held that office since May 2014. Dr. Rao was here at 3.5 percent. Is that all?")
        out = say_words.pieces(text)
        self.assertEqual(out[0][0], "Narendra Modi is the Prime Minister of India,")
        self.assertEqual(" ".join(p for p, _ in out).split(), text.split())
        self.assertEqual(say_words.pieces("Yes, it is done.")[0][0], "Yes, it is done.")


class TrialTables(unittest.TestCase):
    def test_a_trial_can_change_single_times_and_nothing_else(self):
        import importlib
        import os
        before = dict(turn_end.SOUND)
        os.environ["VOICE_TURN_TABLES"] = '{"SOUND": {"finished": 0.5, "nonsense": 9}, "DECIDE": {"unfinished": 99}}'
        try:
            importlib.reload(turn_end)
            self.assertEqual(turn_end.SOUND["finished"], 0.5)
            self.assertEqual(turn_end.SOUND["doubtful"], before["doubtful"])
            self.assertNotIn("nonsense", turn_end.SOUND)
            self.assertEqual(turn_end.DECIDE["unfinished"], 1.6)    # more than 10 s is refused
        finally:
            del os.environ["VOICE_TURN_TABLES"]
            importlib.reload(turn_end)
        self.assertEqual(turn_end.SOUND, before)


class FirstPiece(unittest.IsolatedAsyncioTestCase):
    async def cut(self, text):
        from pipecat.utils.text.base_text_aggregator import TextType  # noqa: F401
        import voice_kokoro
        from pipecat.utils.text.base_text_aggregator import AggregationType

        ag, out = voice_kokoro.FirstPieceSooner(aggregation_type=AggregationType.SENTENCE), []
        for i in range(0, len(text), 3):
            async for piece in ag.aggregate(text[i:i + 3]):
                out.append(piece.text)
        last = await ag.flush()
        return out + ([last.text] if last else [])

    async def test_the_first_words_go_out_as_soon_as_they_can_stand_alone(self):
        out = await self.cut("Narendra Modi is the Prime Minister of India, and he has held that office since May 2014.")
        self.assertEqual(out[0], "Narendra Modi")
        self.assertEqual(" ".join(out).split(), "Narendra Modi is the Prime Minister of India, and he has held that office since May 2014.".split())
        self.assertEqual((await self.cut("Sure, the chat is working on it."))[0], "Sure,")
        self.assertEqual(await self.cut("Yes, it is done."), ["Yes,", "it is done."])

    async def test_short_answers_and_open_words_are_not_cut(self):
        for text in ("The answer is four.", "Let me check.", "Dr. Rao will make a G plus 22 building for you today."):
            self.assertEqual(await self.cut(text), [text])
        self.assertEqual((await self.cut("The report covers the plot and the cost."))[0], "The report covers")   # a phrase that can stand alone

    def test_a_first_piece_runs_on_into_the_next_without_a_gap(self):
        self.assertEqual(say_words.pieces("Narendra Modi", True)[-1][1], 0.02)
        self.assertEqual(say_words.pieces("Narendra Modi is old.", True)[-1][1], 0.28)
        self.assertEqual(say_words.pieces("Okay.", True)[-1][1], 0.15)      # a one-word opener is followed soon by the answer
        self.assertEqual(say_words.pieces("is the Prime Minister of India, and he has held that office since May 2014 and more.", True, 24)[0][0],
                         "is the Prime Minister of India,")
        self.assertEqual(len(say_words.pieces("Hello Dr. Rao. I am here.", True)), 2)


class WhichOne(unittest.TestCase):
    def setUp(self):
        import card
        self.card = card
        card._held.clear()
        card._held.update({"card": "CARD", "cpu": "CPU"})
        card._speed.update(cpu=None, card=None)
        card._asked = 0

    def tearDown(self):
        self.card._held.clear()

    def test_the_processor_goes_first_and_the_card_is_tried_so_both_are_measured(self):
        self.assertEqual(self.card.best("f", True)[1], "cpu")
        self.assertEqual(self.card.best("f", False)[1], "card")    # a later piece measures the card

    def test_the_card_takes_the_front_only_when_it_is_clearly_faster(self):
        for where, secs in (("cpu", .4), ("card", .2)):
            self.card.record(where, secs, 10)
        self.assertEqual(self.card.best("f", True)[1], "card")
        self.card._speed.update(cpu=.3, card=.3)
        self.assertEqual(self.card.best("f", True)[1], "cpu")      # about equal: the processor, which is not shared with the speech maker's other work
        self.card._speed.update(cpu=.2, card=.4)
        self.assertEqual(self.card.best("f", True)[1], "cpu")

    def test_later_pieces_now_and_then_go_to_the_one_behind(self):
        self.card._speed.update(cpu=.2, card=.4)
        seen = [self.card.best("f", False)[1] for _ in range(12)]
        self.assertEqual(seen.count("card"), 2)

    def test_without_the_card_it_is_the_processor(self):
        self.card._held.pop("card")
        self.assertEqual(self.card.best("f", True)[1], "cpu")


class Hum(unittest.TestCase):
    def test_every_spelling_of_a_hum_is_only_listening_and_words_are_not(self):
        for text in ("Mm.", "Mmhum", "Mhmm.", "Uhhuh", "Humm", "Mm-hmm", "Hmm", "mm hmm", "Uh-huh"):
            self.assertTrue(services.only_listening(text), text)
        for text in ("Muhammad", "Hum a tune", "Make it", "No", "Wait", "Hush", "Uh no", "Mum"):
            self.assertFalse(services.only_listening(text), text)


class LoneNo(unittest.TestCase):
    def test_a_lone_word_that_sounds_like_no_is_a_no(self):
        import rules

        for text in ("No.", "Novo.", "Nova", "Know.", "Nope", "nah", "Naw.", "No thanks", "Noh"):
            self.assertTrue(rules.clearly_refuses(text), text)

    def test_nothing_unclear_is_a_yes(self):
        import rules

        for text in ("Novo.", "Nova", "Know", "Now", "Noh", "mm", "", "Sari no", "Yeah no"):
            self.assertFalse(rules.explicitly_approves(text), text)
            self.assertFalse(rules.confirms_passing_on(text), text)


class ReadyMade(unittest.IsolatedAsyncioTestCase):
    def make_voice(self):
        import numpy as np
        from pipecat.services.kokoro import tts as kokoro
        from pipecat.transcriptions.language import Language

        import card
        import voice_kokoro

        calls = []

        class Fake:
            voices = {"af_heart": 1}

            def create(self, text, voice, speed, lang):
                calls.append(text)
                return np.full(2400, .1, np.float32), 24000

        kokoro.Kokoro = lambda *paths: Fake()
        for name in ("best", "state"):
            original = getattr(card, name)
            self.addCleanup(setattr, card, name, original)
        card.best = lambda folder, first=False: (Fake(), "cpu")
        card.state = lambda: "off"
        voice = voice_kokoro.Voice(folder=".", model_path=os.devnull, voices_path=os.devnull, settings=kokoro.KokoroTTSService.Settings(voice="af_heart", language=Language.EN_US, speed=1.0))
        return voice, calls, voice_kokoro

    def test_the_quiet_before_the_first_piece_is_cut_short_and_nothing_else(self):
        import numpy as np

        import voice_kokoro

        sound = np.concatenate([np.zeros(2400, np.float32), np.full(4800, .3, np.float32)])
        out = voice_kokoro.trim_lead(sound)
        self.assertEqual(len(out), 4800 + int(voice_kokoro.LEAD_KEEP * voice_kokoro.RATE))
        self.assertTrue((out[-4800:] == .3).all())
        self.assertEqual(len(voice_kokoro.trim_lead(np.zeros(100, np.float32))), 100)
        self.assertEqual(len(voice_kokoro.trim_lead(np.zeros(0, np.float32))), 0)

    async def test_a_made_sentence_starts_without_the_model_and_sounds_the_same(self):
        voice, calls, vk = self.make_voice()
        vk._MADE.clear()
        made = [f async for f in voice.run_tts("Let me check.", "c1") if f.__class__.__name__ == "TTSAudioRawFrame"]
        self.assertEqual(calls, ["Let me check."])
        voice._make_ready()
        before = len(calls)
        self.assertGreater(before, 20)
        again = [f async for f in voice.run_tts("Let me check.", "c2") if f.__class__.__name__ == "TTSAudioRawFrame"]
        self.assertEqual(len(calls), before)       # nothing was made on the spot
        self.assertEqual([f.audio for f in again], [f.audio for f in made])
        other = [f async for f in voice.run_tts("The report is ready.", "c4") if f.__class__.__name__ == "TTSAudioRawFrame"]
        self.assertEqual(len(calls), before + 1)   # anything else is still made when asked
        self.assertTrue(other)
        vk._MADE.clear()

    async def test_a_sentence_the_app_says_begins_with_its_ready_made_head_and_the_rest_is_made_while_it_plays(self):
        voice, calls, vk = self.make_voice()
        vk._MADE.clear()
        voice._make_ready()                                    # "Right," and the other ready-made heads
        before = len(calls)
        frames = [f async for f in voice.run_tts("Right, I'll change the G plus 22 building.", "c9") if f.__class__.__name__ == "TTSAudioRawFrame"]
        self.assertEqual(calls[before:], ["I'll change the G plus 22 building."])          # only the rest was made on the spot
        self.assertEqual(len(frames), 2)                       # the head first, then the rest
        vk._MADE.clear()

    def test_where_the_head_is_cut_and_where_it_is_not(self):
        import say_words
        for text, head in (("Right, I'll change the G plus 22 building.", "Right,"), ("Got it, I'll start on the feasibility report now.", "Got it,"),
                           ("Okay, I'll stop the packing list now please.", "Okay,"), ("Sure, make the building taller than the first one.", "Sure,")):
            self.assertEqual(say_words.pieces(say_words.spoken(text), True)[0][0], head, text)
        for text in ("Yes, it is done.", "Got it, the building.", "Right now the roof is green and wide enough today"):
            self.assertNotEqual(say_words.pieces(say_words.spoken(text), True)[0][0], text.split(",")[0] + ",", text)
        self.assertEqual(say_words.pieces("Yes, it is done.", True)[0][0], "Yes, it is done.")             # short sentences are not cut


if __name__ == "__main__":
    unittest.main()
