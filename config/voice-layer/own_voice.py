"""Own voice only (item 350): the call answers only the enrolled person's voice and ignores people around them.

This only FILTERS NOISE. It is never proof of who is speaking, and it never makes a permission request easier to
approve: the fixed rules in rules.py and the tap on the page decide approvals exactly as they do with this off.
A voice the check does not match is turned into silence before turn detection, so it starts no turn, interrupts
nothing and is not transcribed.

Model: WeSpeaker ResNet34-LM (ONNX, 26.5 MB, 256 numbers per voice), code Apache-2.0, weights CC-BY-4.0
(Wespeaker, trained on VoxCeleb). See NOTICE-own-voice.md. It runs on the CPU with numpy and onnxruntime only.

What is kept: per signed-in person one small file, the voice print (256 numbers, the model's name, the date), in
`<data>/voiceprints/`, and beside it 3 seconds of the recording, which own_words.py needs (item 355). The rest of the
recording is held in memory while it is measured and never written. Nothing is uploaded, logged or committed; Delete removes both.

Everything here is switched off unless the page asks for `ownVoice = on` (options.json), and it fails open: if the
check cannot run, the call goes on without it and the page is told why.
"""

import hashlib
import json
import os
import time
from pathlib import Path

import numpy as np

SR = 16000
CHUNK = 512  # one voice-detection window, 32 ms
MODEL_FILE = "wespeaker_en_voxceleb_resnet34_LM.onnx"
MODEL_SHA256 = "ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b"
MODEL_NAME = "wespeaker-resnet34-LM"

# ---- the rules (measured in i350-own-voice-report.md) -------------------------------------------------------------
ENROL_MIN_SPEECH = 8.0  # seconds of speech needed for a print
ENROL_MAX_SPEECH = 30.0
ENROL_COHERENCE = 0.45  # every 3 s piece of the sample must match the rest at least this much (one person, no noise)
FIRST_CHECK = 0.9  # speech seconds held back before the first judgement of a turn
HANG = 0.35  # silence that ends a piece of speech
RECHECK = 0.8  # speech seconds between later judgements of a long turn
WINDOW = 2.5  # the latest seconds of speech each judgement looks at
FOLLOW = 8.0  # a short word is let through when the person's own voice was accepted this recently and it is not clearly someone else
# accept thresholds (cosine against the print) by seconds of speech: [(seconds, threshold)], linear in between
ACCEPT = [(0.3, 0.30), (0.8, 0.34), (1.5, 0.37), (3.0, 0.39)]
# below this the voice is clearly someone else, whatever came before
REJECT_BELOW = 0.20
# a turn already let through stays open until this many judgements in a row fall under (accept - OPEN_SLACK)
OPEN_SLACK = 0.12
CLOSE_AFTER = 2
# a voice that was turned away is let in again mid-turn only when it matches this much better (a person joining in)
REOPEN_EXTRA = 0.06


def accept_at(seconds: float) -> float:
    pts = ACCEPT
    if seconds <= pts[0][0]:
        return pts[0][1]
    for (a, ta), (b, tb) in zip(pts, pts[1:]):
        if seconds <= b:
            return ta + (tb - ta) * (seconds - a) / (b - a)
    return pts[-1][1]


# ---- features: Kaldi fbank in numpy (the same numbers as torchaudio.compliance.kaldi.fbank) --------------------------
_MEL = {}


