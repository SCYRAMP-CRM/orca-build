# Voice for chats

The talk button in a chat opens a WebRTC call to this service. It runs on the computer that serves the
app, listens on loopback only, and is started and stopped by the Dev connector
(`config/scripts/browser-crm-gate/dev-connector.mjs --voice-config <voice.json>`), which serves it under
`/orca-voice/` behind the CRM sign-in, to the owner only. Starting a call starts the service; it stops after
30 minutes without one, or when the connector stops.

The page is the bridge to the chat (`src/renderer/src/components/chat-voice`): it reports the chat's state
over the call's data channel and carries out what the voice asks for with your own session.

- `bot.py` the call: Pipecat WebRTC, noise filter, voice and turn detection, speech to text, voice.
- `brain.py`, `rules.py` what is said unasked, and the fixed yes/no rules for permission requests.
- `haiku_adapter.mjs`, `codex_adapter.mjs` the reply model on the signed-in subscription. No API keys.
- `stt_router.mjs`, `engines.mjs` Parakeet Unified or Nemotron through transcribe.cpp.
- `runner.mjs` starts all of it and ends only what it started.

## Setting up a computer

Make a Python 3.12 environment with `requirements.lock.txt` and a Pipecat source checkout, then write a
`voice.json` outside the source tree:

```json
{
  "python": "<venv>/Scripts/python.exe",
  "dataDir": "<private folder for calls and logs>",
  "modelCache": "<folder holding hf/ and home/ model caches>",
  "kokoroDir": "<folder holding kokoro-v1.0.onnx and voices-v1.0.bin>",
  "speechCache": "<folder holding node/node_modules/transcribe-cpp and models/*.gguf>",
  "extraPackages": "<site-packages with Whisper, Piper and the other engines, optional>",
  "whisperModels": { "whisper-base-en": "<folder>" }
}
```

Calls are kept as `<dataDir>/calls/<hash>.json` with their words. Logs hold times and counts only.

## Checks

`python -B -m unittest test_voice_rules` in this folder. `runner.mjs --mock-speech` runs a call without
models: `POST /test/say {"text": "..."}` stands in for speech, and is not reachable through the connector.

## Claude replies on the CRM subscription (item 344)

The reply connector never uses this computer's own Claude login. Two ways, one at a time:
- `haiku_adapter.mjs` (connector version): the Dev connector's voice route borrows the lease for the signed-in person and writes the token to the runner's input as one JSON line (`{"claudeToken": ..., "message": ...}`); the adapter puts it in the environment of each `claude -p` it starts.
- `build_claude_adapter.mjs` (`runner.mjs --claude-from-orca --orca-user-data <dir>`): the Orca server on this computer holds the lease (voiceClaude.* methods on its local socket, `src/main/claude-subscriptions/voice-claude-talks.ts`) and starts the Claude process itself. The runner holds no token and only reads words. A talk ends when the call ends (20 s), when the runner stops asking (60 s), when the CRM stops the person, or when the CRM sign-in ends.

## Chat bridge (item 344)

With `"orcaUserData": "<the Orca server's data folder>"` in `voice.json` (or `--orca-user-data` on `runner.mjs`), the runner starts
`chat_bridge.mjs`: it reads the chats a talk may go to and the chat the talk is in, and carries out send, stop, allow and answer, through the
server's local socket (as the `orca` command line does), for as long as a talk lasts and with no page. `GET /orca-voice/status` then says
`"bridge": "pc"`; a client that starts a talk with `requestData.bridge = "pc"` gets this, and exactly one side acts: the page then only follows
(`follow` messages) and its own `state` / `result` messages are ignored. Without `orcaUserData` the page is the bridge, as in item 189.

- Reading: the current chat once a second, the chat list every 5 seconds, only while a talk is open; an abandoned talk is closed after 15 s.
- Writes use the chat's own fence and payload fingerprint, read fresh just before; a command id is carried out once (a repeat gets the first answer;
  a write that may have gone out is sent again with the same operation id, which the server records once).
- Allow and answer are only for the chat the talk is in, and only for a request that is still the chat's current one.
- The app's own reading/writing code is bundled into `chat_pc.generated.mjs`: run `node config/voice-layer/build-chat-pc.mjs` after changing
  `src/renderer/src/components/chat-voice/chat-voice-pc.ts` or what it imports.
- Checks: `config/scripts/voice-chat-bridge/chat_bridge.test.mjs` (vitest), `python -B -m unittest discover -p "test_*.py"` here.
