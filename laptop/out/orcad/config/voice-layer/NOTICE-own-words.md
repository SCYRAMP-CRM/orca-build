# Only the owner's words: the model and where it comes from

- **VoxLock** 1.4.0, by Arbaz Siddiqui. Takes one person's voice out of a sound with several people in it, from a 3 second sample of that person.
  27 million parameters, a causal band-split network fine-tuned from the REAL-TSE challenge baseline (WeSep).
- Licence: Apache-2.0 (code and model files). `Stream` in `own_words.py` follows VoxLock's `core.py`; changed: no download code, fixed files.
- Source: https://huggingface.co/arbazsiddiqui/voxlock , revision `2413b292bc2c337bfc19a9802aaf3e011e68e9c4`, folder `onnx/v2`. No account, no accepted terms.
- Files (not in git), in `<modelCache>/own-words/`. The service refuses a file with another SHA-256:

| file | bytes | SHA-256 |
|---|---|---|
| `enroll.onnx` | 21,023,799 | `81f305c9b7a32f13d1401f53bb4c6301826a607c9e807e60912f36ef1b9fae29` |
| `chunk_int8.onnx` | 56,560,589 | `c50ffdc8d723fd4f91cb08889f3d0143491f95967b705f35c444a0b4afe88172` |

- By its own page it was trained on LibriSpeech (CC BY 4.0) and the AMI meeting corpus (CC BY 4.0), among others.
- The check of whose voice it is uses the model of `NOTICE-own-voice.md`.
