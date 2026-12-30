import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { build } from 'esbuild'
import { dirname, join } from 'node:path'

// The installed voice screen loads these files relative to orcad without a source checkout.
const runtime = [
  'api_adapter.mjs',
  'api_blocks.mjs',
  'api_cost.mjs',
  'api_key.mjs',
  'api_measure.mjs',
  'api_wire.mjs',
  'api_words.mjs',
  'bot.py',
  'brain.py',
  'bridge_client.py',
  'build_claude_adapter.mjs',
  'call_lines.py',
  'card.py',
  'chats.py',
  'chat_bridge.mjs',
  'chat_directory.mjs',
  'chat_history.mjs',
  'chat_lines.mjs',
  'chat_memory.py',
  'chat_reader.mjs',
  'chat_workers.mjs',
  'codex_adapter.mjs',
  'engines.mjs',
  'haiku.py',
  'haiku_adapter.mjs',
  'hold.py',
  'job_board.py',
  'key-tool/claude-api-key.ps1',
  'key-tool/remove-claude-api-key.cmd',
  'key-tool/set-claude-api-key.cmd',
  'live.py',
  'look_back.py',
  'loop_guard.py',
  'mock_speech.py',
  'NOTICE-own-voice.md',
  'NOTICE-own-words.md',
  'one_voice.py',
  'options.json',
  'own_voice.py',
  'own_words.py',
  'parakeet_client.py',
  'plain_step.py',
  'prompts.py',
  'quick_voice_in.py',
  'reply_effort.mjs',
  'reply_parser.py',
  'rules.py',
  'runner.mjs',
  'said_in_call.py',
  'say_words.py',
  'self_view.py',
  'services.py',
  'small_chat.mjs',
  'speaking.py',
  'stages.py',
  'stand_in_adapter.mjs',
  'stt_router.mjs',
  'stt_sidecar.py',
  'talk.py',
  'tts_local.py',
  'turn_end.py',
  'understand.py',
  'voice-route.mjs',
  'voice_history.py',
  'voice_kokoro.py'
]

const crmFiles = [
  'config/scripts/app-brand/app-brand.mjs',
  'src/shared/app-brand/app-brand.json',
  'config/scripts/crm-screen/files-crm.mjs',
  'config/scripts/crm-screen/files-mapping.mjs',
  'config/scripts/crm-screen/files-page-settings.mjs',
  'config/scripts/crm-screen/files-projects.mjs',
  'config/scripts/crm-screen/files-routes.mjs',
  'config/scripts/crm-screen/files-send.mjs',
  'config/scripts/crm-screen/files-settings.mjs',
  'config/scripts/crm-screen/files-store.mjs',
  'config/scripts/crm-screen/local-bind-script.mjs',
  'config/scripts/crm-screen/sam-crm-api.mjs',
  'config/scripts/crm-screen/sam-crm-next-worker.cjs',
  'config/scripts/crm-screen/sam-crm-paths.mjs',
  'config/scripts/crm-screen/sam-crm-runtime.mjs',
  'config/scripts/crm-screen/sam-crm-upload.mjs'
]

function verifyVoiceFiles(folder, prefix = '') {
  for (const entry of readdirSync(join(folder, prefix), { withFileTypes: true })) {
    const name = prefix + entry.name
    if (
      [
        'fixtures',
        '__pycache__',
        'README.md',
        'requirements.lock.txt',
        'build-chat-pc.mjs',
        'fake_claude.mjs',
        'chat_pc.generated.mjs'
      ].includes(name) ||
      /^test_.*\.(py|ps1)$/.test(name)
    ) {
      continue
    }
    if (entry.isDirectory()) {
      verifyVoiceFiles(folder, `${name}/`)
    } else if (!entry.isFile() || !runtime.includes(name)) {
      throw new Error(`Unclassified voice runtime file: ${name}`)
    }
  }
}

export async function stageVoiceRuntime(root, out) {
  verifyVoiceFiles(join(root, 'config', 'voice-layer'))
  for (const file of crmFiles) {
    mkdirSync(dirname(join(out, file)), { recursive: true })
    copyFileSync(join(root, file), join(out, file))
  }
  const destination = join(out, 'config', 'voice-layer')
  mkdirSync(destination, { recursive: true })
  await build({
    entryPoints: [join(root, 'src/renderer/src/components/chat-voice/chat-voice-pc.ts')],
    outfile: join(destination, 'chat_pc.generated.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    legalComments: 'none'
  })
  for (const file of runtime) {
    mkdirSync(dirname(join(destination, file)), { recursive: true })
    copyFileSync(join(root, 'config', 'voice-layer', file), join(destination, file))
  }
}
