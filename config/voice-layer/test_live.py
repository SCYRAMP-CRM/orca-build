"""live.py against a small stand-in for the connector's /v1/live/* (the order of messages, the interrupt line, one reopen and not two,
nothing written to disk). Needs the voice environment's Python (aiohttp)."""

import asyncio
import json
import os
import tempfile
import unittest

from aiohttp import web

import live


class Connector:
    """Records what it is sent; answers like the real connector: SSE words for a turn, 409 not_open when the conversation is gone."""

    def __init__(self):
        self.calls: list[tuple[str, dict]] = []
        self.words = ["Hello ", "there."]
        self.gap = 0.0
        self.is_open = False
        self.lose_next_turn = False
        self.refuse = None
        self.hang = False
        self.cancelled = 0
        self.cancel_done = 0
        self.slow_cancel = 0.0
        self.runner = None
        self.url = ""
        self.release = asyncio.Event()
        self.head_delay = 0.0       # the response head comes only with the first word, this long after the question
        self.stale_until = 0.0      # a question that comes before the cut of the old one has finished is "dropped": 200, no words
        self.dropped = 0

    async def handle(self, request: web.Request):
        action = request.match_info["action"]
        body = await request.json()
        self.calls.append((action, body))
        if request.headers.get("Authorization") != "Bearer secret":
            return web.json_response({"error": {"message": "forbidden"}}, status=403)
        if action == "open":
            self.is_open = True
            return web.json_response({"ok": True})
        if action in ("note", "interrupt", "close"):
            if action == "interrupt":
                self.cancelled += 1
                if self.slow_cancel:
                    await asyncio.sleep(self.slow_cancel)
                self.cancel_done += 1
                self.stale_until = 0.0          # the old answer has completely ended, its cancel included
            if action == "note" and not self.is_open:
                return web.json_response({"error": {"message": "not open", "code": "not_open"}}, status=409)
            if action == "close":
                self.is_open = False
            return web.json_response({"ok": True})
        if action == "turn":
            if self.refuse:
                return web.json_response({"error": {"message": self.refuse}}, status=409)
            if self.lose_next_turn or not self.is_open:
                self.lose_next_turn = False
                self.is_open = False
                return web.json_response({"error": {"message": "The conversation is not open.", "code": "not_open"}}, status=409)
            loop = asyncio.get_running_loop()
            if self.stale_until > loop.time():
                self.dropped += 1                      # the old reply is still being cancelled: this question comes back empty
                response = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
                await response.prepare(request)
                await response.write(b"data: [DONE]\n\n")
                return response
            response = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
            if self.head_delay:
                try:
                    await asyncio.sleep(self.head_delay)
                except asyncio.CancelledError:
                    self.stale_until = loop.time() + 1.5      # the connector learns of the cut only from the closed socket
                    raise
            await response.prepare(request)
            for piece in self.words:
                chunk = {"choices": [{"delta": {"content": piece}}]}
                await response.write(f"data: {json.dumps(chunk)}\n\n".encode())
                await asyncio.sleep(self.gap)
            try:
                if self.hang:
                    await asyncio.wait_for(self.release.wait(), 30)
                await response.write(b"data: [DONE]\n\n")
            except (ConnectionError, asyncio.TimeoutError):
                pass
            return response
        return web.json_response({}, status=404)

    async def start(self):
        app = web.Application()
        app.router.add_post("/v1/live/{action}", self.handle)
        self.runner = web.AppRunner(app)
        await self.runner.setup()
        site = web.TCPSite(self.runner, "127.0.0.1", 0)
        await site.start()
        port = site._server.sockets[0].getsockname()[1]
        self.url = f"http://127.0.0.1:{port}/v1"

    async def stop(self):
        self.release.set()
        await self.runner.cleanup()

    def actions(self):
        return [name for name, _ in self.calls]

    def texts(self):
        return [body.get("text") for name, body in self.calls if name == "turn"]


def run(test):
    async def inner(self):
        connector = Connector()
        await connector.start()
        session = live.Live(connector.url, "secret")
        try:
            await test(self, connector, session)
        finally:
            await session.close()
            await connector.stop()

    def wrapper(self):
        asyncio.run(inner(self))

    return wrapper


async def said(session, message):
    return "".join([piece async for piece in session.turn(message)])


