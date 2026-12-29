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
- `build_claude_adapter.mjs` (`runner.mjs --claude-from-orca --orca-user-data <dir>`): the Orca server on this computer holds the lease (voiceClaude.* methods on its local socket, `src/main/claude-subscriptions/voice-claude-talks.ts`) and starts the Claude process itself. The runner holds no token and only reads words. A talk ends when the call ends (20 s), when the runner stops asking (60 s), when the CRM stops the person, or when the CRM sign-in ends. A talk belongs to the voice service that holds it: only the one the server started itself may take it over (the owner's own call); any other program is told a call is open. So a test with real replies against a live server waits until no call is on.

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

## Nothing is sent while the owner is speaking (item 353)

`hold.py` is the one gate on the only way a request reaches a chat (`Brain._send`; `Brain._deliver` is called by nothing else).
A request waits until the owner has been silent for `SILENCE_SECS` (2.0 s) plus `ONSET_GRACE_SECS` (1.0 s: voice detection notices speech that starts again about 0.5 s late), counted from the end of their last speech as voice detection
(VAD) sees it (the stop frame's time minus its `stop_secs`), not from the end of a turn. While VAD says they speak, a turn is open, a reply
to newer words is being written, or the words of the last speech may still arrive (`RECOGNISE_SECS`), nothing leaves.

- Speaking again while a request waits: the send is cancelled, old and new words are joined in order (`heard()` in `bot.py`, `Holding.join_with_waiting`)
  and one new request is made from all of them. An "addition" is only for something said after a request has really gone.
- "So put this to the main chat" (also without "so": "put this in the main chat", "send this to the main chat"): everything that follows is
  collected across pauses with `PHRASE_SILENCE_SECS` (4.0 s, plus the same grace), the voice stays silent, and the owner's own words are sent in full without
  the phrase and without the model. "Main chat" is the chat the call is on. Only the phrase: it asks what to send.
- The voice is the chat (item 357, `one_voice.py`): it speaks in the first person, never names a second chat and never asks whether to send.
  When a request leaves it says "I'm on it", "Let me check" (a question), "I'll do that next" (the chat is busy) or "Got it, I'll take that in"
  (joined to the running work). Only deleting, publishing, pushing, paying and writing to a person are checked first, when the gate opens:
  "Did you say delete the old drafts?" The question names only the action and its target. A yes starts it after `CONFIRMED_SILENCE_SECS`:
  after the question, or over it once it has said what it is about, repeated or with a few words around it; so does the instruction said
  again. An unclear answer is asked once more in a few words, then the question stays open for `CONFIRM_OPEN_SECS`; "stop" or "no" drops it.
  Not asked: writing a fault down, and a plain push that answers a question of the voice's own.
- After `HOLD_LIMIT_SECS` (`PHRASE_LIMIT_SECS` for a collected message) of speech or noise without a quiet moment, the words are kept and
  the owner is asked; nothing is sent in part. A message over `MAX_REQUEST_CHARS` is never cut: it is not sent and the owner is told.
- The call ends: when the service is told the owner pressed End (an `end` client message just before the page closes the call, or
  `POST /orca-voice/api/end`) a finished request still leaves and one cut off mid-sentence does not. A connection that just closes
  sends nothing: what was waiting is kept in memory (never on disk, never in a log) and the voice says so, and asks, when the owner
  returns to that chat. The page does not send the `end` message yet (`chat-voice-connection.ts` only closes the peer connection).
- Checks: `python -B -m unittest test_whole_utterance` (controlled clock, no sound). Gate times are logged as numbers only (`gate_released`, `gate_merged`).
## Noisy place and Button mode (item 350)

Two choices the page sends with the call (`requestData.settings`, remembered on the device, outside `options.json`): `noisy` (`on`/`off`) and
`input` (`hands-free`, the default, or `button`). `GET /orca-voice/api/options` lists `features: ["live-noisy", "button"]`.

- **Noisy place** (hands-free; it stops other people from interrupting the voice, it does not make nearby talk be ignored): stricter voice detection (the `silero-strict` numbers), the voice is interrupted only by two words or a stop word
  (`words-2`; "stop", "wait", "hold on", "no", "cancel", "enough", "pause", "quiet" alone still interrupt), and the page turns automatic volume off
  and asks for voice isolation where the browser has it. Off is exactly the earlier behaviour. It changes during a call with the data-channel
  message `noisy` `{on: true|false}` (`services.Flags`; the turn strategies and the voice detection read it when they decide). Interruption set to
  Off stays Off.
- **Button**: the page keeps the microphone closed (the track is disabled before it joins the call, so only silence leaves the device) and sends
  `ptt_start` (a turn begins and the voice's speech is interrupted), `ptt_end` (send) and `ptt_cancel` (drop). The turn is the press: `ButtonStart` and
  `ButtonStop` replace the voice-detection and Smart Turn strategies, nothing heard starts or ends a turn, and the aggregator's own turn timer is
  set to an hour. On `ptt_end` the turn ends as soon as the sound still on its way (0.3 s) is heard and the words still being recognised are in
  (the speech-to-text counts what it hands on and what arrived); there is no end-of-sentence check. Words count only while a press is open
  (`stt.gate`). `ptt_cancel` also drops the pieces being recognised and what was aggregated; an empty turn reaches no chat. A pause (item 352) ignores
  a press. Spoken commands cannot be heard while the button is closed.
- Checks: `python -B -m unittest test_voice_noisy_button` (needs the voice environment's Python).

### Normal and Listen and Done, switched during a call (item 350, step 2)

Every call starts in Normal. The turn strategies of a call always hold both ways of taking a turn (`services.strategies`); `Flags.mode`
(`"normal"` or `"listen-done"`) says which is on, and `Flags.active` (Listen and Done, or one manual turn in Normal) switches the ordinary
start and end of a turn off, so a change takes effect at once and needs no new call.
- Page to service: client message `{t: "mode", d: {mode: "normal" | "listen-done"}}`. Service to page: `{type: "mode", mode}` after every
  change and once when the page first speaks; the panel message also carries `mode`. The service holds the truth.
- By voice (fixed rules in `rules.py`, whole sentence, "please" allowed): "switch to / move to Listen and Done mode", "... Normal mode". In
  Listen and Done they are carried out when the owner presses Done (nothing is faster than Done there); the sentence goes nowhere else.
- A switch drops a press that is open (as `ptt_cancel`). A turn the owner's press opened is marked (`Brain.button`): its request leaves at
  Done and is never joined to another (hold.py).
- Checks: `test_modes.py`, `test_voice_noisy_button.py`, `test_voice_commands.py`.

### One manual turn in Normal (item 350, step 3)

`ptt_start`, `ptt_end` and `ptt_cancel` work in both modes (`VoiceLayer.button(kind, by="button"|"voice")`, also what the page's messages
call). In Normal a press sets `Flags.manual`: the ordinary start and end of turns are off until that turn ends (Done, cancel, or any
other end), so a silence does not end it, and the call goes on in Normal. The page is told every open and close:
`{type: "turn", open: true|false, by: "button"|"voice", ended: "done"|"cancel"}` (`ended` only on a close). In Listen and Done with the
microphone left on between turns, `stt.gate` drops the words of anything said while no turn is open.
## Only your words (items 350 and 355)

One switch on the call screen, off by default, changed during the call and remembered (`ownVoice` in the call's settings). It only filters
what is heard: it is not proof of who is speaking and never makes a permission request easier to approve (`rules.py` does not know about it).

- In a turn the owner opens and closes (`Flags.active`: Listen and Done, or one Listen turn in Normal) other people's voices are taken out of
  the sound before it becomes text, also while the owner is speaking. Hands-free turns in Normal are not filtered yet.
- The page sends `only_your_words {on}`; the service answers `{type: "own_words", state: "on"|"off", why}`, and says the same when the page first
  speaks. It says nothing when a model is not in place: the page then shows no switch. `why: "no_sample"` after a tap opens the recording.
  `own_words.Switch` holds this: on counts from the next turn, off at once; switched off, the models stay loaded for the call.
- One recording of about 15 seconds. Kept in `<dataDir>/voiceprints/`, one pair of files per signed-in person and microphone: `<hash>-<microphone>.json` (a voice print, 256
  numbers, `NOTICE-own-voice.md`) and `.sample` (3 seconds of the sound, which the model needs). Never in a backup or a release. Delete
  removes all of the person's, the sound first, and a running call forgets them at once; so does recording again.
- A sample fits only the microphone it was made on (from a full to a telephone sound: 1.5 to 9.4 wrong words per 100), so the page names the
  microphone the call opened: a hash of its name and a random mark of the browser (`chat-voice-microphone-key.ts`), in the offer
  (`microphone`), with the recording (`x-voice-microphone`) and as message `microphone {key}` when it changes during the call. Without a sample for
  it the answer is `no_sample`: everyone is heard and the page says so. The recording is made from the call's own microphone track. A phone
  that gives the same name with and without a headset cannot be told apart.
- The person comes from `x-voice-person`, a hash the route adds from the sign-in (`session.person`; Build's `voice-screen.ts` sets it).
  Without it all callers share `default` (the Dev connector).
- Calls and addresses: `GET /orca-voice/api/own-voice`, `POST .../enroll` (raw 16 kHz 16-bit sound, up to 1.5 MB), `POST .../delete`.
- `own_voice.py` also holds a check of whole stretches of speech for hands-free turns (`Gate`, `stage`). It is not joined to the call: it
  silences the owner when someone else is already talking.
- `own_words.py`: the model (`NOTICE-own-words.md`), the rules and their numbers. `stt_sidecar.py` starts it at Listen (`turn_opened`), feeds
  it every sound frame, and asks for the cleaned sound of each piece of speech just before it is read. The cleaning runs on its own
  thread, about half a second behind the owner, so nearly nothing is left at Done. Processor only.
  The model hears the 3 second sample once per call and every turn starts from a third of that memory (`REMEMBER`); the exact silence of
  a closed microphone is not given to it. Without these two it could take the first voice after a silent start for the owner's.
- In a turn that is cleaned the noise filter steps aside (`services.noise_aside`): it takes parts of voices away and leaves less to go by.
- At Done the piece being said is read at once (`stt_sidecar.end`), also when people nearby never pause; what they say after Done is dropped.
- For each piece of speech one of three things is read (log event `own_words`, numbers only):
  `clean`, the cleaned sound; `raw`, the untouched sound (nobody else was there, or the model took the owner out by mistake, or it failed or
  took longer than `WAIT_SECS`); `nobody`, nothing, because the cleaned and the untouched sound both clearly do not match the voice print.
  When the recogniser gives too few words for the length of the cleaned sound (it sometimes writes nothing at all), it is read again with
  10% of the untouched sound added back, then untouched (`own_words_reread`).
- After every finished turn the page gets `{type: "own_words", heard, leftOut, unread, failed}`. `heard: 0` means nothing was sent, `unread` that the owner spoke and no words came; the page says so.
- Not in place or not matching: the call goes on with the untouched sound, and the page says that everyone is heard.
- Checks: `test_own_words.py` (stand-in models; the real one too when `VOICE_OWN_WORDS_MODEL_DIR` names its folder).

## Hearing and speaking (item 357, part 4)

How the voice knows the owner has finished, and how it speaks. Logs hold times and counts only.

- `turn_end.py`: `look(text, smart)` says finished, doubtful or unfinished from the last words and Smart Turn; it also decides when a request may leave for the chat (hold.py). `look_to_speak` is the same plus one rule: a question or order that stands whole, or a short answer, counts as finished even without a full stop. `sound_wait(look, text)`: the earliest sound after the real end of speech. Finished: question 1.0 s (0.8 s gave a blip in 3 of 8 questions that went on after 0.5 s, 8 of 8 after 0.7 s), answer 1.0 s, order or statement 1.2 s; doubtful 1.5 s; unfinished 1.8 s (`SOUND`, `SOUND_KIND`). The answer is written as early as `DECIDE` says (finished at once), but nothing is heard before the sound time; if the owner goes on, the early answer is dropped unheard and the words are joined.
- `VOICE_TURN_TABLES='{"SOUND":{"finished":1.0},"KIND":{"order":1.0}}'` changes single times for a trial (tables DECIDE, SOUND, SEND, KIND). Log event `judged` (look, Smart Turn value) and `decided` show what happened.
- `services.py`: `WordsAndSmartTurn` ends turns, `LiveVADStart` and `LiveWordsStart` pause the voice first and stop it on real words; a sound with no words, however long, lets it go on (only one unbroken for 12 s is taken as the owner's). `speaking.py` `SoundGate` holds, paces, pauses and resumes the sound just before the output.
- `voice_kokoro.py`, `say_words.py`: the first piece of an answer goes to Kokoro as soon as it can stand alone (a comma, "Sure," at once, or about 12 characters ending a phrase); a long second text is cut short; figures, units and signs are spoken as words. `READY_MADE` sentences ("Okay.", "One moment.", "Let me check." ...) are made once per call in the call's own voice, after the card is warm or given up, and start with no wait (`voice_made on="stored"`). The quiet before the first piece is cut to 10 ms.
- `card.py`: Kokoro on the graphics card when `cardPackages` in voice.json names a folder with real copies of the CUDA `onnxruntime` and `nvidia` folders (about 1.85 GB, see the release note); without the folder, the card, or enough free card memory the processor speaks (`card_not_used`). The processor speaks first (measured 29 Dec: first piece 0.14 to 0.25 s, card 0.30 to 0.44 s, at every load); `best()` puts the card in front only when it was clearly faster lately and tries it on later pieces now and then. The release can leave `cardPackages` empty. The call runs at High priority; `stt_router.mjs` too while a call is open (`VOICE_STT_PRIORITY=0` switches that off).
- Checks: `test_hearing_speaking.py`.
