// How the server knows its own voice service, the one that starts a talk because the owner started a call. The server makes this key
// when it starts and hands it only to the voice service it starts itself (in that process's environment). It is kept in memory, is
// never logged, and another program on this computer does not have it, so it cannot take the talk of an open call.
import { randomBytes } from 'node:crypto'

export const VOICE_SERVICE_KEY_ENV = 'ORCA_VOICE_SERVICE_KEY'

export const VOICE_SERVICE_KEY = randomBytes(24).toString('base64url')

export const isOwnVoiceService = (key: string | undefined): boolean => key === VOICE_SERVICE_KEY
