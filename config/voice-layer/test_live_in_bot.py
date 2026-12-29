"""The voice layer on top of live.py (item 357): the conversation opens with the call, each turn sends only what is new, an answer that
is thrown away never acts, a report is a turn of the same conversation, and a server without it falls back to the old way.
python -B -m unittest test_live_in_bot   (needs the voice environment's Python; no sound, no network)"""

import asyncio
import os
import tempfile
import unittest

import bot
import live
import services

bot.ARGS.data = tempfile.mkdtemp(prefix="voice-live-test-")
os.environ["ADAPTER_URL"], os.environ["ADAPTER_TOKEN"] = "http://127.0.0.1:1/v1", "x"


class FakeLive:
    """Stands where live.Live stands: records what it is given and answers with the words in `script`."""

    made: list = []
    script = ["Sure."]
    fail_open = None
    fail_turn = None
    scripts: list = []
    refuse_model = False
    delays: list = []   # seconds to wait before the first word of each turn

    def __init__(self):
        self.opened = None
        self.turns = []
        self.events = []
        self.heard = []
        self.is_open = False
        self.closed = False
        self.restarts = 0
        FakeLive.made.append(self)

    async def open(self, system, first, model=None):
        self.model = model
        if FakeLive.fail_open:
            raise FakeLive.fail_open
        self.opened = (system, first() if callable(first) else first)
        self.is_open = True

    async def turn(self, message):
        self.turns.append(message)
        if FakeLive.fail_turn:
            raise FakeLive.fail_turn
        script = FakeLive.scripts.pop(0) if FakeLive.scripts else FakeLive.script
        if FakeLive.delays:
            await asyncio.sleep(FakeLive.delays.pop(0))
        for piece in script:
            if piece is live.Interrupted:
                raise live.Interrupted()
            if isinstance(piece, (int, float)):
                await asyncio.sleep(piece)       # the answer stays open for this long
                continue
            if callable(piece):
                piece()                          # a probe: the test looks at what has been said so far
                continue
            await asyncio.sleep(0)
            yield piece

    async def set_model(self, model):
        if FakeLive.refuse_model:
            return {"model": self.model, "changed": False}
        self.model = model
        return {"model": model, "changed": True}

    async def restart(self):
        self.restarts += 1

    def mark_lost(self):
        self.is_open = False

    async def reopen(self):
        if FakeLive.fail_open:
            raise FakeLive.fail_open
        self.is_open = True

    def heard_only(self, heard=""):
        self.heard.append(heard)

    async def close(self):
        self.closed, self.is_open = True, False

    async def let_go(self):
        self.is_open = False


def layer():
    flags = services.Flags(services.choose({}))
    services.strategies(services.choose({}), flags)
    made = bot.VoiceLayer("t", flags=flags)
    out = {"said": [], "ran": [], "frames": []}

    async def message(data):
        out["said"].append(data)

    async def say(text, force=False):
        out["said"].append(("say", text))

    async def run(outputs):
        out["ran"].extend(outputs)

    async def push_frame(frame, direction=None):
        out["frames"].append(type(frame).__name__ + (":" + frame.text if hasattr(frame, "text") else ""))

    made.message, made.say, made.run, made.push_frame = message, say, run, push_frame
    made.brain.snapshot = {"title": "Plans", "recent": []}
    return made, out


def go(coroutine):
    return asyncio.run(coroutine)


class Reset(unittest.TestCase):
    def setUp(self):
        FakeLive.made, FakeLive.script, FakeLive.fail_open, FakeLive.fail_turn, FakeLive.scripts, FakeLive.delays = [], ["Sure."], None, None, [], []
        self.keep = bot.live.Live
        bot.live.Live = FakeLive

    def tearDown(self):
        bot.live.Live = self.keep


