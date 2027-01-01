import type { RequestListener } from 'node:http'
import { createCrmNotesRelay, crmNotesRelayConfigured } from './crm-notes-relay'
import { createCrmScreen } from './crm-screen/crm-screen'
import { createAccountsScreen } from './crm-screen/accounts-screen'
import { createFilesScreen } from './crm-screen/files-screen'
import { createVoiceScreen } from './crm-screen/voice-screen'
import { getLocalEntry } from './local-entry/local-entry-instance'
import { UPDATE_PATH } from './local-entry/local-entry-update'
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
  // Only a server the laptop launcher started has one: the PC has none, so there nothing below changes.
  const laptopUpdate = service?.handleRequest
  const notesRelay = createCrmNotesRelay({
    enabled: crmNotesRelayConfigured(process.env.ORCA_USER_DATA),
    sessionToken: (request) => getLocalEntry()?.crmToken(request) ?? null,
    entryOn: async () => (await getLocalEntry()?.enabled()) === true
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
  const listener: RequestListener = async (request, response) => {
    const entry = getLocalEntry()
    if (await entry?.guard(request, response)) {
      return
    }
    // The laptop launcher's own updater answers /orca-update before the CRM entry (which knows only the PC's update service and
    // would answer 404). The entry's guard above has already run; the updater makes its own local-request and body checks.
    if (laptopUpdate && isUpdateRequest(request.url) && laptopUpdate(request, response)) {
      return
    }
    if (entry && (await entry.handles(request))) {
      void entry.handle(request, response)
      return
    }
    // A sign-in held while the CRM cannot be reached: every screen's call says that, never "signed out".
    const screenCall = async (): Promise<boolean> =>
      (await crmScreen.handles(request)) ||
      (await filesScreen.handles(request)) ||
      (await accountsScreen.handles(request)) ||
      (await voiceScreen.handles(request)) ||
      notesRelay.handles(request.url)
    if (await entry?.answersHeld(request, response, screenCall)) {
      return
    }
    if (await crmScreen.handles(request)) {
      void crmScreen.handle(request, response)
      return
    }
    if (await filesScreen.handles(request)) {
      void filesScreen.handle(request, response)
      return
    }
    if (await accountsScreen.handles(request)) {
      void accountsScreen.handle(request, response)
      return
    }
    if (await voiceScreen.handles(request)) {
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

function isUpdateRequest(url: string | undefined): boolean {
  return url === UPDATE_PATH || (url?.startsWith(`${UPDATE_PATH}?`) ?? false)
}
