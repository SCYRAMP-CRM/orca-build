"""Moving the talk between chats: python -B -m unittest test_voice_move   (in this folder; no sound, no network)"""

import unittest

import chats
import rules
from brain import Brain
from talk import Talk

HOME1 = {"key": "h:1", "label": "Home 1 (Main)", "title": "Home 1", "kind": "home", "number": 1, "name": "Main",
         "main": True, "state": "idle"}
HOME2 = {"key": "h:2", "label": "Home 2 (Voice)", "title": "Home 2", "kind": "home", "number": 2, "name": "Voice",
         "state": "working"}
HOME3 = {"key": "h:3", "label": "Home 3 (Context Sharing)", "title": "Home 3", "kind": "home", "number": 3,
         "name": "Context Sharing", "state": "needs you"}
COMPANY = {"key": "f:1", "label": "Company", "title": "Company", "kind": "floor", "state": "idle"}
NOTES = {"key": "f:2", "label": "Company Notes", "title": "Company Notes", "kind": "floor", "state": "idle"}
BUILD = {"key": "f:3", "label": "Orca Build", "title": "Orca Build", "kind": "floor", "state": "idle"}
DEV = {"key": "f:4", "label": "Orca Dev", "title": "Orca Dev", "kind": "floor", "state": "idle"}
ASSISTANT = {"key": "a:1", "label": "Assistant", "title": "Assistant", "kind": "assistant", "state": "idle"}
ALL = [HOME1, HOME2, HOME3, COMPANY, NOTES, BUILD, DEV, ASSISTANT]


def which(said: str, chat_list=None):
    target = chats.move_target(said)
    if target is None:
        return None, []
    found, hits = chats.match(target, chat_list or ALL)
    return found, [c["label"] for c in hits]


class Names(unittest.TestCase):
    def one(self, said, label):
        self.assertEqual(which(said), (chats.ONE, [label]), said)

    def test_numbers(self):
        for said in ("go to Home 2", "move to home two", "go to home number 2", "take me to home no 2", "home 2 kholo",
                     "shift to home number two please", "go to home to", "open the second home chat"):
            self.one(said, "Home 2 (Voice)")
        self.one("move to Home 3", "Home 3 (Context Sharing)")
        self.one("go to home one", "Home 1 (Main)")

    def test_bracket_names(self):
        self.one("talk to Voice", "Home 2 (Voice)")
        self.one("talk to the voice chat", "Home 2 (Voice)")
        self.one("move to context sharing", "Home 3 (Context Sharing)")
        self.one("go to the context sharing home chat", "Home 3 (Context Sharing)")
        self.one("open main", "Home 1 (Main)")

    def test_plain_home_chat_is_the_owners_main_home(self):
        for said in ("Move to home chat", "take me to home chat", "go to my home chat", "open the home chat",
                     "can you please take me to the home chat once", "switch to home", "go to home chat 1"):
            self.one(said, "Home 1 (Main)")

    def test_floor_and_bot_chats_by_title(self):
        self.one("open the Company chat", "Company")
        self.one("go to orca build", "Orca Build")
        self.one("let's go to the Orca Dev chat", "Orca Dev")

    def test_similar_titles_exact_wins_and_partial_asks(self):
        self.one("open company", "Company")                  # "Company" is exact; "Company Notes" only contains it
        self.one("open company notes", "Company Notes")
        self.one("open notes", "Company Notes")
        found, labels = which("shift to orca")
        self.assertEqual((found, sorted(labels)), (chats.MANY, ["Orca Build", "Orca Dev"]))

    def test_a_slip_of_the_speech_recognition_still_finds_it(self):
        found, labels = which("go to the orca bild chat")
        self.assertEqual((found, labels), (chats.ONE, ["Orca Build"]))

    def test_unknown_names(self):
        for said in ("go to Home 7", "go to the moon chat", "open the sales floor", "move to home 9"):
            found, _ = which(said)
            self.assertEqual(found, chats.NONE, said)

    def test_the_assistant_chat_has_a_place(self):
        self.one("move to the assistant", "Assistant")
        self.one("take me to assistant chat", "Assistant")

    def test_indian_english(self):
        for said in ("take me to home chat", "please take me to home chat", "kindly move me to the home chat",
                     "do one thing, go to home chat", "shift me to home chat once", "home chat par chalo",
                     "can you please open the home chat", "I want to go to home chat", "let me talk to home chat"):
            self.one(said, "Home 1 (Main)")
        self.one("kindly open company chat once", "Company")
        self.one("shift to home number three", "Home 3 (Context Sharing)")

    def test_other_sentences_are_not_moves(self):
        for said in ("go ahead", "go on", "yes go ahead please", "continue with that", "open the config file",
                     "go to the voice folder and fix the bug", "talk to me about the build", "what is the weather",
                     "go back", "run the tests", "send it to home 2 people by email today and then delete the build"):
            out = brain_in().on_user_turn(said, 100.0)
            self.assertFalse(out and any(o[0] == "move" for o in out), said)

    def test_which_one_answers(self):
        options = [BUILD, DEV]
        for said, label in (("the second one", "Orca Dev"), ("2", "Orca Dev"), ("two", "Orca Dev"), ("first", "Orca Build"),
                            ("dev", "Orca Dev"), ("build please", "Orca Build"), ("the last one", "Orca Dev")):
            found, hits = chats.pick_from(said, options)
            self.assertEqual((found, [c["label"] for c in hits]), (chats.ONE, [label]), said)