class Opening(Reset):
    def test_the_call_opens_once_with_the_fixed_instructions_and_the_chat_and_each_turn_adds_only_what_is_new(self):
        made, out = layer()

        async def scenario():
            await made.reply("hello there", made.generation, made.brain)
            made.brain.snapshot = {"title": "Plans", "recent": [{"role": "assistant", "text": "I wrote the plan"}]}
            await made.reply("what did you write", made.generation, made.brain)
            await made.reply("thanks", made.generation, made.brain)

        go(scenario())
        self.assertEqual(len(FakeLive.made), 1)
        conversation = FakeLive.made[0]
        system, first = conversation.opened
        self.assertIn("You are Claude", system)
        self.assertNotIn("<chat-data-", system)          # no chat text in the system part: it stays the same for the whole call
        self.assertIn("Plans", first)
        self.assertEqual(conversation.turns[0], "hello there")             # nothing changed since it was opened
        self.assertIn("I wrote the plan", conversation.turns[1])          # the change, then the owner's words
        self.assertTrue(conversation.turns[1].endswith("what did you write"))
        self.assertEqual(conversation.turns[2], "thanks")                  # nothing new: only the words
        self.assertIn("LLMTextFrame:Sure.", out["frames"])

    def test_nothing_is_prepared_while_the_conversation_is_open(self):
        made, out = layer()
        prepared = []

        async def prepare(messages):
            prepared.append(messages)

        keep, bot.haiku.prepare = bot.haiku.prepare, prepare
        try:
            async def scenario():
                await made.reply("hello", made.generation, made.brain)
                await made.prewarm()
            go(scenario())
        finally:
            bot.haiku.prepare = keep
        self.assertEqual(prepared, [])

    def test_a_server_without_it_goes_on_the_old_way_for_the_rest_of_the_call(self):
        made, out = layer()
        FakeLive.fail_open = live.LiveUnavailable("404")
        old = []

        async def stream(messages, kind="turn", model="haiku"):
            old.append(messages)
            yield "Old way."

        keep, bot.haiku.stream = bot.haiku.stream, stream
        try:
            go(made.reply("hello", made.generation, made.brain))
        finally:
            bot.haiku.stream = keep
        self.assertTrue(made.live_off)
        self.assertEqual(len(old), 1)
        self.assertIn("LLMTextFrame:Old way.", out["frames"])


class Dropped(Reset):
    def marker_line(self, made):
        return f'{made.marker} {{"name":"start_work","input":{{"text":"make a G plus 22 building","delivery":"queue"}}}}'

    def test_an_answer_that_is_thrown_away_with_a_start_work_line_sends_nothing_to_the_chat(self):
        made, out = layer()
        FakeLive.script = ["", "\n" + self.marker_line(made) + "\n", live.Interrupted]
        go(made.reply("make a G plus 22 building", made.generation, made.brain))
        self.assertEqual([o for o in out["ran"] if o[0] == "command"], [])
        self.assertEqual(made.brain.tasks, [])
        self.assertEqual(made.brain.held, None)

    def test_an_answer_that_comes_to_its_end_does_start_the_work(self):
        made, out = layer()
        FakeLive.script = ["\n" + self.marker_line(made) + "\n"]
        go(made.reply("make a G plus 22 building", made.generation, made.brain))
        self.assertTrue(made.brain.tasks or made.brain.held)


