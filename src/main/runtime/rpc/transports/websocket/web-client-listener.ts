import type { RequestListener } from 'node:http'
import { createCrmNotesRelay, crmNotesRelayConfigured } from './crm-notes-relay'
import { createCrmScreen } from './crm-screen/crm-screen'
import { createAccountsScreen } from './crm-screen/accounts-screen'
import { createFilesScreen } from './crm-screen/files-screen'
import { createVoiceScreen } from './crm-screen/voice-screen'
import { getLocalEntry } from './local-entry/local-entry-instance'
import { createWebClientServiceHandler, type WebClientService } from './static-web-client-handler'

/**
 * What the server's HTTP port answers: the bundled web client, the Notes relay's own allow-listed routes, and the CRM's own
 * screens, and the Files page. The relay and the screens answer only while their switch file exists in the profile folder
 * (see crm-notes-relay.ts and crm-screen/crm-screen.ts); the Files page only while files-page.json says show
 * (crm-screen/files-screen.ts), and the voice (under /orca-voice, crm-screen/voice-screen.ts) for the person signed in at the
 * entry. `close` ends the voice service with the server.
 */
export function createWebClientListener(
  service: WebClientService | undefined
): RequestListener & { close(): void } {
  const webClient = createWebClientServiceHandler(service)
  const notesRelay = createCrmNotesRelay({
    enabled: crmNotesRelayConfigured(process.env.ORCA_USER_DATA),
    sessionToken: (request) => getLocalEntry()?.crmToken(request) ?? null,
    entryOn: () => getLocalEntry()?.enabled() === true
  })
  const crmScreen = createCrmScreen({
    profile: process.env.ORCA_USER_DATA,
    entry: getLocalEntry
  })
  const filesScreen = createFilesScreen({
    profile: process.env.ORCA_USER_DATA,
    entry: getLocalEntry
  })
  const accountsScreen = createAccountsScreen({
    profile: process.env.ORCA_USER_DATA,
    entry: getLocalEntry
  })
  const voiceScreen = createVoiceScreen({
    profile: process.env.ORCA_USER_DATA,
    entry: getLocalEntry
  })
  const listener: RequestListener = (request, response) => {
    const entry = getLocalEntry()
    if (entry?.guard(request, response)) {
      return
    }
    if (entry?.handles(request)) {
      void entry.handle(request, response)
      return
    }
    if (crmScreen.handles(request)) {
      void crmScreen.handle(request, response)
      return
    }
    if (filesScreen.handles(request)) {
      void filesScreen.handle(request, response)
      return
    }
    if (accountsScreen.handles(request)) {
      void accountsScreen.handle(request, response)
      return
    }
    if (voiceScreen.handles(request)) {
      void voiceScreen.handle(request, response)
      return
    }
    if (notesRelay.handles(request.url)) {
      void notesRelay.handle(request, response)
      return
    }
    webClient(request, response)
  }
  return Object.assign(listener, {
    close(): void {
      accountsScreen.close()
      voiceScreen.close()
    }
  })
}