def _mel_banks(n_fft=512, bins=80, low=20.0, high=SR / 2 - 400.0):
    key = (n_fft, bins)
    if key not in _MEL:
        mel = lambda f: 1127.0 * np.log(1.0 + f / 700.0)
        delta = (mel(high) - mel(low)) / (bins + 1)
        i = np.arange(bins)[:, None]
        left, center, right = mel(low) + i * delta, mel(low) + (i + 1) * delta, mel(low) + (i + 2) * delta
        m = mel(np.arange(n_fft // 2) * (SR / n_fft))[None, :]
        w = np.maximum(0.0, np.minimum((m - left) / (center - left), (right - m) / (right - center)))
        _MEL[key] = np.pad(w, ((0, 0), (0, 1))).astype(np.float32)  # the Nyquist bin carries nothing
    return _MEL[key]


_WINDOW = np.power(0.5 - 0.5 * np.cos(2 * np.pi * np.arange(400) / 399), 0.85).astype(np.float32)  # "povey"


def fbank(x: np.ndarray) -> np.ndarray:
    """x: float32 mono 16 kHz in -1..1. Returns (frames, 80), mean removed over the whole piece."""
    x = np.asarray(x, np.float32) * 32768.0
    n = (len(x) + 80) // 160
    if n < 1:
        return np.zeros((0, 80), np.float32)
    padded = np.pad(x, (120, 400 + n * 160), mode="symmetric") if len(x) > 1 else np.zeros(520 + n * 160, np.float32)
    idx = np.arange(400)[None, :] + (np.arange(n)[:, None] * 160)
    frames = padded[idx]  # first frame starts 120 samples before the signal: (160/2 - 400/2)
    frames = frames - frames.mean(axis=1, keepdims=True)
    frames = _preemphasis(frames)
    frames = frames * _WINDOW
    spec = np.abs(np.fft.rfft(frames, n=512, axis=1)) ** 2
    mel = spec.astype(np.float32) @ _mel_banks().T
    out = np.log(np.maximum(mel, np.float32(1.1920929e-07)))
    return (out - out.mean(axis=0, keepdims=True)).astype(np.float32)


def _preemphasis(frames: np.ndarray) -> np.ndarray:
    prev = np.concatenate([frames[:, :1], frames[:, :-1]], axis=1)  # the first sample is its own predecessor
    return frames - 0.97 * prev


# ---- the models -----------------------------------------------------------------------------------------------------
def model_dirs() -> list[Path]:
    out = []
    if os.environ.get("VOICE_OWN_VOICE_MODEL_DIR"):
        out.append(Path(os.environ["VOICE_OWN_VOICE_MODEL_DIR"]))
    if os.environ.get("VOICE_MODEL_CACHE"):
        out.append(Path(os.environ["VOICE_MODEL_CACHE"]) / "own-voice")
    return out


def find_model() -> Path | None:
    for d in model_dirs():
        if (d / MODEL_FILE).is_file():
            return d / MODEL_FILE
    return None


def find_vad() -> Path | None:
    if os.environ.get("VOICE_OWN_VOICE_VAD"):
        return Path(os.environ["VOICE_OWN_VOICE_VAD"])
    try:
        import pipecat.audio.vad as pv

        p = Path(pv.__file__).parent / "data" / "silero_vad.onnx"
        return p if p.is_file() else None
    except Exception:
        return None


def _session(path: Path):
    import onnxruntime as ort

    o = ort.SessionOptions()
    o.intra_op_num_threads = o.inter_op_num_threads = 1  # a call must not be slowed by this
    return ort.InferenceSession(str(path), o, providers=["CPUExecutionProvider"])


class Embedder:
    """Seconds of speech in, a unit-length 256-number voice out."""

    def __init__(self, path: Path | None = None):
        path = path or find_model()
        if not path:
            raise FileNotFoundError("model file not found")
        if hashlib.sha256(path.read_bytes()).hexdigest() != MODEL_SHA256:
            raise ValueError("model file is not the expected one")
        self.session = _session(path)

    def __call__(self, x: np.ndarray) -> np.ndarray:
        ft = fbank(x)
        if len(ft) < 20:
            raise ValueError("too short")
        e = self.session.run(None, {"feats": ft[None]})[0].reshape(-1).astype(np.float64)
        return e / np.linalg.norm(e)


class Vad:
    """Silero voice detection, a private copy of the model state (one per call)."""

    def __init__(self, path: Path | None = None):
        path = path or find_vad()
        if not path:
            raise FileNotFoundError("voice detection model not found")
        self.session = _session(path)
        self.reset()

    def reset(self):
        self.state = np.zeros((2, 1, 128), np.float32)
        self.context = np.zeros((1, 64), np.float32)

    def __call__(self, chunk: np.ndarray) -> float:
        x = np.concatenate([self.context, chunk.astype(np.float32)[None]], axis=1)
        out, self.state = self.session.run(None, {"input": x, "state": self.state, "sr": np.array(SR, np.int64)})
        self.context = x[:, -64:]
        return float(out[0][0])


def as_float(pcm: bytes) -> np.ndarray:
    return np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0


# ---- the print --------------------------------------------------------------------------------------------------------
class Prints:
    """One print and one sample per person and microphone: a sample made on one microphone fits another badly (item 355)."""

    def __init__(self, data: str | Path, microphone: str = ""):
        self.dir = Path(data) / "voiceprints"
        self.microphone = microphone

    def name(self, person: str) -> str:
        return hashlib.sha256(("own-voice:" + person).encode()).hexdigest()[:32]

    def file(self, person: str) -> Path:
        return self.dir / (self.name(person) + (f"-{self.microphone}" if self.microphone else "") + ".json")

    def load(self, person: str) -> np.ndarray | None:
        try:
            d = json.loads(self.file(person).read_text(encoding="utf-8"))
            v = np.array(d["print"], np.float64)
            return v / np.linalg.norm(v) if d.get("model") == MODEL_NAME and v.shape == (256,) else None
        except (OSError, ValueError, KeyError):
            return None

    def info(self, person: str) -> dict | None:
        try:
            d = json.loads(self.file(person).read_text(encoding="utf-8"))
            return {"createdAt": d.get("createdAt"), "seconds": d.get("seconds"), "quality": d.get("quality")}
        except (OSError, ValueError):
            return None

    def save(self, person: str, v: np.ndarray, seconds: float, quality: float):
        self.dir.mkdir(parents=True, exist_ok=True)
        path = self.file(person)
        temp = path.with_suffix(".tmp")
        temp.write_text(json.dumps({"v": 1, "model": MODEL_NAME, "createdAt": time.strftime("%Y-%m-%d"), "seconds": round(seconds, 1),
                                    "quality": round(float(quality), 3), "print": [round(float(a), 6) for a in v]}), encoding="utf-8")
        os.replace(temp, path)

    def sample_file(self, person: str) -> Path:
        return self.file(person).with_suffix(".sample")

    def save_sample(self, person: str, pcm: bytes | None):
        """The 3 seconds own_words.py needs (16 kHz 16-bit), beside the print. None: none could be taken, so an older one goes."""
        path = self.sample_file(person)
        if pcm is None:
            path.unlink(missing_ok=True)
            return
        self.dir.mkdir(parents=True, exist_ok=True)
        temp = path.with_suffix(".sample-tmp")
        temp.write_bytes(pcm)
        os.replace(temp, path)

    def sample(self, person: str) -> bytes | None:
        try:
            pcm = self.sample_file(person).read_bytes()
            return pcm if len(pcm) >= 3 * SR * 2 else None
        except OSError:
            return None

    def delete(self, person: str) -> bool:
        """Everything of this person, for every microphone. The sound goes first: it never outlives the print."""
        files = sorted(self.dir.glob(self.name(person) + "*"), key=lambda f: f.suffix == ".json")
        for file in files:
            file.unlink(missing_ok=True)
        return bool(files)

    def newest(self, person: str) -> dict | None:
        """What is said about the last complete sample, whichever microphone it was made on."""
        found = [f for f in self.dir.glob(self.name(person) + "*.json") if f.with_suffix(".sample").exists()]
        for file in sorted(found, key=lambda f: f.stat().st_mtime, reverse=True):
            info = Prints(self.dir.parent, file.stem[33:]).info(person)
            if info:
                return info
        return None


def speech_only(vad: Vad, x: np.ndarray) -> np.ndarray:
    """The parts of a recording that are speech (with 100 ms around them)."""
    vad.reset()
    n = len(x) // CHUNK
    flags = np.array([vad(x[i * CHUNK:(i + 1) * CHUNK]) >= 0.5 for i in range(n)], bool)
    keep = flags.copy()
    for i in np.flatnonzero(flags):
        keep[max(0, i - 3):i + 4] = True
    return np.concatenate([x[i * CHUNK:(i + 1) * CHUNK] for i in range(n) if keep[i]]) if keep.any() else np.zeros(0, np.float32)


def enroll(embed: Embedder, vad: Vad, pcm: bytes) -> dict:
    """pcm: 16 kHz mono 16-bit little-endian. Returns the print and how good the sample was, or why it is not enough.
    Nothing is written here."""
    x = as_float(pcm[: SR * 2 * 120])
    if len(x) < SR * 3:
        return {"ok": False, "reason": "too_short", "seconds": round(len(x) / SR, 1)}
    if float(np.abs(x).max()) < 0.01:
        return {"ok": False, "reason": "too_quiet", "seconds": 0.0}
    speech = speech_only(vad, x)[: int(ENROL_MAX_SPEECH * SR)]
    seconds = len(speech) / SR
    if seconds < ENROL_MIN_SPEECH:
        return {"ok": False, "reason": "not_enough_speech", "seconds": round(seconds, 1)}
    win, hop = 3 * SR, int(1.5 * SR)
    vs = [embed(speech[a:a + win]) for a in range(0, len(speech) - win + 1, hop)]
    mean = np.mean(vs, axis=0)
    mean /= np.linalg.norm(mean)
    quality = min(float(v @ mean) for v in vs)
    if quality < ENROL_COHERENCE:
        return {"ok": False, "reason": "not_one_voice", "seconds": round(seconds, 1), "quality": round(quality, 2)}
    return {"ok": True, "seconds": round(seconds, 1), "quality": round(quality, 2), "print": mean}


# ---- the gate ---------------------------------------------------------------------------------------------------------
IDLE, HOLD, OPEN, CLOSED = "idle", "hold", "open", "closed"


class Gate:
    """Stream in, stream out, 16 kHz 16-bit mono. Speech that matches the print goes through (the first
    FIRST_CHECK seconds of a turn are held back, then caught up at once); speech that does not becomes silence.
    Nothing is held in quiet, so a quiet room adds no delay. `feed` returns the audio to pass on, in order."""

    def __init__(self, embed: Embedder, vad: Vad, print_: np.ndarray, log=None):
        self.embed, self.vad, self.print = embed, vad, print_
        self.log = log or (lambda event, **n: None)
        self.state = IDLE
        self.pend = np.zeros(0, np.float32)  # input not yet seen by the voice detection
        self.history = np.zeros(0, np.float32)  # the last seconds of input, for judging
        self.hist_start = 0  # sample index of history[0]
        self.pos = 0  # samples seen by voice detection
        self.run_speech = 0
        self.run_quiet = 0
        self.seg_start = 0
        self.speech_chunks = 0
        self.held: list[bytes] = []
        self.last_owner = -1e9  # sample position when the person's voice was last let through
        self.low = 0
        self.next_check = 0.0
        self.total_in = 0
        self.stats = {"let_through": 0, "silenced": 0, "unsure": 0, "judgements": 0, "judge_ms": 0.0, "judge_ms_max": 0.0}
        self.events: list[dict] = []

    # -- helpers
    def secs(self, n: int) -> float:
        return n / SR

    def window(self) -> np.ndarray:
        """The latest WINDOW seconds of this piece of speech (it includes the quiet gaps inside it)."""
        a = max(self.seg_start, self.pos - int(WINDOW * SR))
        return self.history[a - self.hist_start:self.pos - self.hist_start]

    def judge(self, seconds: float) -> tuple[float, float]:
        t0 = time.perf_counter()
        score = float(self.embed(self.window()) @ self.print)
        ms = (time.perf_counter() - t0) * 1000
        s = self.stats
        s["judgements"] += 1
        s["judge_ms"] += ms
        s["judge_ms_max"] = max(s["judge_ms_max"], ms)
        return score, accept_at(seconds)

    # -- main entry
    def feed(self, pcm: bytes) -> list[bytes]:
        out: list[bytes] = []
        x = as_float(pcm)
        self.total_in += len(x)
        self.history = np.concatenate([self.history, x])
        self.pend = np.concatenate([self.pend, x])
        while len(self.pend) >= CHUNK:
            chunk, self.pend = self.pend[:CHUNK], self.pend[CHUNK:]
            self.step(chunk, out)
        # keep 12 s of history
        keep = SR * 12
        if len(self.history) > keep + SR:
            drop = len(self.history) - keep
            self.history, self.hist_start = self.history[drop:], self.hist_start + drop
        if self.state == IDLE:
            out.append(pcm)
        elif self.state == HOLD:
            self.held.append(pcm)
        elif self.state == OPEN:
            out.append(pcm)
        else:
            out.append(bytes(len(pcm)))
        return out

    def step(self, chunk: np.ndarray, out: list[bytes]):
        speech = self.vad(chunk) >= 0.5
        self.pos += CHUNK
        self.run_speech = self.run_speech + 1 if speech else 0
        self.run_quiet = 0 if speech else self.run_quiet + 1
        if self.state == IDLE:
            if self.run_speech >= 2:
                self.state, self.seg_start = HOLD, max(self.hist_start, self.pos - (self.run_speech + 3) * CHUNK)
                self.speech_chunks, self.low, self.next_check = self.run_speech, 0, FIRST_CHECK
        else:
            if speech:
                self.speech_chunks += 1
            if self.secs(self.run_quiet * CHUNK) >= HANG:
                self.end_of_speech(out)
                return
            s = self.secs(self.speech_chunks * CHUNK)
            if s >= self.next_check:
                self.recheck(s, out)

    def let_through(self, out: list[bytes]):
        out.extend(self.held)
        self.held = []
        self.state = OPEN
        self.last_owner = self.pos
        self.stats["let_through"] += 1

    def silence(self, out: list[bytes], count: bool = True):
        out.extend(bytes(len(b)) for b in self.held)
        self.held = []
        self.state = CLOSED
        if count:
            self.stats["silenced"] += 1

    def recheck(self, s: float, out: list[bytes]):
        score, thr = self.judge(s)
        if self.state == HOLD:
            if score >= thr:
                self.let_through(out)
                self.next_check = s + RECHECK
            elif s >= 2.0 or score < REJECT_BELOW:
                self.silence(out)
                self.next_check = s + RECHECK
                self.note("ignored", score, s)
            else:
                self.next_check = s + 0.4  # unsure: listen a little more
        elif self.state == OPEN:
            self.low = self.low + 1 if score < thr - OPEN_SLACK else 0
            if self.low >= CLOSE_AFTER:
                self.state, self.low = CLOSED, 0
                self.stats["silenced"] += 1
                self.note("ignored", score, s)
            self.next_check = s + RECHECK
        elif self.state == CLOSED:
            if score >= thr + REOPEN_EXTRA:
                self.state, self.last_owner, self.low = OPEN, self.pos, 0
                self.stats["let_through"] += 1
            self.next_check = s + RECHECK

    def end_of_speech(self, out: list[bytes]):
        s = self.secs(self.speech_chunks * CHUNK)
        if self.state == HOLD:
            # A turn too short to judge twice: a short word.
            score, thr = self.judge(s)
            followed = self.secs(self.pos - self.last_owner) <= FOLLOW
            if score >= thr or (followed and score >= REJECT_BELOW + 0.05 and score >= thr - 0.08):
                self.let_through(out)
            else:
                self.silence(out)
                if score >= thr - 0.12:
                    self.stats["unsure"] += 1
                    self.note("unsure", score, s)
                else:
                    self.note("ignored", score, s)
        self.state, self.held, self.low = IDLE, [], 0
        self.run_speech = 0
        self.run_quiet = 0
        self.speech_chunks = 0

    def note(self, kind: str, score: float, seconds: float):
        # Numbers only: never the sound, never words.
        self.events.append({"kind": kind, "score": round(score, 2), "seconds": round(seconds, 1)})
        self.log("own_voice_" + kind, score=round(score, 2), seconds=round(seconds, 1))

    def finish(self) -> list[bytes]:
        """The call ends or the check is switched off: nothing held back is lost."""
        held, self.held = self.held, []
        self.state = IDLE
        return held


# ---- joined into the call (bot.py) ------------------------------------------------------------------------------------
def person_key(raw: str | None) -> str:
    raw = (raw or "").strip().lower()
    return raw if raw and all(c in "0123456789abcdef" for c in raw) and len(raw) <= 64 else "default"


def microphone_key(raw) -> str:
    """The page's hash of the browser and the microphone; '' where it could not tell."""
    raw = raw.strip().lower() if isinstance(raw, str) else ""
    return raw if len(raw) == 32 and all(c in "0123456789abcdef" for c in raw) else ""


def status(data: str, person: str, ready_hint: bool = True) -> dict:
    import own_words

    info = Prints(data).newest(person)
    return {"available": own_words.available(), "enrolled": info is not None, **(info or {}),
            "model": MODEL_NAME, "needSeconds": ENROL_MIN_SPEECH}


_EMBEDDER = None


def embedder() -> Embedder:
    """One model for the process (26 MB), loaded the first time it is needed."""
    global _EMBEDDER
    if _EMBEDDER is None:
        _EMBEDDER = Embedder()
    return _EMBEDDER


def stage(choice: dict, data: str, person: str, log, aside=None):
    """The Pipecat stage for this call, or None when the check was not asked for. Never raises: when the check cannot
    run, the stage only tells the page why and lets all sound through (fail open). `aside` says when the owner's press is the
    turn: the check then steps aside, because it would silence the owner while others talk; own_words.py takes the voices apart."""
    if choice.get("ownVoice") != "on":
        return None
    try:
        v = Prints(data).load(person)
        if v is None:
            return OwnVoiceStage(None, log, "no_print")
        return OwnVoiceStage(Gate(embedder(), Vad(), v, log), log, aside=aside)
    except Exception as error:
        log("own_voice_error", kind=type(error).__name__)
        return OwnVoiceStage(None, log, "error")


def take_sample(pcm: bytes) -> dict:
    """The print, and the 3 seconds own_words.py works from."""
    result = enroll(embedder(), Vad(), pcm)
    if result["ok"]:
        import own_words

        result["sample"] = own_words.pick_sample(as_float(pcm), Vad(), embedder(), result["print"])
    return result


def add_routes(app, data: str, check_origin, cors, log, changed=None):
    """The page's three calls: what is set up, record a sample, delete the print. One print per signed-in person and microphone."""
    import asyncio

    from fastapi import HTTPException, Request
    from fastapi.responses import JSONResponse

    def who(request: Request) -> str:
        return person_key(request.headers.get("x-voice-person"))

    @app.options("/orca-voice/api/own-voice")
    @app.options("/orca-voice/api/own-voice/enroll")
    @app.options("/orca-voice/api/own-voice/delete")
    async def own_preflight(request: Request):
        check_origin(request)
        return JSONResponse({}, headers=cors(request))

    @app.get("/orca-voice/api/own-voice")
    async def own_status(request: Request):
        check_origin(request)
        return JSONResponse(status(data, who(request)), headers=cors(request))

    @app.post("/orca-voice/api/own-voice/enroll")
    async def own_enroll(request: Request):
        check_origin(request)
        if not (request.headers.get("content-type") or "").startswith("application/octet-stream"):
            raise HTTPException(415, "raw sound only")
        pcm = await request.body()
        if len(pcm) > SR * 2 * 60:
            raise HTTPException(413, "too long")
        try:
            result = await asyncio.to_thread(take_sample, pcm)
        except Exception as error:
            log("own_voice_enrol_error", kind=type(error).__name__)
            return JSONResponse({"ok": False, "reason": "service"}, headers=cors(request))
        finally:
            del pcm  # the recording is not kept, only the 3 seconds in the result
        if result["ok"]:
            sample = result.pop("sample")
            prints = Prints(data, microphone_key(request.headers.get("x-voice-microphone")))
            prints.save(who(request), result.pop("print"), result["seconds"], result["quality"])
            prints.save_sample(who(request), sample)
            if changed:
                changed(who(request))  # a running call takes the new one when the page switches it on
            log("own_voice_enrolled", seconds=result["seconds"], quality=result["quality"])
        return JSONResponse(result, headers=cors(request))

    @app.post("/orca-voice/api/own-voice/delete")
    async def own_delete(request: Request):
        check_origin(request)
        Prints(data).delete(who(request))
        if changed:
            changed(who(request))  # a call that is running lets go of it too
        return JSONResponse({"ok": True}, headers=cors(request))


_STAGE = None


def OwnVoiceStage(gate, log, why: str = "", aside=None):
    """The Pipecat stage (made on first use, so this file can be read and tested without Pipecat)."""
    global _STAGE
    if _STAGE is None:
        _STAGE = _make_stage_class()
    return _STAGE(gate, log, why, aside)


def _make_stage_class():
    from pipecat.processors.frame_processor import FrameProcessor

    class _Stage(FrameProcessor):
        """Sits straight after the microphone. Let-through sound is unchanged; other voices become silence."""

        def __init__(self, gate, log, why: str = "", aside=None, **kwargs):
            super().__init__(**kwargs)
            self.gate, self.log, self.why = gate, log, why
            self.off = gate is None
            self.aside = aside or (lambda: False)
            self.reported = 0

        async def process_frame(self, frame, direction):
            from pipecat.frames.frames import EndFrame, CancelFrame, InputAudioRawFrame
            from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame

            await super().process_frame(frame, direction)
            if isinstance(frame, InputAudioRawFrame) and not self.off:
                if frame.sample_rate != SR or frame.num_channels != 1:
                    self.off = True  # not a sound this check was made for: fail open
                    await self.say("off", "audio_format")
                else:
                    try:
                        if self.aside():
                            for audio in self.gate.finish():
                                await self.push_frame(InputAudioRawFrame(audio=audio, sample_rate=SR, num_channels=1), direction)
                            await self.push_frame(frame, direction)
                            return
                        for audio in self.gate.feed(frame.audio):
                            await self.push_frame(InputAudioRawFrame(audio=audio, sample_rate=SR, num_channels=1), direction)
                        await self.report()
                        return
                    except Exception as error:
                        self.off = True
                        self.log("own_voice_error", kind=type(error).__name__)
                        for audio in self.gate.finish():
                            await self.push_frame(InputAudioRawFrame(audio=audio, sample_rate=SR, num_channels=1), direction)
                        await self.say("off", "error")
                        await self.push_frame(frame, direction)
                        return
            if isinstance(frame, (EndFrame, CancelFrame)) and not self.off:
                for audio in self.gate.finish():
                    await self.push_frame(InputAudioRawFrame(audio=audio, sample_rate=SR, num_channels=1), direction)
            await self.push_frame(frame, direction)
            if type(frame).__name__ == "StartFrame":
                # The page is told at once whether the check is running, and if not, why.
                await (self.say("off", self.why or "error") if self.off else self.say("on"))

        async def say(self, state: str, why: str = ""):
            from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame

            await self.push_frame(RTVIServerMessageFrame(data={"type": "own_voice", "state": state, "why": why}))

        async def report(self):
            """Tells the page how many pieces of speech were ignored or doubtful, so a quiet call is explained."""
            g = self.gate
            total = g.stats["silenced"] + g.stats["let_through"]
            if total != self.reported:
                self.reported = total
                from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame

                await self.push_frame(RTVIServerMessageFrame(data={
                    "type": "own_voice", "state": "on", "ignored": g.stats["silenced"], "unsure": g.stats["unsure"],
                    "heard": g.stats["let_through"], "last": g.events[-1] if g.events else None}))

    return _Stage
