"""Item 357, part 4: how figures, units and signs are read aloud, and where a text is cut so its first sound comes soon. Pure functions."""

import re

import plain_step

_UNITS = {"sq ft": "square feet", "sqft": "square feet", "sq m": "square metres", "sqm": "square metres", "m2": "square metres", "m²": "square metres",
          "ft²": "square feet", "ft2": "square feet", "m3": "cubic metres", "m³": "cubic metres", "km": "kilometres", "cm": "centimetres",
          "mm": "millimetres", "kg": "kilograms", "ft": "feet", "kw": "kilowatts", "mw": "megawatts", "gb": "gigabytes", "mb": "megabytes",
          "ms": "milliseconds", "km/h": "kilometres an hour", "m": "metres"}
_UNIT = "|".join(sorted((re.escape(u) for u in _UNITS), key=len, reverse=True))
_NUM = r"\d[\d,]*(?:\.\d+)?"
_BIG = r"(?:\s?(?:crores?|lakhs?|millions?|billions?|thousand|cr|k)\b)?"
_COIN = {"₹": "rupees", "rs": "rupees", "inr": "rupees", "$": "dollars", "£": "pounds", "€": "euros"}


def _indian(match) -> str:
    """1,50,000 and 2,25,00,000 are lakh and crore, not "one hundred fifty thousand"."""
    n = int(match.group(0).replace(",", ""))
    parts = []
    for size, name in ((10_000_000, "crore"), (100_000, "lakh"), (1000, "thousand")):
        if n >= size:
            parts.append(f"{n // size} {name}")
            n %= size
    if n:
        parts.append(str(n))
    return " ".join(parts)


def _money(match) -> str:
    size = (match.group(3) or "").strip().lower()
    size = {"cr": "crore", "k": "thousand"}.get(size, size)
    return " ".join(p for p in (match.group(2), size, _COIN[match.group(1).lower().rstrip(". ")]) if p)


def spoken(text: str) -> str:
    text = re.sub(r"[*_`#|]+", " ", plain_step.aloud(text)).replace("’", "'")
    text = re.sub(r"\b([GB])\s?\+\s?(\d+)", r"\1 plus \2", text)                       # G+22: ground and 22 floors
    text = re.sub(r"(₹|\$|£|€|\b(?:Rs\.?|INR)\s?)\s?(" + _NUM + ")(" + _BIG + ")", _money, text, flags=re.I)
    text = re.sub(r"\b\d{1,2}(?:,\d{2})+,\d{3}\b(?!\.\d)", _indian, text)
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    text = re.sub(r"(" + _NUM + r")\s?(?:%|per ?cent\b)", r"\1 percent", text)
    text = re.sub(r"(\d)\s?(" + _UNIT + r")(?![\w²³/])", lambda m: f"{m.group(1)} {_UNITS[m.group(2).lower()]}", text, flags=re.I)
    text = re.sub(r"(?<=\d)\s?[–—-]\s?(?=\d+(?:\.\d+)?\s?(?:floors?|storeys?|metres|feet|percent|minutes|days|weeks|months|square|crore|lakh|people|homes|units|flats)\b)", " to ", text)
    text = re.sub(r"(\d)\s?[x×]\s?(?=\d)", r"\1 by ", text)
    text = re.sub(r"\s?&\s?", " and ", text)
    text = re.sub(r"\s\+\s", " plus ", text)
    text = re.sub(r"\s=\s", " equals ", text)
    text = re.sub(r"\b(F)\.?(A)\.?(R)\b\.?", r"F A R", text)
    text = re.sub(r"\be\.g\.,?", "for example", text)
    text = re.sub(r"\bi\.e\.,?", "that is", text)
    text = re.sub(r"\bapprox\.?(?=\s)", "about", text)
    return re.sub(r"\s+", " ", text).strip()


_SHORT = r"(?<!\bMr\.)(?<!\bMrs\.)(?<!\bMs\.)(?<!\bDr\.)(?<!\bSt\.)(?<!\bNo\.)(?<!\bvs\.)(?<!\bRs\.)(?<!\b[A-Z]\.)"
_SENTENCE = re.compile(_SHORT + r"(?<=[.!?])[\"')]*\s+(?=[\"'(]?[A-Z0-9₹$£€])")
_CLAUSE = re.compile(r"[,;:]\s+|\s[–—-]\s")
_LINK = re.compile(r"\s(?=(?:and|but|because|so that|so|which|while|with|then|or|that|when|where)\s)")
_ACK_HEAD = re.compile(r"^(?:Right|Got it|Okay|Sure|Yes),\s+")
FIRST_LONG = 38     # a first sentence shorter than this is not cut
LONG = 180


def cut_first(text: str, head_min: int = 9) -> tuple[str, str]:
    """The first piece and the rest. Only where a speaker would take a breath: a comma, else before a linking word."""
    if len(text) <= FIRST_LONG:
        return text, ""
    # "Right," / "Got it," / "Okay," / "Sure," / "Yes," at the start of a longer sentence: that head is ready-made (voice_kokoro.READY_MADE) and begins
    # at once, the rest is made while it plays. Not shorter heads of other words, and never a sentence of up to FIRST_LONG characters.
    found = _ACK_HEAD.match(text)
    if found and len(text[found.end():].split()) >= 2:
        return text[:found.end()].strip(), text[found.end():].strip()
    for pattern, least in ((_CLAUSE, 2), (_LINK, 4)):
        for found in pattern.finditer(text):
            head, rest = text[:found.end()].strip(), text[found.end():].strip()
            if len(head.split()) >= least and len(head) >= head_min and len(rest.split()) >= 2:
                if len(head) <= 75:
                    return head, rest
                break
    return text, ""


def pieces(text: str, first: bool = True, head_min: int = 9) -> list[tuple[str, float]]:
    """[(what to say, seconds of quiet after it)]. The last one's quiet belongs before whatever follows it."""
    out = []
    for i, sentence in enumerate(s.strip() for s in _SENTENCE.split(text) if s.strip()):
        rest = sentence
        if i == 0 and first:
            head, rest = cut_first(sentence, head_min)
            if rest:
                out.append((head, 0.12 if head[-1] in ",;:–—-" else 0.0))
            else:
                rest = head
        while len(rest) > LONG:
            places = [m.end() for m in _CLAUSE.finditer(rest) if 40 <= m.end() <= LONG]
            if not places:
                break
            out.append((rest[:places[-1]].strip(), 0.12))
            rest = rest[places[-1]:].strip()
        # A piece that ends mid-sentence (the voice was given the first words early) goes straight on into the next one.
        # An opener of one or two words ("Okay.", "One moment.") is followed sooner by the answer than a whole sentence is.
        out.append((rest, (0.15 if len(rest.split()) <= 2 else 0.28) if rest[-1] in ".!?\"')" else 0.12 if rest[-1] in ",;:" else 0.02))
    return out