class LookBack(Reset):
    def test_an_answer_that_was_looked_up_starts_no_job_of_its_own(self):
        import sys
        import types
        made, out = layer()

        async def recall(bridge, brain, words):
            return "Nothing is waiting."

        sys.modules["chat_memory"] = types.SimpleNamespace(full=lambda brain: "the chat", changes=lambda brain: "", recall=recall)
        try:
            FakeLive.scripts = [[f'Let me check.\n{made.marker} {{"name":"look_back","input":{{"words":"x"}}}}\n'], ["The price list is running."]]
            go(made.reply("what did I ask you earlier", made.generation, made.brain))
        finally:
            sys.modules.pop("chat_memory", None)
        self.assertIsNone(made.brain.held)
        self.assertEqual(made.brain.tasks, [])

    def test_a_look_back_that_finds_no_answer_to_a_question_starts_finding_it_out(self):
        import sys
        import types

        async def recall(bridge, brain, words):
            return "Nothing matches."

        for asked, jobs in (("When was the water pump last serviced?", ["When was the water pump last serviced?"]),
                            ("Did I ever mention parking?", [])):
            made, out = layer()
            sys.modules["chat_memory"] = types.SimpleNamespace(full=lambda brain: "the chat", changes=lambda brain: "", recall=recall)
            try:
                FakeLive.scripts = [[f'Let me check.\n{made.marker} {{"name":"look_back","input":{{"words":"x"}}}}\n'],
                                    ["I couldn't find anything about that in this chat."]]
                go(made.reply(asked, made.generation, made.brain))
            finally:
                sys.modules.pop("chat_memory", None)
            held = made.brain.held
            self.assertEqual([held["utterance"]] if held else [t["text"] for t in made.brain.tasks], jobs, asked)
            self.assertEqual(any("I'll find out" in f for f in out["frames"]), bool(jobs), asked)

    def test_a_look_back_line_is_looked_up_once_and_the_second_answer_is_spoken_with_both_told_to_the_brain(self):
        import sys
        import types
        made, out = layer()
        found = []

        async def recall(bridge, brain, words):
            found.append(words)
            return "You said fifteen turns ago: the plot is one acre."

        sys.modules["chat_memory"] = types.SimpleNamespace(full=lambda brain: "the chat", changes=lambda brain: "", recall=recall)
        given = []
        keep, made.brain.on_reply = made.brain.on_reply, lambda spoken, actions, utterance: given.append((spoken, actions)) or []
        try:
            FakeLive.scripts = [[f'\n{made.marker} {{"name":"look_back","input":{{"words":"the plot size"}}}}\n'], ["It was one acre."]]
            go(made.reply("how big was the plot", made.generation, made.brain))
        finally:
            sys.modules.pop("chat_memory", None)
        self.assertEqual(found, ["the plot size"])
        self.assertIn("LLMTextFrame:Let me check.", out["frames"])
        self.assertIn("LLMTextFrame:It was one acre.", out["frames"])
        self.assertEqual(len(given), 1)
        self.assertEqual(given[0][0], "Let me check. It was one acre.")

    def test_let_me_check_is_said_once_even_when_the_second_answer_says_it_again(self):
        import sys
        import types
        made, out = layer()

        async def recall(bridge, brain, words):
            return "found"

        sys.modules["chat_memory"] = types.SimpleNamespace(full=lambda brain: "the chat", changes=lambda brain: "", recall=recall)
        try:
            FakeLive.scripts = [[f'Let me check.\n{made.marker} {{"name":"look_back","input":{{"words":"x"}}}}\n'],
                                ["Let me check. Nothing matches that."]]
            go(made.reply("what was the engineer", made.generation, made.brain))
        finally:
            sys.modules.pop("chat_memory", None)
        spoken = " ".join(f[len("LLMTextFrame:"):] for f in out["frames"] if f.startswith("LLMTextFrame:"))
        self.assertEqual(spoken.lower().count("let me check"), 1)
        self.assertIn("Nothing matches that.", spoken)