class Clock:
    t = 100.0

    def __call__(self):
        return self.t


def new_brain(_key=""):
    return Brain(now=Clock(), wall=lambda: 1000.0)


def brain_in(key="h:1", chat_list=None, **snapshot):
    brain = new_brain()
    brain.key = key
    brain.on_state({"title": "x", "runs": [], "approvals": [], "questions": [], "recent": [], "lastReply": "",
                    "chats": chat_list or ALL, **snapshot})
    return brain


class Moves(unittest.TestCase):
    def test_a_move_is_answered_by_the_voice_and_never_sent_to_a_chat(self):
        brain = brain_in()
        out = brain.on_user_turn("Move to home 2", 100.0)
        self.assertEqual([o[0] for o in out], ["move"])
        self.assertEqual(out[0][1], "h:2")
        self.assertEqual(brain.tasks, [])
        self.assertEqual(brain.sent, {})

    def test_already_there(self):
        out = brain_in("h:2").on_user_turn("go to home 2", 100.0)
        self.assertEqual(out[0][0], "say")
        self.assertIn("already", out[0][1])

    def test_more_than_one_fits_one_short_question_then_the_answer_moves(self):
        brain = brain_in()
        out = brain.on_user_turn("shift to orca", 100.0)
        self.assertEqual(out, [("say", "Which one: Orca Build, or Orca Dev?")])
        out = brain.on_user_turn("the second one", 105.0)
        self.assertEqual([o[0] for o in out], ["move"])
        self.assertEqual(out[0][1], "f:4")

    def test_which_one_can_be_given_up(self):
        brain = brain_in()
        brain.on_user_turn("shift to orca", 100.0)
        self.assertEqual(brain.on_user_turn("never mind", 105.0), [("say", "Okay, staying here.")])
        self.assertIsNone(brain.asked)

    def test_unknown_name_says_so(self):
        out = brain_in().on_user_turn("go to the moon chat", 100.0)
        self.assertEqual(out, [("say", "I can't find a chat with that name.")])

    def test_what_is_said_tells_where_it_now_is(self):
        self.assertEqual(chats.spoken_label(HOME2), "Home 2, Voice")
        self.assertEqual(chats.spoken_label(COMPANY), "Company")


