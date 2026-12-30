"""Which chat a talk is in, and what may still reach a chat it has left. No sound or network in here.

One talk has one `Brain` per chat it has visited. Only the current chat's brain speaks; the others are kept
so that something already on its way (a reply that was still being written when the owner moved) is
delivered to the chat the owner was in when they began to speak, and to nowhere else.
"""

import chats as chatlib


class Talk:
    def __init__(self, thread: str, make_brain):
        self.make_brain = make_brain
        self.thread = thread
        self.brain = make_brain(thread)
        self.brains = {thread: self.brain}
        self.away = chatlib.Away()
        self.turn_chat: str | None = None   # the chat that was open when the owner began to speak
        self.directory: list[dict] = []

    # ------------------------------------------------------------------ whose words
    def turn_began(self):
        self.turn_chat = self.turn_chat or self.thread

    def brain_for_turn(self):
        """The brain of the chat the owner was in when they began to speak this sentence."""
        key, self.turn_chat = self.turn_chat or self.thread, None
        return self.brains.get(key) or self.brain

    def outputs_of(self, brain, outputs: list) -> list:
        """What a brain that is no longer current may still do: hand the sentence to its own chat. It says nothing
        and asks nothing, because the owner is somewhere else now."""
        if brain is self.brain:
            return outputs
        return [o for o in outputs if o[0] == "command" and o[1]["op"] in ("send", "interrupt", "cancel_queued", "stop_background")
                and o[1].get("chatKey") == brain.key]

    def owner_of(self, command_id: str):
        return next((b for b in self.brains.values() if command_id in b.sent), self.brain)

    # ------------------------------------------------------------------ moving
    def attach(self, key: str, label: str = ""):
        """The talk is now in this chat. Returns (old brain, new brain)."""
        if key == self.thread:
            return self.brain, self.brain
        old = self.brain
        busy = bool(old.active_run() or old.open_tasks()) or (old.here() or {}).get("state") in ("working", "needs you")
        self.away.left(old.key, (old.here() or {}).get("label") or old.snapshot.get("title") or "A chat", busy)
        old.leave()
        old.current = False
        new = self.brains.get(key) or self.make_brain(key)
        new.key = key
        new.current = True
        # the floor is the same: the owner and the voice are in the same talk
        for field in ("user_speaking", "bot_speaking", "bot_started_at", "reply_pending", "last_activity", "user_turns", "paused",
                      "vad_speaking", "vad_seen", "speech_end_at", "recognise_until"):
            setattr(new, field, getattr(old, field))
        # the list of chats is known before the new chat's first report arrives
        new.snapshot = {"chats": list(self.directory)}
        new.first_state = True
        new.heard = ""
        new.reply_mark = None  # in a pause: the new chat's last reply is noted from its first report
        new.asked = new.approving = new.speaking = None
        new.queue = []
        self.away.returned(key)
        self.brains[key] = new
        self.brain, self.thread = new, key
        return old, new

    def on_state(self, data: dict):
        """A report of a chat. Returns (accepted for the current chat, sentences to say about chats left behind)."""
        chats = data.get("chats")
        said: list[str] = []
        if isinstance(chats, list):
            self.directory = [c for c in chats if isinstance(c, dict) and c.get("key")]
            said = self.away.update(self.directory, self.thread)
        key = data.get("key")
        if key and key != self.thread:
            # Another chat's report: only the list inside it is used.
            return False, said
        if self.directory:
            data = {**data, "chats": self.directory}
        return data, said
