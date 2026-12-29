"""Item 357, what the owner's words ask for, by fixed rules: whether they ask for work at all, and which job "that one", "the other one" or
"the first thing" means. The rules only ever hold work back or ask one short question; they never make up what was meant.
python -B -m unittest test_understanding
"""

import re

import one_voice

_FILL = r"(?:(?:and|also|then|now|so|but|plus|just|please|ok|okay|actually|no|wait|well|yes)\b[\s,]*)*"
_DO = (r"(?:make|write|create|add|build|find|search|draw|plan|list|run|call|name|label|open|prepare|compile|summari[sz]e|look (?:up|into)|fix|update|generate|design|"
       r"calculate|compare|translate|draft|show|get|set up|start|check|count|work out|work on|put|stop|drop|cancel|change|replace|switch|rename|move|"
       r"leave|finish|continue|redo|undo|take|remove|give|send|review|estimate|book|note|record|include|print|save|ask|sort out|tell|email|"
       r"research|look for|figure out|keep|use|make sure|do (?:it|that|this|the|a|an)|delete|publish|push|pay|buy|post|share|forward|message|invite|reply)")
_ORDER = re.compile(rf"(?:^|[.?!;,:]|\b(?:and|but|so|then|also|plus)\b)\s*{_FILL}{_DO}\b(?=\s+\S|\s*[.!]*$)", re.I)
_ASKED = re.compile(r"\b(?:(?:can|could|would|will) you|i (?:want|need|'d like|would like) you to|let'?s|please|instead of|rather than|i meant|"
                    r"(?:i|we) (?:need|want|would like)(?: to have)? (?:a|an|some|another|one|two|three|four|five|\d+)\b|i'?d like (?:a|an|some|to)\b|"
                    r"i (?:need|want|would like) to (?:know|see|hear)\b|you (?:should|must|need to|have to) \w|"
                    rf"(?:i|we) (?:need|want|have) to {_DO}\b)", re.I)
# Questions about what was heard or done: they are answered, and never start or change work.
_ONLY_ASKS = re.compile(rf"^\W*{_FILL}(?:hello\b|(?:did|do) you (?:get|got|catch|follow|understand|hear)\b|are you (?:still )?(?:there|listening)\b|can you hear\b|"
                        r"what (?:i|we) (?:really |actually |am |was )?(?:want|mean|say|saying)\b|"
                        r"(?:what|when|which|where)\b[^.?!]{0,30}\b(?:did|have) (?:i|we|you)\b|"
                        r"(?:did|have) you (?:add|added|send|sent|put|start|started|include|included|change|changed|finish|finished|do|done)\b)", re.I)
_ABOUT_WORK = re.compile(rf"^\W*{_FILL}(?:has|have|is|are|was|were|does|did) (?:the|my|that|this|it)\b", re.I)
_STATEMENT = re.compile(rf"^\W*(?:(?:hmm+|honestly|actually|so|and|but|well|oh|also|see|look|you know|i mean|the thing is)\b[\s,]*)*"
                        r"(?:and that is why\b|(?:the|a|an|i|we|you|they|he|she|it|this|that|these|those|there|my|our|your|his|her|their)(?:'[a-z]+)?\b)", re.I)
_HEDGED = re.compile(r"\b(?:might|may|maybe|perhaps|could|probably|i was thinking|i'?m thinking|i wonder|would be (?:good|nice|useful|handy))\b", re.I)
_NEEDS = re.compile(r"\b(?:needs?|should|must|has to|have to)\b", re.I)

REFERENCE = re.compile(r"\b(?:(?P<same>th(?:at|is) (?:one|job|list))|(?P<other>the other (?:one|job|list))|"
                       r"the (?P<nth>first|second) (?:one|thing|job))\b", re.I)
_ADD_TO_TOLD = re.compile(rf"^\W*{_FILL}(?:add|put|include|write|save|note)\b.{{0,60}}\b(?:that|this|the) (?:list|one)\b|"
                          rf"^\W*{_FILL}(?:add|put|include)\b.{{0,60}}\b(?:to|on|in) (?:that|this|it)\b", re.I)
_YES = re.compile(r"^(?:yes|yeah|yep|yup|sure|ok|okay|please do|please|go on|go ahead|do it|do that)(?: (?:yes|please|go on|go ahead|do it|do that|do))*$")
_NO = re.compile(r"^(?:no|nope|nah|not now|leave it|don't|do not)\b")

_STOPS = r"(?:stop|drop|cancel|scrap|forget|abandon|end|kill|leave|never ?mind)"
_OBJECT = r"(?:\s+(?:on|with|about|making|writing|doing|working on))*\s+(?:the|my|that|this)\s+((?:[a-z'-]+)(?:\s+[a-z'-]+){0,2})"
_STOPPED = re.compile(rf"\b{_STOPS}{_OBJECT}", re.I)
# Only things that are a piece of work by themselves: "the summary" or "the colour" may be a part of the job being changed.
_CHANGED = re.compile(r"\b(?:change|update|make|shorten|lengthen|edit)\s+(?:the|my) (?:[a-z-]+ )?"
                      r"(?:list|report|note|sheet|quote|drawing|e-?mail|letter|menu|invoice|presentation|memo|contract|poster)\b", re.I)
_ANY = {"job", "work", "one", "task", "thing", "it", "that", "this", "whole", "other", "last", "first", "second", "rest", "same", "new", "all",
        "everything", "search", "now", "please", "then", "for", "and"}
