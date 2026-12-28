# Only your words, the voice print: model credit and files

The check in `own_voice.py` uses one speaker model.

- Model: WeSpeaker ResNet34-LM, ONNX, 26,530,589 bytes. SHA-256 `ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b` (the program refuses any other file).
- Made by the WeSpeaker project (wenet-e2e/wespeaker). Code: Apache License 2.0. Weights: Creative Commons Attribution 4.0 International (CC-BY-4.0), trained on VoxCeleb. Credit: "WeSpeaker ResNet34-LM, WeSpeaker project, CC BY 4.0".
- Packaged as ONNX by the sherpa-onnx project (k2-fsa, Apache-2.0): release `speaker-recongition-models`, file `wespeaker_en_voxceleb_resnet34_LM.onnx`. Download needs no account and no accepted terms.
- Where it goes: `<modelCache>/own-voice/wespeaker_en_voxceleb_resnet34_LM.onnx` (or the folder named by `VOICE_OWN_VOICE_MODEL_DIR`). Without it the setting does not appear on the page.
- The voice detection model it also uses (Silero VAD, MIT) is the one Pipecat already ships.

Open point for the company: the WeSpeaker documentation says VoxCeleb models follow VoxCeleb's licence (CC BY 4.0). VoxCeleb's own site did not state its terms in a form that could be checked here, so someone should confirm once that company use is fine.