class CutBeforeTheHead(unittest.TestCase):
    """The connector sends its response head only with the first word. A question cut before that must still be told to the connector, and the next
    question must wait for its word: it may not come back empty (the lost job of r10c)."""

    @run
    async def test_the_next_question_always_gets_words_whenever_the_old_one_was_cut(self, c, s):
        c.head_delay, c.slow_cancel = 1.0, 0.1
        await s.open("s", "f")
        for cut_after in (0.0, 0.05, 0.2, 0.7):
            c.dropped = 0
            old = asyncio.ensure_future(said(s, f"one at {cut_after}"))
            await asyncio.sleep(cut_after)
            old.cancel()                                          # the owner went on: the reply to the first words is cancelled
            with self.assertRaises(asyncio.CancelledError):
                await old
            c.head_delay = 0.0                                    # the new question gets its words at once
            text = await said(s, f"two after {cut_after}")
            c.head_delay = 1.0
            self.assertEqual(text, "Hello there.", cut_after)
            self.assertEqual(c.dropped, 0, cut_after)
            self.assertTrue(c.actions()[-3:] == ["turn", "interrupt", "turn"], (cut_after, c.actions()[-4:]))

    @run
    async def test_a_cut_at_once_is_told_too(self, c, s):
        c.head_delay = 1.0
        await s.open("s", "f")
        first = s.turn("one")
        waiting = asyncio.ensure_future(first.__anext__())
        await asyncio.sleep(0)
        await s.interrupt("")
        with self.assertRaises((live.Interrupted, StopAsyncIteration, asyncio.CancelledError)):
            await waiting
        self.assertGreaterEqual(c.cancelled, 1)


