"""Item 357, part 4: Kokoro on the PC's graphics card, with the processor as the way back. The same voice, only made sooner.

VOICE_CARD_PACKAGES names a folder with nothing but the CUDA build of ONNX Runtime and its libraries (onnxruntime\\, nvidia\\). prepare() must run
before anything imports onnxruntime. Without the folder, the card, or enough free memory on it, the processor speaks as before.
"""

import os
import sys
import threading
import time

PACKAGES = os.environ.get("VOICE_CARD_PACKAGES", "")
CARD_MEMORY = 1600 * 1024 * 1024   # the most Kokoro may take of the card
WARM = ("Hello.", "One moment, I am looking at it now.", "The report covers the plot, the cost and the number of homes that fit on it.")
_held: dict = {}                   # "cpu" / "card" -> Kokoro
_lock = threading.Lock()
_state = {"card": "off", "why": ""}


def prepare() -> bool:
    if not PACKAGES or not os.path.isdir(os.path.join(PACKAGES, "onnxruntime")):
        return False
    if "onnxruntime" not in sys.modules:
        sys.path.insert(0, PACKAGES)
    return True


def _make(folder: str, where: str):
    import onnxruntime as ort
    from kokoro_onnx import Kokoro

    options = ort.SessionOptions()
    options.log_severity_level = 3
    providers = ["CPUExecutionProvider"]
    if where == "card":
        ort.preload_dlls()
        # "DEFAULT" below warns of a fall-back for every layer, yet it was the fastest for sentences not made before, and every answer is new.
        ort.set_default_logger_severity(3)
        providers = [("CUDAExecutionProvider", {"arena_extend_strategy": "kNextPowerOfTwo", "cudnn_conv_algo_search": "DEFAULT",
                                                "gpu_mem_limit": CARD_MEMORY}), "CPUExecutionProvider"]
    session = ort.InferenceSession(os.path.join(folder, "kokoro-v1.0.onnx"), sess_options=options, providers=providers)
    if where == "card" and "CUDAExecutionProvider" not in session.get_providers():
        raise RuntimeError("the card was not taken")
    return Kokoro.from_session(session, os.path.join(folder, "voices-v1.0.bin"))


def processor(folder: str):
    with _lock:
        if "cpu" not in _held:
            _held["cpu"] = _make(folder, "cpu")
        return _held["cpu"]


def start(folder: str, voice: str = "af_heart", log=lambda event, **numbers: None):
    """Loads and warms the card in the background; it stays loaded. Calls use the processor until it is ready."""
    if not PACKAGES or _state["card"] in ("loading", "ready"):
        return
    _state["card"] = "loading"

    def work():
        began = time.monotonic()
        try:
            made = _make(folder, "card")
            for text in WARM:
                made.create(text, voice=voice)
            _held["card"], _state["card"] = made, "ready"
            log("card_ready", ms=round((time.monotonic() - began) * 1000))
        except Exception as error:
            lost(error, log)

    threading.Thread(target=work, daemon=True, name="voice-card").start()


def lost(error, log=lambda event, **numbers: None):
    _held.pop("card", None)
    _state.update(card="lost", why=type(error).__name__)
    log("card_not_used", kind=type(error).__name__)


def state() -> str:
    """"off", "loading", "ready" or "lost"."""
    return _state["card"]


BACKEND = os.environ.get("VOICE_TTS_BACKEND", "auto")   # trials: "cpu" or "card" fixes the choice
_speed: dict = {"cpu": None, "card": None}   # recent seconds per 10 characters of what each made
_asked = 0
CARD_BETTER = 0.85   # the card goes first only when it was this much faster per piece lately (measured 29 Dec: processor 0.14-0.2 s, card 0.3-0.4 s, also with the PC full)
TRY_OTHER = 6        # one later piece in this many goes to the one that is not in front, so that both stay measured


_used = {"at": 0.0}   # when the card last made something
KICK_IDLE_SECS = 4.0   # a kick only if the card has been idle this long


def kick(voice: str = "af_heart") -> None:
    """A tiny silent piece on the card, so that it is awake when the first real piece comes (trials: VOICE_TTS_KICK)."""
    made = _held.get("card")
    if made is None or time.monotonic() - _used["at"] < KICK_IDLE_SECS:
        return
    _used["at"] = time.monotonic()

    def work():
        try:
            made.create("Okay.", voice=voice)
        except Exception:
            pass

    threading.Thread(target=work, daemon=True, name="voice-card-kick").start()


def record(where: str, secs: float, chars: int) -> None:
    _used["at"] = time.monotonic()
    per = secs * 10 / max(chars, 10)
    old = _speed.get(where)
    _speed[where] = per if old is None else 0.6 * old + 0.4 * per


def best(folder: str, first: bool = False):
    """(model, "card" or "cpu"): the processor, unless the card is warm and was clearly faster lately. The first piece of an answer always goes to
    the one in front; some later pieces (made ahead of the sound) go to the other, so that the choice follows the load of the computer."""
    global _asked
    made = _held.get("card")
    if made is None or BACKEND == "cpu":
        return processor(folder), "cpu"
    if BACKEND == "card":
        return made, "card"
    cpu, card = _speed["cpu"], _speed["card"]
    front = "card" if cpu is not None and card is not None and card < cpu * CARD_BETTER else "cpu"
    _asked += 1
    if not first and (cpu is None or card is None or _asked % TRY_OTHER == 0):
        front = "cpu" if front == "card" else "card"
    return (made, "card") if front == "card" else (processor(folder), "cpu")


def priority(high: bool) -> bool:
    """This process before the PC's other work while a call is open, and back to normal afterwards. Windows only."""
    if os.name != "nt":
        return False
    import ctypes
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.SetPriorityClass.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    return bool(kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x80 if high else 0x20))