class NothingLandsInAnotherChat(unittest.TestCase):
    """Rule 2: what was said for one chat never reaches another."""

    def approval(self):
        return {"id": "item#1", "kind": "command", "detail": "mkdir notes", "answerable": True}

    def test_every_command_names_its_own_chat(self):
        brain = brain_in("h:1")
        for command in (brain._deliver("run the tests", "queue")[0][1], brain.command("interrupt", runId="r")[1],
                        brain.command("approve", requestId="a", decision="accept")[1]):
            self.assertEqual(command["chatKey"], "h:1")

    def test_a_sentence_goes_to_the_chat_open_when_the_owner_began_to_speak(self):
        talk = Talk("h:1", new_brain)
        talk.brain.key = "h:1"
        talk.turn_began()                         # begins "run the tests" in Home 1
        talk.attach("h:2")                        # a move finishes while the owner is still speaking
        brain = talk.brain_for_turn()
        self.assertEqual(brain.key, "h:1")
        self.assertEqual(brain.on_reply("Checking that.", [
            {"name": "send_to_agent", "input": {"text": "run the tests"}}], "run the tests"), [])   # waits in the gate (item 353)
        brain.now.t += 3.0
        out = talk.outputs_of(brain, brain.gate_tick())
        self.assertEqual([o[0] for o in out], ["command"])
        self.assertEqual(out[0][1]["chatKey"], "h:1")
        self.assertEqual(talk.brain.tasks, [])

    def test_an_old_brain_says_and_asks_nothing(self):
        talk = Talk("h:1", new_brain)
        talk.brain.key = "h:1"
        old = talk.brain
        talk.attach("h:2")
        risky = old.on_reply("Hold on.", [{"name": "send_to_agent", "input": {"text": "delete the notes"}}], "delete the notes")
        self.assertEqual(talk.outputs_of(old, risky), [])           # no "Should I pass it on?" from the chat left behind
        self.assertEqual(talk.outputs_of(old, [("say", "hello"), ("move", "x", "y")]), [])
        self.assertEqual(talk.outputs_of(old, [old.command("approve", requestId="a", decision="accept")]), [])

    def test_a_yes_after_the_move_cannot_answer_the_old_chats_request(self):
        talk = Talk("h:1", new_brain)
        talk.brain.key = "h:1"
        talk.brain.on_state({"approvals": [self.approval()], "runs": [], "questions": [], "chats": ALL})
        talk.brain.queue[0]["text"] = "ask"
        talk.brain.now.t = 200.0
        self.assertEqual(talk.brain.next_to_say() and talk.brain.asked["kind"], "approval")
        out = talk.brain.on_user_turn("go to home 2", 101.0)
        self.assertEqual(out[0][0], "move")
        self.assertIsNone(talk.brain.asked)
        talk.attach("h:2")
        # the same request id existing in the new chat, by accident, is a different request
        talk.brain.on_state({"key": "h:2", "approvals": [self.approval()], "runs": [], "questions": [], "chats": ALL})
        said = talk.brain.on_user_turn("yes", 102.0)
        self.assertIsNone(said)                                    # not an answer to anything: no command at all
        for _ in range(3):
            self.assertEqual(talk.brain.tick(), [])

    def test_a_move_during_the_wait_after_yes_cancels_the_approval(self):
        brain = brain_in("h:1", approvals=[self.approval()])
        brain.queue[0]["text"] = "ask"
        brain.now.t = 200.0
        brain.next_to_say()
        brain.bot_started(); brain.bot_stopped(False)
        brain.asked["ended"] = 199.0
        brain.now.t = 200.5
        self.assertEqual(brain.on_user_turn("yes", 200.0)[0][1], "Allowing it.")
        self.assertIsNotNone(brain.approving)
        out = brain.on_user_turn("go to home 3", 200.5)
        self.assertEqual(out[0][0], "move")
        self.assertIsNone(brain.approving)
        brain.now.t = 300.0
        self.assertEqual(brain.tick(), [])                         # the approval is never sent

    def test_pass_it_on_is_cancelled_by_a_move_and_a_later_yes_sends_nothing(self):
        talk = Talk("h:1", new_brain)
        talk.brain.key = "h:1"
        talk.brain.on_state({"approvals": [], "runs": [], "questions": [], "chats": ALL})
        talk.brain.on_reply("Hold on.", [{"name": "send_to_agent", "input": {"text": "delete the notes"}}], "delete the notes")
        talk.brain.now.t += 3.0                                    # the gate opens: the read-back is asked (item 353)
        self.assertEqual(talk.brain.gate_tick()[0][0], "say")
        self.assertEqual(talk.brain.asked["kind"], "confirm")
        self.assertEqual(talk.brain.on_user_turn("go to home 2", 101.0)[0][0], "move")
        self.assertIsNone(talk.brain.asked)
        talk.attach("h:2")
        out = talk.brain.on_user_turn("yes, send it", 102.0)
        self.assertTrue(out is None or all(o[0] != "command" for o in out))
        self.assertEqual(talk.brain.tasks, [])
        self.assertEqual(talk.brains["h:1"].tasks, [])

    def test_a_question_waiting_in_the_old_chat_is_asked_again_when_the_owner_returns(self):
        talk = Talk("h:1", new_brain)
        talk.brain.key = "h:1"
        talk.brain.on_state({"approvals": [self.approval()], "runs": [], "questions": [], "chats": ALL})
        talk.attach("h:2")
        talk.attach("h:1")
        self.assertEqual(talk.brain.queue, [])
        talk.brain.on_state({"key": "h:1", "approvals": [self.approval()], "runs": [], "questions": [], "chats": ALL})
        self.assertEqual([q["kind"] for q in talk.brain.queue], ["approval"])

    def test_a_report_of_another_chat_never_reaches_the_brain(self):
        talk = Talk("h:1", new_brain)
        data, _ = talk.on_state({"key": "h:2", "approvals": [self.approval()], "chats": ALL})
        self.assertIs(data, False)
        data, _ = talk.on_state({"key": "h:1", "approvals": [], "chats": ALL})
        self.assertEqual(data["key"], "h:1")

    def test_results_of_commands_go_to_the_brain_that_sent_them(self):
        talk = Talk("h:1", new_brain)
        talk.brain.key = "h:1"
        command = talk.brain._deliver("run the tests", "queue")[0][1]
        old, _ = talk.attach("h:2")
        self.assertIs(talk.owner_of(command["id"]), old)