class LiveConversation(unittest.TestCase):
    @run
    async def test_the_order_of_messages_is_open_turn_note_turn_close(self, c, s):
        await s.open("be brief", "the chat so far")
        self.assertEqual(await said(s, "one"), "Hello there.")
        await s.event("a job finished")
        self.assertEqual(await said(s, "two"), "Hello there.")
        await s.close()
        self.assertEqual(c.actions(), ["open", "turn", "note", "turn", "close"])
        self.assertEqual(c.calls[0][1], {"system": "be brief", "first": "the chat so far"})
        self.assertEqual(c.texts(), ["one", "two"])
        self.assertEqual(c.calls[2][1], {"text": "a job finished"})

    @run
    async def test_the_words_of_heard_things_are_one_line_before_the_next_message(self, c, s):
        await s.open("s", "f")
        await said(s, "one")
        await s.interrupt("Hello th")
        await said(s, "two")
        await s.interrupt("")
        await said(s, "three")
        await said(s, "four")
        self.assertEqual(c.texts()[1], '(They heard only this of your last answer: "Hello th")\ntwo')
        self.assertEqual(
            c.texts()[2],
            "(They heard nothing of your last answer; forget that answer. What they said before still stands.)\nthree")
        self.assertEqual(c.texts()[3], "four")  # the line comes once

    @run
    async def test_a_new_turn_stops_the_one_before_and_the_connector_is_told_first(self, c, s):
        c.hang, c.slow_cancel = True, 0.15
        await s.open("s", "f")
        first = s.turn("one")
        got = [await first.__anext__()]
        c.hang = False
        # The next question comes while the first answer is still being written.
        second = "".join([piece async for piece in s.turn("two")])
        self.assertEqual(got, ["Hello "])
        self.assertEqual(second, "Hello there.")
        self.assertEqual(c.actions()[-3:], ["turn", "interrupt", "turn"])
        self.assertEqual(c.cancel_done, 1)  # the second question was sent only after the connector had stopped the first answer
        self.assertTrue(c.texts()[1].endswith("two"))
        await first.aclose()

    @run
    async def test_an_interrupted_answer_ends_with_interrupted_and_the_connector_is_told_before_the_next_message(self, c, s):
        c.hang, c.slow_cancel = True, 0.1
        await s.open("s", "f")
        seen = []

        async def read():
            async for piece in s.turn("one"):
                seen.append(piece)

        task = asyncio.ensure_future(read())
        await asyncio.sleep(0.15)
        await s.interrupt("Hello")
        with self.assertRaises(live.Interrupted):
            await task
        self.assertEqual(c.cancel_done, 1)
        c.hang = False
        self.assertEqual(await said(s, "two"), "Hello there.")
        self.assertEqual(c.texts()[1], '(They heard only this of your last answer: "Hello")\ntwo')

    @run
    async def test_heard_only_does_not_stop_the_answer_but_the_conversation_keeps_the_heard_words(self, c, s):
        c.gap = 0.05
        await s.open("s", "f")
        got = []

        async def read():
            async for piece in s.turn("one"):
                got.append(piece)

        task = asyncio.ensure_future(read())
        await asyncio.sleep(0.02)
        s.heard_only("Hel")   # the voice was cut; the answer still comes to its end
        await task
        self.assertEqual("".join(got), "Hello there.")
        c.lose_next_turn = True
        await said(s, "two")
        opened = [body for name, body in c.calls if name == "open"][1]
        self.assertIn("You: Hel\n", opened["first"] + "\n")
        self.assertNotIn("You: Hello there.", opened["first"])

    @run
    async def test_restart_opens_it_again_without_the_question_that_got_no_answer(self, c, s):
        await s.open("the system", "the chat")
        await said(s, "one")
        stream = s.turn("two")
        c.hang = True
        c.words = []
        waiting = asyncio.ensure_future(stream.__anext__())
        await asyncio.sleep(0.1)
        waiting.cancel()   # no word came in time: the caller drops it
        with self.assertRaises(asyncio.CancelledError):
            await waiting
        c.hang = False
        c.words = ["Hello ", "there."]
        await s.restart()
        again = [body for name, body in c.calls if name == "open"][1]
        self.assertIn("Owner: one", again["first"])
        self.assertNotIn("Owner: two", again["first"])
        self.assertEqual(await said(s, "two"), "Hello there.")
        self.assertEqual(c.texts()[-1], "two")  # no "cut" line in a fresh conversation

    @run
    async def test_a_lost_conversation_is_opened_again_once_and_the_question_asked_again(self, c, s):
        chat = {"n": 0}

        def first():
            chat["n"] += 1
            return f"chat as it is now ({chat['n']})"

        await s.open("the system", first)
        await said(s, "one")
        c.lose_next_turn = True
        self.assertEqual(await said(s, "two"), "Hello there.")
        self.assertEqual(c.actions().count("open"), 2)
        again = c.calls[[i for i, (n, _) in enumerate(c.calls) if n == "open"][1]][1]
        self.assertEqual(again["system"], "the system")
        self.assertIn("chat as it is now (2)", again["first"])
        self.assertIn("Owner: one", again["first"])
        self.assertIn("You: Hello there.", again["first"])
        self.assertNotIn("two", again["first"])  # the question being asked is not in the history it is asked after
        self.assertEqual(c.texts(), ["one", "two", "two"])

    @run
    async def test_two_callers_that_find_it_lost_open_it_once(self, c, s):
        await s.open("s", "f")
        c.is_open = False
        await asyncio.gather(s.event("a"), s.event("b"))
        self.assertEqual(c.actions().count("open"), 2)  # the call's own open, and one more

    @run
    async def test_it_does_not_ask_again_when_words_of_the_answer_have_come(self, c, s):
        await s.open("s", "f")
        c.hang = True
        stream = s.turn("one")
        await stream.__anext__()
        c.is_open = False
        # Words came: nothing is opened or asked again behind the owner's back.
        await stream.aclose()
        self.assertEqual(c.actions().count("open"), 1)

    @run
    async def test_a_refusal_is_raised_with_its_words(self, c, s):
        await s.open("s", "f")
        c.refuse = "No subscription is free right now."
        with self.assertRaises(live.ReplyRefused) as caught:
            await said(s, "one")
        self.assertIn("No subscription is free", str(caught.exception))
        self.assertEqual(c.actions().count("open"), 1)

    @run
    async def test_an_old_connector_is_not_available_so_the_old_way_is_used(self, c, s):
        s2 = live.Live(c.url.replace("/v1", "/v0"), "secret")
        with self.assertRaises(live.LiveUnavailable):
            await s2.open("s", "f")
        await s2.close()

    @run
    async def test_the_last_forty_turns_are_kept_and_the_stats_hold_numbers_only(self, c, s):
        await s.open("s", "f")
        for n in range(45):
            await said(s, f"q{n}")
        c.lose_next_turn = True
        await said(s, "last")
        opened = [body for name, body in c.calls if name == "open"][1]
        self.assertNotIn("Owner: q0\n", opened["first"])
        self.assertEqual(opened["first"].count("Owner: "), 20)  # 40 entries: 20 questions and their 20 answers
        rows = s.stats()
        self.assertEqual(len(rows), 46)
        for row in rows:
            self.assertEqual(set(row), {"asked", "first", "last", "error"})
            self.assertTrue(all(row[k] is None or isinstance(row[k], (int, float)) for k in ("asked", "first", "last")))
            self.assertIsNone(row["error"])

    @run
    async def test_nothing_is_written_to_disk(self, c, s):
        with tempfile.TemporaryDirectory() as folder:
            os.chdir(folder)
            await s.open("s", "secret chat words")
            await said(s, "one")
            await s.interrupt("Hel")
            await s.event("note")
            await s.close()
            self.assertEqual(os.listdir(folder), [])
            os.chdir(os.path.dirname(os.path.abspath(__file__)))


if __name__ == "__main__":
    unittest.main()
