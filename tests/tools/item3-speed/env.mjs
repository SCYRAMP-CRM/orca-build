// Shared paths and scrubbed environments for the isolated speed-test runtime.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'

export const WORKSPACE = resolve(import.meta.dirname, '../../../../..')
export const DISPOSABLE = join(WORKSPACE, 'Testing Environment', 'item3')
export const RT = join(DISPOSABLE, 'rt')
export const PROFILE = join(DISPOSABLE, 'profile')
export const HOME = join(DISPOSABLE, 'home')
export const NODE = join(
  RT,
  'runtimes',
  'node-86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6',
  'node.exe'
)
export const CLI = join(RT, 'orcad', 'out', 'cli', 'index.js')
export const ORCA_EXE = join(RT, 'bin', 'orca.exe')
export const SERVER = join(RT, 'orcad', 'orcad-server.js')
export const STOP = join(DISPOSABLE, 'stop')
export const PORT = 18790
export const HANDLE_FILE = join(DISPOSABLE, 'terminal-handle')
export const CARRIER = '99999999-8888-4777-8666-555555555555'
/** A real terminal of the isolated runtime; both routes act as it. */
export function terminalHandle() {
  return existsSync(HANDLE_FILE) ? readFileSync(HANDLE_FILE, 'utf8').trim() : undefined
}

/** The caller's environment minus every inherited Orca or agent identity. */
export function scrubbed() {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(ORCA|CLAUDE|CODEX|ANTHROPIC|OPENAI)/i.test(key)) {
      env[key] = value
    }
  }
  return env
}

/** What an agent chat hands its shell: the private CLI first on PATH and the chat identity. */
export function agentEnv() {
  const env = scrubbed()
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path')
  const kept = env[pathKey].split(delimiter).filter((part) => !/[\\/]cli[\\/]bin[\\/]?$/i.test(part))
  env[pathKey] = [join(RT, 'bin'), ...kept].join(delimiter)
  return {
    ...env,
    ORCA_USER_DATA: PROFILE,
    ORCA_USER_DATA_PATH: PROFILE,
    ORCA_CLI_COMMAND: ORCA_EXE,
    ...(terminalHandle() ? { ORCA_TERMINAL_HANDLE: terminalHandle() } : {}),
    ORCA_TELEMETRY_DISABLED: '1',
    ORCA_BACKGROUND_LAUNCH: '1'
  }
}

export function mcpEnv() {
  return {
    ...agentEnv(),
    ORCA_CONTROL_EXPECTED_PRINCIPAL: 'owner',
    ORCA_CONTROL_CALLER_FILE: CARRIER
  }
}

/** The server gets its own home, so nothing it installs reaches the real user. */
export function serverEnv() {
  const roaming = join(HOME, 'AppData', 'Roaming')
  const local = join(HOME, 'AppData', 'Local')
  const temp = join(DISPOSABLE, 'tmp')
  for (const dir of [PROFILE, roaming, local, temp]) {
    mkdirSync(dir, { recursive: true })
  }
  return {
    ...scrubbed(),
    HOME,
    USERPROFILE: HOME,
    APPDATA: roaming,
    LOCALAPPDATA: local,
    TEMP: temp,
    TMP: temp,
    ORCA_USER_DATA: PROFILE,
    ORCA_USER_DATA_PATH: PROFILE,
    ORCA_TELEMETRY_DISABLED: '1',
    ORCA_BACKGROUND_LAUNCH: '1',
    ORCA_ITEM3_SPEED_HANDLE_FILE: HANDLE_FILE,
    ORCA_ITEM3_SPEED_CARRIER: CARRIER,
    ORCA_ITEM3_SPEED_STOP: STOP
  }
}