class SlowStart(Reset):
    def setUp(self):
        super().setUp()
        self.keep_secs = (bot.SLOW_MOMENT_SECS, bot.SLOW_FIRST_WORD_SECS)
        bot.SLOW_MOMENT_SECS, bot.SLOW_FIRST_WORD_SECS = 0.05, 0.3

    def tearDown(self):
        bot.SLOW_MOMENT_SECS, bot.SLOW_FIRST_WORD_SECS = self.keep_secs
        super().tearDown()

    def test_one_moment_is_said_once_when_no_word_has_come_in_time_and_then_the_answer(self):
        made, out = layer()
        FakeLive.delays = [0.15]
        go(made.reply("hello", made.generation, made.brain))
        spoken = [f for f in out["frames"] if f.startswith("LLMTextFrame:")]
        self.assertEqual(spoken, ["LLMTextFrame:One moment.", "LLMTextFrame:Sure."])

    def test_a_slow_answer_to_a_question_is_covered_by_let_me_think_said_once(self):
        made, out = layer()
        FakeLive.delays = [0.15]
        FakeLive.scripts = [["Let me think. The kitchen comes first."]]
        go(made.reply("which should come first and why?", made.generation, made.brain))
        spoken = [f for f in out["frames"] if f.startswith("LLMTextFrame:")]
        self.assertEqual(spoken, ["LLMTextFrame:Let me think.", "LLMTextFrame:The kitchen comes first."])

    def test_a_quick_answer_gets_no_filler(self):
        made, out = layer()
        go(made.reply("hello", made.generation, made.brain))
        self.assertEqual([f for f in out["frames"] if f.startswith("LLMTextFrame:")], ["LLMTextFrame:Sure."])

    def test_no_word_in_twelve_seconds_opens_the_conversation_again_and_asks_once_more_with_nothing_started_twice(self):
        made, out = layer()
        FakeLive.delays = [5.0]   # the first try never begins
        FakeLive.scripts = [["ignored"], [f'\n{made.marker} {{"name":"start_work","input":{{"text":"make a G plus 22 building","delivery":"queue"}}}}\n']]
        go(made.reply("make a G plus 22 building", made.generation, made.brain))
        conversation = FakeLive.made[0]
        self.assertEqual(conversation.restarts, 1)
        self.assertEqual(len(conversation.turns), 2)
        self.assertEqual(conversation.turns[0], conversation.turns[1])
        self.assertEqual(len(made.brain.tasks) + (1 if made.brain.held else 0), 1)   # the job exists once

    def test_when_it_fails_twice_the_owner_is_told_and_nothing_is_started(self):
        made, out = layer()
        FakeLive.delays = [5.0, 5.0]
        go(made.reply("make a G plus 22 building", made.generation, made.brain))
        self.assertIn("LLMTextFrame:" + bot.LOST_CONNECTION, out["frames"])
        self.assertEqual([o for o in out["ran"] if o[0] == "command"], [])
        self.assertEqual(made.brain.tasks, [])

    def test_two_sentences_before_a_word_of_the_answer_go_in_as_separate_lines_with_a_mark(self):
        made, out = layer()
        go(made.reply("Make a G plus 22 building. Also a feasibility report.", made.generation, made.brain,
                      parts=["Make a G plus 22 building.", "Also a feasibility report."]))
        message = FakeLive.made[0].turns[0]
        self.assertIn(bot.TWO_THINGS, message)
        self.assertIn("- Make a G plus 22 building.\n- Also a feasibility report.", message)
        self.assertNotIn("building. Also a feasibility", message)
        # One sentence, or no parts: the plain words.
        go(made.reply("hello there", made.generation, made.brain, parts=["hello there"]))
        self.assertTrue(FakeLive.made[0].turns[1].endswith("hello there"))     # before it: nothing left for the order above
        self.assertNotIn(bot.TWO_THINGS, FakeLive.made[0].turns[1])


class VoiceModel(Reset):
    def models(self, out):
        return [m for m in out["said"] if isinstance(m, dict) and m.get("type") == "voice_model"]

    def test_the_page_is_told_the_model_at_the_start_and_a_choice_applies_from_the_next_reply_in_the_same_conversation(self):
        made, out = layer()

        async def scenario():
            await made.client("page", {})
            await made.reply("hello", made.generation, made.brain)
            await made.client("voice_model", {"model": "sonnet"})
            await made.reply("again", made.generation, made.brain)

        go(scenario())
        told = self.models(out)
        self.assertEqual([(m["model"], m["applies"], m["way"]) for m in told],
                         [("haiku", "next reply", "subscription"), ("sonnet", "next reply", "subscription")])
        self.assertEqual(len(FakeLive.made), 1)                     # the conversation was kept
        self.assertEqual(FakeLive.made[0].model, "claude-sonnet-5-6")
        self.assertEqual(len(FakeLive.made[0].turns), 2)

    def test_a_switch_that_fails_keeps_the_old_model_and_tells_the_old_name(self):
        made, out = layer()

        async def scenario():
            await made.reply("hello", made.generation, made.brain)
            FakeLive.refuse_model = True
            try:
                await made.client("voice_model", {"model": "opus"})
            finally:
                FakeLive.refuse_model = False

        go(scenario())
        self.assertEqual(self.models(out)[-1]["model"], "haiku")

    def test_only_the_offered_families_are_taken_and_never_fable(self):
        made, out = layer()
        go(made.client("voice_model", {"model": "fable"}))
        go(made.client("voice_model", {"model": "claude-fable-5-2"}))
        self.assertEqual({m["model"] for m in self.models(out)}, {"haiku"})

    def test_a_choice_before_the_conversation_is_open_is_what_it_opens_with(self):
        made, out = layer()
        go(made.client("voice_model", {"model": "sonnet"}))
        go(made.reply("hello", made.generation, made.brain))
        self.assertEqual(FakeLive.made[0].model, "claude-sonnet-5-6")