# ---------------------------------------------------------------------------------------------- several agents
def home(agent, bot, number, name=None, state="idle"):
    label = f"{agent}, Home {number}" + (f" ({name})" if name else "")
    return {"key": f"pc:{bot}{number}", "label": label, "title": f"Home {number}", "kind": "home", "number": number,
            "name": name, "main": number == 1, "agent": agent, "state": state}


LEAD = [home("Lead Bot", "l", 1, "Main"), home("Lead Bot", "l", 2, "Voice"), home("Lead Bot", "l", 3, "Context Sharing")]
ORCA = [home("Orca Bot", "o", 1, "Main"), home("Orca Bot", "o", 2, "Voice"),
        {"key": "pc:ofloor", "label": "Company", "title": "Company", "kind": "floor", "agent": "Orca Bot", "state": "idle"}]
LEAD_FLOOR = {"key": "pc:lfloor", "label": "Company", "title": "Company", "kind": "floor", "agent": "Lead Bot", "state": "idle"}
AGENTS = LEAD + ORCA + [{"key": "pc:plain", "label": "Fix login", "title": "Fix login", "kind": "chat", "state": "idle"}]


def pick(said, here=None, chat_list=None):
    target = chats.move_target(said)
    found, hits = chats.match(target, chat_list or AGENTS, here)
    return found, [chats.spoken_label(c) for c in hits]


