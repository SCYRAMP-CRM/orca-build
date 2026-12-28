"""Only the owner's words (item 355): in a turn opened by Listen and closed by Done, other people's voices are taken out of
the sound before it becomes text, also when they talk at the same time as the owner.

Own voice only (own_voice.py, item 350) says WHOSE voice a stretch of speech is. This takes two voices APART. It uses the
same recorded sample: 3 seconds of it are kept for this, beside the voice print, and go when the owner deletes the print.

Model: VoxLock 1.4.0 (int8), Apache-2.0, by Arbaz Siddiqui; `Stream` below follows its `core.py`. See NOTICE-own-words.md.
Processor only, numpy and onnxruntime only, nothing is downloaded: the files must be in place and match their checksums.

It works while the owner speaks, about half a second behind, so nearly nothing is left to do at Done. It must do no harm:
  * no sample, no model, an error, or too slow: the untouched sound is used, and the page is told;
  * nobody else in the sound: the untouched sound is used;
  * the model removed something the voice print says is the owner: the untouched sound is used;
  * a turn with nothing of the owner in it becomes no text, and the page says so. It is never silent about that.
Like own_voice.py this only filters sound. It is never proof of who is speaking and never approves anything.
"""

import asyncio
import hashlib
import os
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

SR = 16000
FILES = {
    "enroll.onnx": "81f305c9b7a32f13d1401f53bb4c6301826a607c9e807e60912f36ef1b9fae29",
    "chunk_int8.onnx": "c50ffdc8d723fd4f91cb08889f3d0143491f95967b705f35c444a0b4afe88172",
}
HOP, NFFT, PAD = 128, 512, 256  # the model's own framing
SAMPLE_SECS = 3.0  # the model takes exactly this much of the owner's voice
GAIN = -0.5  # the network gives the voice back at about -2x
THREADS = 2

# ---- the rules (measured in i355-own-words-build/report.md) --------------------------------------------------------------
BLOCK = 0.4  # seconds cleaned at a time while the owner speaks
WINDOW, STEP = 2.5, 1.25  # seconds of cleaned sound each voice check looks at, and how far apart the checks are
# How well a check must match the print, by seconds of speech in it (short words match less well, linear in between):
OWNER_AT = ((0.3, 0.28), (0.8, 0.32), (1.5, 0.37), (2.5, 0.42))  # from here the owner is in this stretch of speech
NOT_OWNER = ((0.3, 0.10), (0.8, 0.18), (1.5, 0.25), (2.5, 0.30))  # below this it is someone else; in between nothing is thrown away
UNHEARD = -1.0  # a check that had nothing to go on
GONE_DB = 20.0  # the model kept nothing: with no match in the untouched sound either, the owner was not there
MUTED_DB = 12.0  # the model took out nearly everything: the untouched sound is checked too
SAME_DB = 15.0  # what was removed is this much quieter than what was kept: nobody else was there
WAIT_SECS = 2.5  # longest wait for the cleaning after the end of a stretch of speech; then the untouched sound is used
REMEMBER = 0.3  # how much of what it heard in the sample a turn starts with: at 1 it wiped out a reader whose sample sounded unlike the turn
SILENCE = 1e-4  # a closed microphone, not a quiet room
SILENT_DB = -58.0  # cleaned sound quieter than this holds no speech
WORDS_PER_SEC = 0.5  # fewer words than this from clear speech: the recogniser did not take the sound in, so it is read again
AGAIN = 0.1  # with this much of the untouched sound added back: other voices stay 20 dB down, and the recogniser answers


def by_length(points, seconds: float) -> float:
    return float(np.interp(seconds, [p[0] for p in points], [p[1] for p in points]))


def as_float(pcm: bytes) -> np.ndarray:
    return np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0


def loudness(x: np.ndarray) -> float:
    return float(10 * np.log10(float((x.astype(np.float64) ** 2).mean()) + 1e-12)) if len(x) else -120.0


def active_seconds(x: np.ndarray) -> float:
    """Seconds that hold speech-loud sound."""
    n = len(x) // 320
    if not n:
        return 0.0
    p = 10 * np.log10((x[: n * 320].reshape(n, 320).astype(np.float64) ** 2).mean(1) + 1e-12)
    return float((p > max(SILENT_DB + 8, p.max() - 25)).sum()) * 0.02


