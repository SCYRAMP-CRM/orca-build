import type { RequestListener } from 'node:http'
import { createCrmNotesRelay, crmNotesRelayConfigured } from './crm-notes-relay'
import { answerWithoutWebClient, createStaticWebClientHandler } from './static-web-client-handler'

/**
 * What the server's HTTP port answers: the bundled web client, plus the Notes relay's own allow-listed routes.
 * The relay answers only while its switch file exists in the profile folder (see crm-notes-relay.ts).
 */
export function createWebClientListener(staticRoot: string | undefined): RequestListener {
  const webClient = staticRoot ? createStaticWebClientHandler(staticRoot) : answerWithoutWebClient
  const notesRelay = createCrmNotesRelay({
    enabled: crmNotesRelayConfigured(process.env.ORCA_USER_DATA)
  })
  return (request, response) => {
    if (notesRelay.handles(request.url)) {
      void notesRelay.handle(request, response)
      return
    }
    webClient(request, response)
  }
}