class SeveralAgents(unittest.TestCase):
    def test_a_chat_is_said_with_its_agent_first(self):
        self.assertEqual(chats.spoken_label(LEAD[1]), "Lead Bot, Home 2, Voice")
        self.assertEqual(chats.spoken_label(LEAD[0]), "Lead Bot, Home 1, Main")

    def test_the_agents_name_with_home_or_home_chat(self):
        for said in ("move to Lead Bot home chat", "take me to the lead bot home", "go to lead bot", "open Lead Bot's home chat",
                     "kindly shift to lead bot home chat once"):
            self.assertEqual(pick(said, here=ORCA[0]), (chats.ONE, ["Lead Bot, Home 1, Main"]), said)
        self.assertEqual(pick("move to orca bot home chat", here=LEAD[0]), (chats.ONE, ["Orca Bot, Home 1, Main"]))

    def test_the_agents_name_with_a_number_or_a_bracket_name(self):
        self.assertEqual(pick("go to lead bot home 2", here=ORCA[0]), (chats.ONE, ["Lead Bot, Home 2, Voice"]))
        self.assertEqual(pick("go to lead bot home number three"), (chats.ONE, ["Lead Bot, Home 3, Context Sharing"]))
        self.assertEqual(pick("talk to Lead Bot Voice"), (chats.ONE, ["Lead Bot, Home 2, Voice"]))
        self.assertEqual(pick("talk to orca bot context"), (chats.NONE, []))
        self.assertEqual(pick("open Lead Bot context sharing", here=ORCA[0]), (chats.ONE, ["Lead Bot, Home 3, Context Sharing"]))

    def test_home_two_alone_is_the_agent_of_the_present_talk(self):
        self.assertEqual(pick("go to home 2", here=LEAD[0]), (chats.ONE, ["Lead Bot, Home 2, Voice"]))
        self.assertEqual(pick("go to home 2", here=ORCA[0]), (chats.ONE, ["Orca Bot, Home 2, Voice"]))
        self.assertEqual(pick("go to home number two", here=ORCA[1]), (chats.ONE, ["Orca Bot, Home 2, Voice"]))

    def test_home_chat_alone_is_the_present_agents_main_home(self):
        self.assertEqual(pick("move to home chat", here=ORCA[1]), (chats.ONE, ["Orca Bot, Home 1, Main"]))
        self.assertEqual(pick("take me to home chat", here=LEAD[2]), (chats.ONE, ["Lead Bot, Home 1, Main"]))

    def test_a_number_the_present_agent_lacks_is_found_in_another_agent_if_only_one_has_it(self):
        self.assertEqual(pick("go to home 3", here=ORCA[0]), (chats.ONE, ["Lead Bot, Home 3, Context Sharing"]))

    def test_the_same_name_in_two_agents_is_asked_with_the_agent_first(self):
        found, labels = pick("talk to voice")
        self.assertEqual((found, labels), (chats.MANY, ["Lead Bot, Home 2, Voice", "Orca Bot, Home 2, Voice"]))
        brain = brain_in("pc:l1", chat_list=AGENTS)
        out = brain.on_user_turn("talk to voice", 100.0)
        self.assertEqual(out, [("say", "Which one: Lead Bot, Home 2, Voice, or Orca Bot, Home 2, Voice?")])
        out = brain.on_user_turn("orca bot", 105.0)
        self.assertEqual(out[0][:2], ("move", "pc:o2"))

    def test_the_same_floor_title_in_two_agents_is_asked_with_the_agent_first(self):
        chat_list = LEAD + [LEAD_FLOOR] + ORCA
        brain = brain_in("pc:l1", chat_list=chat_list)
        out = brain.on_user_turn("open the company chat", 100.0)
        self.assertEqual(out, [("say", "Which one: Lead Bot, Company, or Orca Bot, Company?")])
        self.assertEqual(pick("open orca bot company", chat_list=chat_list), (chats.ONE, ["Company"]))

    def test_a_move_says_the_agent_and_a_plain_chat_is_found_by_its_title(self):
        brain = brain_in("pc:l1", chat_list=AGENTS)
        out = brain.on_user_turn("go to home 2", 100.0)
        self.assertEqual(out, [("move", "pc:l2", "Lead Bot, Home 2, Voice")])
        self.assertEqual(pick("open the fix login chat"), (chats.ONE, ["Fix login"]))

    def test_updates_name_the_agent(self):
        brain = brain_in("pc:l1", chat_list=[{**LEAD[0]}, {**ORCA[1], "state": "needs you"}])
        text = brain.on_user_turn("any updates", 100.0)[0][1]
        self.assertEqual(text, "Lead Bot, Home 1, Main is quiet. Elsewhere, Orca Bot, Home 2, Voice needs you.")


class Updates(unittest.TestCase):
    def test_what_is_happening_is_one_or_two_short_sentences_from_titles_and_states(self):
        brain = brain_in("h:2", runs=[{"id": "r1", "status": "running", "messageId": "m", "activity": "editing notes.md",
                                        "result": "SECRET PRIVATE TEXT", "error": ""}],
                         recent=[{"role": "user", "text": "private words of this chat"}])
        out = brain.on_user_turn("what is happening", 100.0)
        text = out[0][1]
        self.assertEqual(text, "Home 2, Voice is working: editing notes.md. Elsewhere, Home 3, Context Sharing needs you.")
        self.assertNotIn("SECRET", text)
        self.assertLessEqual(text.count("."), 3)

    def test_any_updates_and_other_ways_to_ask(self):
        for said in ("any updates", "any update", "give me an update", "what's going on", "what is the status",
                     "tell me the updates", "update me", "what's happening now", "kya chal raha hai", "anything new"):
            self.assertTrue(chats.is_overview(said), said)
        for said in ("update the readme", "what is happening in the readme", "tell me about updates to the file"):
            self.assertFalse(chats.is_overview(said), said)

    def test_it_asks_no_model_and_wakes_no_agent(self):
        out = brain_in().on_user_turn("any updates", 100.0)
        self.assertEqual([o[0] for o in out], ["say"])             # no command, no summarize, no model call

    def test_quiet_everywhere(self):
        brain = brain_in("h:1", chat_list=[HOME1, COMPANY])
        self.assertEqual(brain.on_user_turn("any updates", 100.0)[0][1], "Home 1, Main is quiet. Nothing else is happening.")