# ---- the model ----------------------------------------------------------------------------------------------------------
def model_dirs() -> list[Path]:
    out = []
    if os.environ.get("VOICE_OWN_WORDS_MODEL_DIR"):
        out.append(Path(os.environ["VOICE_OWN_WORDS_MODEL_DIR"]))
    if os.environ.get("VOICE_MODEL_CACHE"):
        out.append(Path(os.environ["VOICE_MODEL_CACHE"]) / "own-words")
    return out


def find_model() -> Path | None:
    return next((d for d in model_dirs() if all((d / name).is_file() for name in FILES)), None)


class Model:
    """The two model files. One copy for the process; every turn has its own Stream."""

    def __init__(self, folder: Path | None = None, threads: int = THREADS):
        import onnxruntime as ort

        folder = folder or find_model()
        if not folder:
            raise FileNotFoundError("model files not found")
        for name, expected in FILES.items():
            if hashlib.sha256((folder / name).read_bytes()).hexdigest() != expected:
                raise ValueError("a model file is not the expected one")
        options = ort.SessionOptions()
        options.intra_op_num_threads, options.inter_op_num_threads = threads, 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")  # idle threads sleep
        load = lambda name: ort.InferenceSession(str(folder / name), options, providers=["CPUExecutionProvider"])
        self.enroll, self.chunk = load("enroll.onnx"), load("chunk_int8.onnx")
        self.state = tuple(i.shape for i in self.chunk.get_inputs() if i.name == "h")[0]
        self.used = self.chunk.get_providers()[0]  # what really runs it, said in the log at the start of a call

    def voice(self, sample: np.ndarray) -> dict:
        """What the model needs to know of the owner, from 3 seconds of their voice. The model also listens to those 3 seconds once, and
        every turn starts from what it remembers of them (h, c): from an empty memory it may take the first voice it hears for the owner."""
        n = int(SAMPLE_SECS * SR)
        if len(sample) < n:
            raise ValueError("the sample is too short")
        sample = np.asarray(sample[:n], np.float32)
        known = dict(zip(("enroll_n", "k", "v"), self.enroll.run(None, {"enroll": sample[None]})))
        empty = np.zeros(self.state, np.float32)
        first = Stream(self, {"known": known, "h": empty, "c": empty})
        first.push(sample)
        return {"known": known, "h": REMEMBER * first.h, "c": REMEMBER * first.c}

    def stream(self, voice: dict) -> "Stream":
        return Stream(self, voice)


