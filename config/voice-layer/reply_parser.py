"""Splits Haiku's streamed reply into words to speak and hidden instruction lines. A port of Orca's Call mode
rules: an instruction is a line that starts with this call's random marker;
anything that looks like a marker but is not exactly ours is neither spoken nor run."""

import json
import secrets

PREFIX = "@act-"


def new_marker() -> str:
    return PREFIX + secrets.token_hex(16)


class ReplyParser:
    def __init__(self, marker: str):
        self.marker = marker
        self.pending = ""
        self.speech_line = False  # the current line is known to be speech
        self.dropped = False
        self.actions: list[dict] = []
        self.spoken = ""

    def push(self, delta: str) -> str:
        self.pending += delta
        return self._drain(False)

    def end(self) -> str:
        return self._drain(True)

    def _drain(self, final: bool) -> str:
        out = ""
        while "\n" in self.pending:
            line, self.pending = self.pending.split("\n", 1)
            out += self._line(line) + (" " if self.speech_line or line.strip() else "")
            self.speech_line = self.dropped = False
        if final:
            line, self.pending = self.pending, ""
            out += self._line(line)
            self.speech_line = False
        else:
            start = self.pending.lstrip(" `\t")
            undecided = not start or PREFIX.startswith(start) or start.startswith(PREFIX) or self.pending.lstrip().startswith("`")
            if not self.speech_line and not undecided:
                self.speech_line = True
            if self.speech_line:
                out += self._speech(self.pending, False)
        self.spoken += out
        return out

    def _speech(self, text: str, ended: bool) -> str:
        if self.dropped or self.actions:
            self.pending = ""
            return ""
        at = text.find(PREFIX)
        if at >= 0:
            # Our own marker (nobody else knows it) after words on the same line is still the instruction: it is not thrown away.
            tail = text[at:]
            if tail.startswith(self.marker) or (not ended and self.marker.startswith(tail)):
                if ended:
                    self._action(tail[len(self.marker):])
                    self.pending = ""
                else:
                    self.pending = tail
                return text[:at]
            self.dropped = True
            self.pending = ""
            return text[:at]
        held = 0
        if not ended:
            for size in range(min(len(PREFIX) - 1, len(text)), 0, -1):
                if PREFIX.startswith(text[-size:]):
                    held = size
                    break
        self.pending = "" if ended else text[len(text) - held:]
        return text[: len(text) - held]

    def _action(self, rest: str) -> None:
        try:
            value = json.loads(rest.strip(" `\t\r"))
            if isinstance(value, dict) and isinstance(value.get("name"), str):
                self.actions.append(value)
        except ValueError:
            pass

    def _line(self, line: str) -> str:
        if self.speech_line:
            keep, self.pending = self.pending, ""
            out = self._speech(line, True)
            self.pending = keep
            return out
        stripped = line.strip(" `\t\r")
        if stripped.startswith(self.marker):
            self._action(stripped[len(self.marker):])
            return ""
        if not stripped or stripped.startswith(PREFIX) or line.strip().startswith("```") or self.actions:
            return ""
        keep = self.pending
        out = self._speech(line, True)
        self.pending = keep
        return out