class Reports(Reset):
    def test_a_finished_job_is_told_as_a_turn_of_the_same_conversation(self):
        made, out = layer()
        item = {"kind": "result", "title": "the report", "result": "Done: 12 pages.", "id": 1, "tasks": [], "tries": 0}
        made.brain.queue.append(item)
        FakeLive.script = ["I've finished the report. "]

        async def scenario():
            await made.reply("hello", made.generation, made.brain)
            await made.summarize(item)

        go(scenario())
        self.assertEqual(len(FakeLive.made), 1)
        self.assertIn("Done: 12 pages.", FakeLive.made[0].turns[-1])
        self.assertEqual(item["text"], "I've finished the report.")

    def test_a_report_the_owner_cut_short_stays_and_is_told_again_after_their_turn(self):
        made, out = layer()
        item = {"kind": "result", "title": "the report", "result": "Done.", "id": 1, "tasks": [], "tries": 0}
        made.brain.queue.append(item)

        async def scenario():
            await made.ensure_live()
            FakeLive.script = [live.Interrupted]
            await made.summarize(item)
            self.assertNotIn("text", item)
            self.assertEqual(made.live_retry, [item])
            FakeLive.script = ["All done. "]
            made.retell()
            await asyncio.sleep(0.05)

        go(scenario())
        self.assertEqual(item["text"], "All done.")


class Heard(Reset):
    def test_a_cut_voice_tells_the_conversation_what_was_heard(self):
        made, out = layer()

        async def scenario():
            await made.reply("hello", made.generation, made.brain)
            made.brain.heard = "Sure th"
            await made.process_frame(bot.InterruptionFrame(), bot.FrameDirection.DOWNSTREAM)

        go(scenario())
        self.assertEqual(FakeLive.made[0].heard, ["Sure th"])


class TheWayIsLogged(Reset):
    """Every `reply` event in the numbers-only log says which way answered: kept=1 the open conversation, kept=0 a new program."""

    def events(self):
        import glob, json
        rows = []
        for path in glob.glob(os.path.join(bot.ARGS.data, "logs", "voice-times-*.jsonl")):
            rows += [json.loads(line) for line in open(path, encoding="utf-8")]
        return [r for r in rows if r.get("event") == "reply"]

    def test_the_open_conversation_is_logged_as_kept_1_and_the_old_way_as_kept_0(self):
        made, out = layer()
        before = len(self.events())
        go(made.reply("hello", made.generation, made.brain))
        os.environ["VOICE_LIVE"] = "0"          # keptOpen false in voice.json: the runner sets this when the service starts
        try:
            made2, out2 = layer()
            old = []

            async def stream(msgs, kind="turn", model="haiku"):
                old.append(msgs)
                yield "Old way."

            keep, bot.haiku.stream = bot.haiku.stream, stream
            try:
                go(made2.reply("hello again", made2.generation, made2.brain))
            finally:
                bot.haiku.stream = keep
        finally:
            os.environ.pop("VOICE_LIVE", None)
        rows = self.events()[before:]
        self.assertEqual([r["kept"] for r in rows], [1, 0])
        self.assertEqual(len(FakeLive.made), 1)                 # the second call never opened a conversation
        self.assertEqual(len(old), 1)                           # it used a new program: haiku.stream
        self.assertIn("LLMTextFrame:Old way.", out2["frames"])


if __name__ == "__main__":
    unittest.main()