class Stream:
    """Sound in, the owner's sound out, in order and at the same level, 24 ms behind. After VoxLock's core.py (Apache-2.0)."""

    ENV = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(NFFT) / NFFT)).astype(np.float32) ** 2

    def __init__(self, model: Model, voice: dict):
        self.model, self.voice, self.h, self.c = model, voice["known"], voice["h"], voice["c"]
        self.head = np.zeros(0, np.float32)
        self.buf = None
        self.ola, self.env = np.zeros(NFFT, np.float32), np.zeros(NFFT, np.float32)
        self.drop = PAD

    def push(self, x: np.ndarray, frames: int = 100) -> np.ndarray:
        x = np.asarray(x, np.float32)
        if self.buf is None:
            self.head = np.concatenate([self.head, x])
            if len(self.head) <= PAD:
                return np.zeros(0, np.float32)
            self.buf = np.concatenate([self.head[1 : PAD + 1][::-1], self.head])
        else:
            self.buf = np.concatenate([self.buf, x])
        out = [np.zeros(0, np.float32)]
        while len(self.buf) >= NFFT:
            k = min(frames, 1 + (len(self.buf) - NFFT) // HOP)
            piece = self.buf[: (k - 1) * HOP + NFFT]
            made, self.h, self.c = self.model.chunk.run(None, {"wav": piece[None], **self.voice, "h": self.h, "c": self.c})
            ola = np.concatenate([self.ola, np.zeros(k * HOP, np.float32)])
            env = np.concatenate([self.env, np.zeros(k * HOP, np.float32)])
            for j in range(k):
                ola[j * HOP : j * HOP + NFFT] += made[0, j]
                env[j * HOP : j * HOP + NFFT] += self.ENV
            done = k * HOP
            y = ola[:done] / np.where(env[:done] > 1e-11, env[:done], 1.0) * GAIN
            self.ola, self.env, self.buf = ola[done:], env[done:], self.buf[done:]
            cut = min(self.drop, len(y))
            self.drop -= cut
            out.append(y[cut:])
        return np.concatenate(out)


# ---- one turn -----------------------------------------------------------------------------------------------------------
class Turn:
    """The sound of one turn, from Listen to Done, and its cleaned copy. `feed` is called on the call's thread and everything else on
    OwnWords' own, so what they share (raw, waiting) is only ever added to at one end and taken from the other."""

    def __init__(self, stream, embed, print_: np.ndarray):
        self.stream, self.embed, self.print = stream, embed, print_
        self.raw = bytearray()
        self.n_in = 0
        self.waiting: deque[bytes] = deque()  # not cleaned yet
        self.clean = np.zeros(0, np.float32)
        self.pieces: list[np.ndarray] = []
        self.n_out = 0
        self.started = False  # the microphone has given any sound yet
        self.scores: dict[int, float] = {}  # check number -> how well the cleaned window matches the print

    def feed(self, pcm: bytes):
        self.raw += pcm
        self.waiting.append(pcm)
        self.n_in += len(pcm) // 2

    def pending(self) -> int:
        return sum(len(x) for x in list(self.waiting)) // 2

    def work(self):
        """Cleans what has arrived, and checks the voice in every window that is complete."""
        waiting = b"".join(self.waiting.popleft() for _ in range(len(self.waiting)))
        if waiting:
            x = as_float(waiting)
            if not self.started:
                # A closed microphone sends exact silence. It is not given to the model: it would forget the owner's voice over it.
                sound = np.flatnonzero(np.abs(x) > SILENCE)
                quiet = int(sound[0]) if len(sound) else len(x)
                self.started = bool(len(sound))
                self.add(np.zeros(quiet, np.float32))
                x = x[quiet:]
            if len(x):
                self.add(self.stream.push(x))
        while (len(self.scores) * STEP + WINDOW) * SR <= self.n_out:
            k = len(self.scores)
            self.scores[k] = self.match(self.cleaned(int(k * STEP * SR), int((k * STEP + WINDOW) * SR)))

    def add(self, made: np.ndarray):
        self.pieces.append(made)
        self.n_out += len(made)

    def cleaned(self, a: int, b: int) -> np.ndarray:
        if self.pieces:
            self.clean = np.concatenate([self.clean, *self.pieces])
            self.pieces = []
        y = self.clean[a:b]
        return np.concatenate([y, np.zeros(b - a - len(y), np.float32)]) if len(y) < b - a else y

    def untouched(self, a: int, b: int) -> np.ndarray:
        return as_float(bytes(self.raw[a * 2 : b * 2]))

    def match(self, x: np.ndarray) -> float:
        """UNHEARD where there is too little speech to say."""
        if active_seconds(x) < 0.25:
            return UNHEARD
        try:
            return float(self.embed(x) @ self.print)
        except ValueError:
            return UNHEARD

    def best(self, a: int, b: int, sound) -> float:
        """The best match with the print in this stretch."""
        w, s = int(WINDOW * SR), int(STEP * SR)
        if b - a <= w:
            return self.match(sound(a, b))
        found = [self.match(sound(b - w, b))]
        for k in range(-(-a // s), (b - w) // s + 1):
            found.append(self.scores[k] if sound == self.cleaned and k in self.scores else self.match(sound(k * s, k * s + w)))
        return max(found)

    def result(self, a: int, b: int) -> tuple[np.ndarray | None, str, dict]:
        """The sound to read for one stretch of speech, what it is ("clean", "raw", "nobody"), and the numbers behind that."""
        raw, clean = self.untouched(a, b), self.cleaned(a, b)
        kept = float(np.dot(clean, clean))
        fit = float(np.dot(raw, clean)) / kept if kept > 1e-9 else 0.0
        rest = raw - fit * clean
        same = loudness(raw) - loudness(rest)
        removed = loudness(raw) - loudness(clean)
        numbers = {"same": round(same, 1), "removed": round(removed, 1)}
        score = self.best(a, b, self.cleaned)
        numbers["score"] = round(score, 2)
        spoken = min(WINDOW, active_seconds(raw))
        owner, other = by_length(OWNER_AT, spoken), by_length(NOT_OWNER, spoken)
        if score >= owner:
            return (raw, "raw", numbers) if same >= SAME_DB else (clean, "clean", numbers)
        # Not clearly the owner. Did the model take the owner out? The untouched sound answers that.
        before = self.best(a, b, self.untouched)
        numbers["before"] = round(before, 2)
        muted = removed >= MUTED_DB or score == UNHEARD
        if before >= owner and (muted or score < other):
            return raw, "raw", {**numbers, "unsure": True}
        # Someone else: neither sound matches the print, or the model kept nothing at all and the untouched sound is not the owner either.
        if before != UNHEARD and (max(score, before) < other or (score == UNHEARD and removed >= GONE_DB)):
            return None, "nobody", numbers
        # In between, or too short to say: nothing is thrown away.
        return (raw, "raw", {**numbers, "unsure": True}) if muted else (clean, "clean", {**numbers, "unsure": True})


# ---- a call -------------------------------------------------------------------------------------------------------------
class OwnWords:
    """What the speech-to-text service talks to (stt_sidecar.py). Everything heavy runs on one thread of its own."""

    def __init__(self, model, embed, print_: np.ndarray, voice: dict, log=None, tell=None):
        self.model, self.embed, self.print, self.voice = model, embed, print_, voice
        self.log = log or (lambda event, **n: None)
        self.tell = tell  # async: tells the page
        self.turn: Turn | None = None
        self.turns: deque[Turn] = deque(maxlen=2)  # the last piece of a turn may still be read when the next one opens
        self.task: asyncio.Task | None = None
        self.pool = ThreadPoolExecutor(1, thread_name_prefix="own-words")
        self.failed = False
        self.heard = self.left_out = self.unread = 0  # pieces of the turn: the owner's, others', and the owner's without words

    def open(self, before: bytes = b""):
        """Listen. `before` is the sound just before it that belongs to the first words."""
        self.close()
        if self.voice is None:
            return  # the sample was deleted during the call
        self.failed = False
        self.heard = self.left_out = self.unread = 0
        self.turn = Turn(self.model.stream(self.voice), self.embed, self.print)
        self.turns.append(self.turn)
        if before:
            self.turn.feed(before)

    def close(self):
        self.turn = None

    def find(self, piece: bytes, padding: int) -> tuple[Turn, int, int] | None:
        """Which part of which turn this piece of sound is, found by the sound itself: however a piece was cut, it stays in step.
        `padding`: bytes of silence the speech-to-text service added at its end. None: it belongs to no turn, so it is not touched."""
        sound = piece[: len(piece) - padding]
        for turn in reversed(self.turns):
            at = turn.raw.rfind(sound) if sound else -1
            while at > 0 and at % 2:  # a sample is two bytes
                at = turn.raw.rfind(sound, 0, at + len(sound) - 1)
            if at >= 0:
                return turn, at // 2, (at + len(sound)) // 2
        return None

    def feed(self, pcm: bytes):
        if self.turn is None:
            return
        self.turn.feed(pcm)  # also after an error: the untouched sound must be whole
        if not self.failed and self.turn.pending() >= BLOCK * SR and (self.task is None or self.task.done()):
            self.task = asyncio.create_task(self._work(self.turn))

    async def _work(self, turn: Turn):
        try:
            await asyncio.get_running_loop().run_in_executor(self.pool, turn.work)
        except Exception as error:
            self._fail(error)

    def _fail(self, error: Exception):
        if not self.failed:
            self.failed = True
            self.log("own_words_error", kind=type(error).__name__)

    async def take(self, turn: Turn, a: int, b: int) -> tuple[np.ndarray | None, str, dict]:
        """The sound of one finished stretch of speech, samples a to b of the turn."""
        began = time.monotonic()

        def finish():
            turn.work()
            return turn.result(a, b)

        if not self.failed:
            try:
                work = asyncio.get_running_loop().run_in_executor(self.pool, finish)
                sound, kind, numbers = await asyncio.wait_for(work, WAIT_SECS)
                self.log("own_words", kind=kind, seconds=round((b - a) / SR, 1), waitMs=round((time.monotonic() - began) * 1000), **numbers)
                return sound, kind, numbers
            except Exception as error:  # also too slow
                self._fail(error)
        return turn.untouched(a, b), "raw", {"failed": True}

    async def report(self):
        """At the end of a turn the owner finished (not one they cancelled): what the page shows about it. Nothing heard at all counts."""
        if self.tell is None:
            return
        await self.tell({"type": "own_words", "heard": self.heard, "leftOut": self.left_out, "unread": self.unread, "failed": self.failed})

    def forget(self):
        """The sample was deleted: the turn in hand is read from the untouched sound, and nothing of the sample stays here."""
        self.failed, self.voice, self.print = True, None, None
        for turn in self.turns:
            turn.stream = turn.print = None

    def shut(self):
        self.close()
        self.pool.shutdown(wait=False, cancel_futures=True)


def as_pcm(x: np.ndarray) -> bytes:
    return (np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()


def readings(sound: np.ndarray, turn: "Turn", a: int, b: int):
    """The cleaned sound, then the ways to read it again when it gave no words."""
    untouched = turn.untouched(a, b)
    yield sound
    yield (1 - AGAIN) * sound + AGAIN * untouched
    yield untouched


def understood(text: str, sound: np.ndarray) -> bool:
    """Whether the words are at all enough for the speech in the sound. When not, the untouched sound is read instead."""
    seconds = active_seconds(sound)
    return bool(text.strip()) if seconds < 2 else len(text.split()) >= WORDS_PER_SEC * seconds


# ---- the owner's sample -------------------------------------------------------------------------------------------------
def pick_sample(x: np.ndarray, vad, embed, print_: np.ndarray) -> bytes:
    """The 3 seconds of the recording that hold the most speech and are most like the rest of it."""
    n, chunk = int(SAMPLE_SECS * SR), 512
    vad.reset()
    speech = np.array([vad(x[i * chunk : (i + 1) * chunk]) >= 0.5 for i in range(len(x) // chunk)], float)
    starts = range(0, max(1, len(x) - n + 1), SR // 2)
    share = [speech[a // chunk : (a + n) // chunk].mean() for a in starts]
    good = [a for a, s in zip(starts, share) if s >= max(share) - 0.08]
    a = max(good, key=lambda at: float(embed(x[at : at + n]) @ print_))
    return as_pcm(x[a : a + n])


_MODEL = None


def model() -> Model:
    """One model for the process, loaded the first time it is needed."""
    global _MODEL
    if _MODEL is None:
        _MODEL = Model()
    return _MODEL


class Switch:
    """"Only your words" of one call: on or off from the start as remembered, and changed while the call runs."""

    def __init__(self, stt, make, noise_aside, tell, microphone: str = ""):
        """`make(microphone)` reads the sample that was made on this microphone."""
        self.stt, self.make, self.noise_aside, self.tell = stt, make, noise_aside, tell
        self.microphone = microphone
        self.wanted = False
        self.own: OwnWords | None = None  # kept while switched off, so switching on again is immediate
        self.state = {"state": "off", "why": ""}
        self.lock = asyncio.Lock()

    async def set(self, on: bool):
        """A turn that is open keeps what it has: on counts from the next turn, off at once."""
        async with self.lock:
            self.wanted, why = on, ""
            if on and (self.own is None or self.own.voice is None):  # not made yet, or its sample was deleted or recorded again
                self.shut()
                self.own, why = await asyncio.to_thread(self.make, self.microphone)
            if on:
                self.stt.own = self.own
            else:
                self.stt.own_off()
            self.noise_aside()
            self.state = {"state": "on" if self.stt.own else "off", "why": why}

    async def change(self, on: bool):
        await self.set(on)
        await self.tell({"type": "own_words", **self.state})

    async def moved(self, microphone: str):
        """The sound comes from another microphone now: its own sample, or none until one is made there."""
        if microphone != self.microphone:
            self.microphone = microphone
            self.forget()
            if self.wanted:
                await self.change(True)

    def forget(self):
        """The sample was deleted or recorded again: this call keeps nothing of it."""
        if self.own is not None:
            self.own.forget()

    def shut(self):
        if self.own is not None:
            self.own.shut()


def available() -> bool:
    import own_voice

    return find_model() is not None and own_voice.find_model() is not None and own_voice.find_vad() is not None


def for_call(data: str, person: str, log, tell=None, microphone: str = "") -> tuple[OwnWords | None, str]:
    """The step for this call, or None and why not. Never raises: without it the call goes on with the untouched sound."""
    try:
        import own_voice

        prints = own_voice.Prints(data, microphone)
        print_, sample = prints.load(person), prints.sample(person)
        if print_ is None or sample is None:
            return None, "no_sample"
        if find_model() is None:
            return None, "no_model"
        made = model()
        words = OwnWords(made, own_voice.embedder(), print_, made.voice(as_float(sample)), log, tell)
        log("own_words_ready", provider=made.used, threads=THREADS)
        return words, ""
    except Exception as error:
        log("own_words_error", kind=type(error).__name__)
        return None, "error"