class Replies(unittest.TestCase):
    def test_read_it_all_reads_the_whole_reply_without_marks(self):
        brain = brain_in(fullReply="# Result\n\n- first **point**\n- second `code`\n\n```py\nprint(1)\n```\nSee [docs](http://x.y/z).")
        out = brain.on_user_turn("read it all", 100.0)
        self.assertEqual(out[0][0], "say")
        self.assertIn("first point", out[0][1])
        self.assertIn("second code", out[0][1])
        self.assertIn("a code block is on screen", out[0][1])
        self.assertNotIn("print", out[0][1])
        self.assertNotIn("http", out[0][1])

    def test_read_it_all_without_a_reply(self):
        self.assertIn("no reply", brain_in().on_user_turn("read the whole thing", 100.0)[0][1])

    def test_a_finished_reply_is_summarised_not_read(self):
        brain = brain_in(runs=[{"id": "r1", "status": "running", "messageId": "m1", "activity": "", "result": "", "error": ""}])
        out = brain.on_state({"runs": [{"id": "r1", "status": "completed", "messageId": "m1", "activity": "",
                                         "result": "A very long reply. " * 50, "error": ""}], "chats": ALL})
        self.assertEqual([o[0] for o in out], ["summarize"])        # Haiku makes the one or two sentences

    def test_a_reply_that_was_already_done_when_the_owner_arrived_is_not_announced(self):
        brain = new_brain()
        brain.key = "h:1"
        out = brain.on_state({"runs": [{"id": "r1", "status": "completed", "messageId": "m1", "activity": "",
                                         "result": "old", "error": ""}], "chats": ALL})
        self.assertEqual(out, [])


class Away(unittest.TestCase):
    def test_a_chat_left_while_working_is_announced_once_with_its_name(self):
        away = chats.Away()
        away.update([{**HOME2, "state": "working"}], "h:1")
        away.left("h:2", "Home 2 (Voice)", True)
        self.assertEqual(away.update([{**HOME2, "state": "working"}], "h:1"), [])
        self.assertEqual(away.update([{**HOME2, "state": "idle"}], "h:1"), ["Home 2, Voice has finished."])
        self.assertEqual(away.update([{**HOME2, "state": "idle"}], "h:1"), [])

    def test_a_chat_that_needs_the_owner_is_announced(self):
        away = chats.Away()
        away.update([{**HOME2, "state": "working"}], "h:1")
        away.left("h:2", "Home 2 (Voice)", True)
        self.assertEqual(away.update([{**HOME2, "state": "needs you"}], "h:1"), ["Home 2, Voice needs you."])

    def test_chats_the_owner_has_not_left_working_are_not_announced(self):
        away = chats.Away()
        away.update([{**COMPANY, "state": "working"}], "h:1")
        self.assertEqual(away.update([{**COMPANY, "state": "idle"}], "h:1"), [])

    def test_the_open_chat_is_not_announced_this_way(self):
        away = chats.Away()
        away.left("h:2", "Home 2", True)
        away.update([{**HOME2, "state": "working"}], "h:2")
        self.assertEqual(away.update([{**HOME2, "state": "idle"}], "h:2"), [])

    def test_the_talk_remembers_the_chat_it_left_busy(self):
        talk = Talk("h:2", new_brain)
        talk.brain.key = "h:2"
        talk.brain.on_state({"runs": [], "approvals": [], "questions": [], "chats": [HOME1, HOME2]})
        talk.attach("h:1")
        _, said = talk.on_state({"key": "h:1", "chats": [HOME1, {**HOME2, "state": "working"}]})
        self.assertEqual(said, [])
        _, said = talk.on_state({"key": "h:1", "chats": [HOME1, {**HOME2, "state": "idle"}]})
        self.assertEqual(said, ["Home 2, Voice has finished."])


if __name__ == "__main__":
    unittest.main()
