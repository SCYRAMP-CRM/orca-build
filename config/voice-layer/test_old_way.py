"""The old way (keptOpen false: a new Claude program for every reply) knows the chat too (item 357, part 1).
python -B -m unittest test_old_way   (needs the voice environment's Python; no sound, no network)"""

import asyncio
import os
import sys
import tempfile
import types
import unittest

import bot
import chat_memory
import prompts
import services

bot.ARGS.data = tempfile.mkdtemp(prefix="voice-oldway-test-")
os.environ["ADAPTER_URL"], os.environ["ADAPTER_TOKEN"] = "http://127.0.0.1:1/v1", "x"


def record(messages, older=0):
    """A chat of owner and assistant messages, oldest first."""
    entries = [{"id": f"m{i}", "rev": f"r{i}", "who": "owner" if i % 2 == 0 else "you", "text": text, "at": 1_700_000_000_000 + i * 60_000}
               for i, text in enumerate(messages)]
    return {"entries": entries, "older": older}


def brain_with(messages, older=0):
    return types.SimpleNamespace(snapshot={"title": "Towers", "record": record(messages, older)}, tasks=[], key="chat-1")


def filler(n, width=300):
    return [("Message %d: " % i) + "word " * (width // 5) for i in range(n)]


class TheText(unittest.TestCase):
    def test_a_fact_8_and_25_messages_back_is_in_the_text_whole(self):
        for back in (8, 25):
            messages = filler(60)
            messages[len(messages) - back] = "The plot is exactly 4,356 square metres. " + "filler " * 40
            text = chat_memory.chat_so_far(brain_with(messages))
            self.assertIn("4,356 square metres", text, back)
            self.assertNotIn("(shortened): The plot", text)   # whole, not the beginning only

    def test_a_fact_38_messages_back_is_in_its_short_line_and_one_200_back_is_found_by_the_look_up(self):
        messages = filler(400)
        messages[362] = "The architect is Meena Rao. " + "filler " * 40       # 38 back
        messages[200] = "The client's budget is 7.5 crore. " + "filler " * 40   # 200 back
        brain = brain_with(messages)
        text = chat_memory.chat_so_far(brain)
        self.assertLessEqual(len(text), chat_memory.OLD_WAY_CHARS)
        self.assertIn("Meena Rao", text)                 # at the start of an older message: its short line holds it
        self.assertNotIn("7.5 crore", text)              # far back: only the look-up has it
        self.assertIn("older entries are left out", text)
        self.assertIn("Let me check", text)              # and the text says how to get it

        class Bridge:
            async def recall(self, key, words):
                return [{"who": "owner", "text": messages[200], "at": 1}]

        found = asyncio.run(chat_memory.recall(Bridge(), brain, "client budget"))
        self.assertIn("7.5 crore", found)

    def test_a_chat_of_100000_tokens_stays_under_the_limits(self):
        messages = ["Entry %d. " % i + "lorem ipsum " * 90 for i in range(400)]   # about 100,000 tokens
        self.assertGreater(sum(map(len, messages)), 400_000)
        brain = brain_with(messages, older=3000)
        text = chat_memory.chat_so_far(brain)
        self.assertLessEqual(len(text), chat_memory.OLD_WAY_CHARS)
        self.assertIn("older entries are left out", text)
        self.assertIn("Entry 399.", text)                                         # the newest is whole
        marker = "@act-test"
        brain.state_text = lambda: "State of the chat. " * 40
        brain.lines = [{"who": "you" if i % 2 == 0 else "voice", "text": "x" * 1500} for i in range(30)]
        layer = bot.VoiceLayer.__new__(bot.VoiceLayer)
        layer.marker = marker
        state = bot.VoiceLayer.old_state(layer, brain)
        messages_out = prompts.turn_messages(marker, state, brain.lines)
        self.assertLessEqual(len(messages_out[0]["content"]), bot.SYSTEM_LIMIT)
        self.assertLessEqual(len("\n".join(m["content"] for m in messages_out[1:])) + 200, 20_000)

    def test_it_is_kept_until_the_chat_changes(self):
        brain = brain_with(filler(30))
        first = chat_memory.chat_so_far(brain)
        self.assertIs(chat_memory.chat_so_far(brain), first)          # the same record: the very same text, nothing made again
        brain.snapshot["record"] = record(filler(31))                  # the chat changed
        again = chat_memory.chat_so_far(brain)
        self.assertIsNot(again, first)
        self.assertIn("Message 30", again)

    def test_a_talk_without_a_record_still_gets_its_last_messages(self):
        brain = types.SimpleNamespace(snapshot={"title": "t", "recent": [{"role": "user", "text": "hello there"}, {"role": "assistant", "text": "hi"}]},
                                      tasks=[], key="c", active_run=lambda: None)
        text = chat_memory.chat_so_far(brain)
        self.assertIn("hello there", text)


def layer():
    flags = services.Flags(services.choose({}))
    services.strategies(services.choose({}), flags)
    made = bot.VoiceLayer("t", flags=flags)
    out = {"frames": [], "ran": []}

    async def message(data):
        pass

    async def say(text, force=False):
        pass

    async def run(outputs):
        out["ran"].extend(outputs)

    async def push_frame(frame, direction=None):
        out["frames"].append(type(frame).__name__ + (":" + frame.text if hasattr(frame, "text") else ""))

    made.message, made.say, made.run, made.push_frame = message, say, run, push_frame
    return made, out


class InTheCall(unittest.TestCase):
    def setUp(self):
        self.keep = bot.haiku.stream
        self.sent = []
        self.live_was = os.environ.get("VOICE_LIVE")
        os.environ["VOICE_LIVE"] = "0"  # keptOpen false: every reply takes the old way

    def tearDown(self):
        bot.haiku.stream = self.keep
        if self.live_was is None:
            os.environ.pop("VOICE_LIVE", None)
        else:
            os.environ["VOICE_LIVE"] = self.live_was
        sys.modules.pop("chat_memory_fake", None)

    def test_the_old_way_tells_the_chat_and_a_look_up_works_in_it(self):
        made, out = layer()
        messages = filler(120)
        messages[3] = "The plot is exactly 4,356 square metres. " + "filler " * 40
        made.brain.snapshot = {"title": "Towers", "recent": [], "record": record(messages)}
        marker = made.marker
        scripts = [[f'Let me check.\n{marker} {{"name":"look_back","input":{{"words":"plot size"}}}}\n'], ["It is 4,356 square metres."]]
        sent = self.sent

        async def stream(msgs, kind="turn", model="haiku"):
            sent.append(msgs)
            for piece in scripts.pop(0):
                yield piece

        bot.haiku.stream = stream
        import importlib
        cm = importlib.import_module("chat_memory")  # the one bot.py imports now (other tests replace it in sys.modules)
        keep = cm.recall
        looked = []

        async def recall(bridge, brain, words):
            looked.append(words)
            return "You found: the plot is 4,356 square metres."

        cm.recall = recall
        try:
            asyncio.run(made.reply("how big is the plot", made.generation, made.brain))
        finally:
            cm.recall = keep
        system = sent[0][0]["content"]
        self.assertIn("Message 119", system)                       # the newest messages, whole
        self.assertLessEqual(len(system), bot.SYSTEM_LIMIT)
        self.assertEqual(looked, ["plot size"])
        self.assertEqual(len(sent), 2)                             # the look-up gave a second answer in the old way too
        self.assertEqual(sent[1][-1]["role"], "user")
        self.assertIn("4,356", sent[1][-1]["content"])
        self.assertEqual(sent[1][-2], {"role": "assistant", "content": "Let me check."})
        self.assertIn("LLMTextFrame:It is 4,356 square metres.", out["frames"])

    def test_the_kept_open_way_is_unchanged_and_does_not_make_the_old_text(self):
        made, out = layer()
        made.old_state = lambda brain: (_ for _ in ()).throw(AssertionError("the old way's text was made for a kept-open reply"))
        # With nothing open it IS the old way; here we only check that a live conversation never asks for the old text.
        class Fake:
            is_open = True

            async def turn(self, message):
                yield "Sure."

        async def ensure():
            return Fake()

        made.ensure_live = ensure
        made.live_message = lambda brain, utterance, parts=None: utterance
        asyncio.run(made.reply("hello", made.generation, made.brain))
        self.assertIn("LLMTextFrame:Sure.", out["frames"])


if __name__ == "__main__":
    unittest.main()