_PLAIN = {"the", "a", "an", "and", "of", "for", "to", "list", "draft", "note", "plan", "report", "sheet", "check", "quote", "option", "job", "one", "thing"}


def asks(said: str, about_job: bool = False) -> bool:
    """Do these words ask for work? Only what is plainly a statement or a question about what was heard or done is held back: it begins with
    who or what it is about ("The last man came late.", "We might need a generator.") and nothing in it gives an order. Everything else is
    left to the model, so an order in words these rules do not know is never lost."""
    said = " ".join(one_voice.dedupe_sentences(said or "").split())
    if _ONLY_ASKS.match(said) or (about_job and _ABOUT_WORK.match(said)):
        return False
    if (_ORDER.search(said) or _ASKED.search(said) or REFERENCE.search(said) or one_voice.is_question(said) or one_voice.is_continuation(said)
            or one_voice.is_fragment(said) or (about_job and _NEEDS.search(said))):
        return True
    return not all(_STATEMENT.match(sentence) for sentence in re.split(r"(?<=[.?!])\s+", said) if sentence)


def hedged(said: str) -> bool:
    """Perhaps a request, perhaps not ("We might need a generator."): one short question."""
    return bool(_HEDGED.search(said or ""))


def adds_to_what_was_told(said: str) -> bool:
    return bool(_ADD_TO_TOLD.search(said or ""))


def stops_something_else(said: str) -> bool:
    """The stop names a thing ("Stop the garden plan."), used where no job has that name."""
    found = _STOPPED.search(said or "")
    return bool(found) and found[1].split()[0].lower() not in _ANY


def changes_something_else(said: str) -> bool:
    return bool(_CHANGED.search(said or ""))


# Which job a stop is about, from the owner's words alone.
_NEGATED_STOP = re.compile(r"\b(?:don'?t|do not|never(?! ?mind)|not|no need to|without)\s+(?:(?:you|just|actually|please|ever|want|to)\s+){0,4}"
                           r"(?:stop|cancel|drop|scrap|kill|abandon|end)(?:s|ped|ping|led|ling)?\b(?:(?!\b(?:but|just|stop|cancel|drop)\b)[^.,;!?])*", re.I)
_STOP_WORDS = r"(?:stop|cancel|drop|scrap|kill|abandon|end|forget|leave|never ?mind|don'?t need|do not need|no need for)(?:s|ped|ping|led|ling)?"
_STOP_PHRASE = re.compile(rf"\b{_STOP_WORDS}\b([^.,;!?]*)", re.I)
_NEXT_CLAUSE = re.compile(r"\b(?:i|we|you|which|because|and|but|so|since|as|instead)\b", re.I)
# Words that only point ("stop it", "stop working on that job now"): they name nothing.
_POINTING = set("it that this these those the a an my your our job jobs work one task thing working doing making writing running preparing on with "
                "about of for me now please then just okay ok there already altogether completely entirely all here idea whole anymore any more "
                "to up off right away immediately too as well sorry thanks thank yes yeah no never mind everything both them".split())
_NUMBERS = "one two three four five six seven eight nine ten eleven twelve".split()
_JOB_NUMBER = re.compile(r"\bjob (?:number )?(\d+|" + "|".join(_NUMBERS) + r")\b", re.I)


def without_negated_stops(said: str) -> str:
    """"Don't stop the poem" orders nothing: what is left is what may still order a stop."""
    return " ".join(_NEGATED_STOP.sub(" ", said or "").split())


def spoken_number(said: str) -> int | None:
    found = _JOB_NUMBER.search(said or "")
    if not found:
        return None
    return int(found[1]) if found[1].isdigit() else _NUMBERS.index(found[1].lower()) + 1


def name_words(text: str) -> set:
    return {w[:-1] if len(w) > 3 and w.endswith("s") else w for w in re.findall(r"[a-z0-9]+", (text or "").lower().replace("'s", ""))}


def stop_object(said: str) -> set | None:
    """The words that say what is to be stopped: empty for "stop it" and the like, None when there is no word of stopping at all."""
    found = _STOP_PHRASE.findall(said or "")
    if not found:
        return None
    pointing = name_words(" ".join(_POINTING))
    return set().union(*(name_words(_NEXT_CLAUSE.split(part)[0]) for part in found)) - pointing - _POINTING


def short_answer(said: str) -> set | None:
    """The words of an answer to "Which one?" that name it: None for a question or for talk of something else."""
    if one_voice.is_question(said) or len((said or "").split()) > 7:
        return None
    return name_words(said) - name_words(" ".join(_POINTING)) - _POINTING - name_words("stop cancel drop i mean meant")


def said_yes(normal: str) -> bool:
    return bool(_YES.match(normal.replace(",", "").rstrip(".!")))


def said_no(normal: str) -> bool:
    return bool(_NO.match(normal))


def _words(text: str) -> set:
    return {w[:-1] if w.endswith("s") and len(w) > 3 else w for w in re.findall(r"[a-z]+", (text or "").lower())} - _PLAIN


def named(text: str, tasks: list, name_of) -> list:
    """The jobs whose name these words say (by the words that tell names apart, "list" or "draft" alone name none)."""
    said = _words(text)
    return [t for t in tasks if _words(name_of(t)) & said]
