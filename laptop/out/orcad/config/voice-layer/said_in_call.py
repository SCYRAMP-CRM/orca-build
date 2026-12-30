"""What was said in the call since the last request, for the chat's own Claude (item 357): it was spoken to, so it knows it all."""

KEEP = 40
LONGEST = 1200
_WHO = {"you": "owner", "voice": "voice"}


def since_last_request(lines: list[dict]) -> list[dict]:
    said = []
    for line in reversed(lines):
        if line["who"] == "sent":
            break
        if line["who"] in _WHO and line["text"]:
            said.append({"who": _WHO[line["who"]], "text": line["text"][:LONGEST]})
    return said[:KEEP][::-1]
