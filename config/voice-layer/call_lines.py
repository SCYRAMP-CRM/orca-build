"""The call's lines go to the Orca server to be kept with the chat (item 357, saved call lines).

Text only, never logged. A line is sent again when it changes (it learns the chat's message id, or is marked gone or ended); the
server keeps the newest version of the same `at` and `who`. When the server keeps them (an answer above 0), it adds the lines the
chat has not been told to the next message itself, so the command stops carrying its own copy (brain.server_keeps_lines)."""

import time

KEEP = ("you", "voice", "sent", "note")
FIELDS = ("at", "who", "text", "messageId", "gone", "ended")
BATCH = 200
LIST_CAP = 200  # the service keeps the newest 200 lines of a chat (brain.line)
RETRY_AFTER = 5.0


def _plain(line: dict) -> dict:
    return {k: line[k] for k in FIELDS if line.get(k) not in (None, "")}


class LineKeeper:
    def __init__(self, now=time.monotonic):
        self.now = now
        self.known: dict[tuple, str] = {}
        self.plain: dict[tuple, dict] = {}
        self.retry_at = 0.0
        self.kept = 0

    def pending(self, lines: list[dict]) -> list[tuple]:
        out = []
        present = set()
        for line in lines:
            if line.get("who") not in KEEP or not line.get("text"):
                continue
            plain = _plain(line)
            key, signature = (plain["at"], plain["who"]), repr(sorted(plain.items()))
            present.add(key)
            self.plain[key] = plain
            if self.known.get(key) != signature:
                out.append((key, signature, plain))
        # A line the service held and no longer holds (the first half that a joined request replaced, an opener taken back) is told as gone,
        # so that it does not come back after a reload. Lines that only fell off the end of a full list (the cap) are left alone.
        oldest = min((k[0] for k in present), default=None)
        for key in list(self.known):
            if key in present or key not in self.plain or (len(lines) >= LIST_CAP and oldest is not None and key[0] < oldest):
                continue
            plain = {**self.plain[key], "gone": True}
            if self.known[key] != repr(sorted(plain.items())):
                out.append((key, repr(sorted(plain.items())), plain))
        return out

    async def flush(self, bridge, brain) -> None:
        """Called every tick; costs nothing when nothing changed. A server that cannot take them (an older one) is not asked again."""
        if bridge is None or not getattr(brain, "key", "") or self.now() < self.retry_at:
            return
        todo = self.pending(brain.lines)
        if not todo:
            return
        batch = todo[:BATCH]
        try:
            kept = await bridge.keep_lines(brain.key, [plain for _, _, plain in batch])
        except Exception:
            self.retry_at = self.now() + RETRY_AFTER  # the call goes on; they are sent with the next try
            return
        if kept <= 0:
            self.retry_at = self.now() + 3600.0  # an older server keeps nothing: the command carries the lines as before
            brain.server_keeps_lines = False
            return
        for key, signature, _ in batch:
            self.known[key] = signature
        self.kept = kept
        brain.server_keeps_lines = True
