// The Assistant's MCP tool list. It is Orca Control's own tools, registered through a gate that lets
// through only the names in shared/bots/bot-assistant.ts, plus the Assistant's three. A tool added to
// Orca Control later is not in the list, so it is refused here and again by the chat's launch hook.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { ASSISTANT_ORCA_TOOLS, ASSISTANT_OWN_TOOLS } from '../../../shared/bots/bot-assistant'
import type { RuntimeClient } from '../../runtime/client'
import { registerAssistantTools } from './assistant-tools'
import { registerControlTools } from './control-tools'

const NOOP_REGISTRATION = {
  enabled: true,
  enable() {},
  disable() {},
  remove() {},
  update() {}
}

/** A view of `server` whose `registerTool` registers only `allowed`, and whose other registration
 *  methods register nothing at all. */
export function assistantToolGate(server: McpServer, allowed: ReadonlySet<string>): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property === 'registerTool') {
        return (name: string, ...rest: unknown[]) =>
          allowed.has(name)
            ? Reflect.apply(Reflect.get(target, 'registerTool'), target, [name, ...rest])
            : NOOP_REGISTRATION
      }
      if (
        property === 'tool' ||
        property === 'prompt' ||
        property === 'resource' ||
        property === 'registerPrompt' ||
        property === 'registerResource'
      ) {
        return () => NOOP_REGISTRATION
      }
      const value = Reflect.get(target, property, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    }
  })
}

export function registerAssistantMcp(server: McpServer, client: RuntimeClient): void {
  const gate = assistantToolGate(server, new Set<string>(ASSISTANT_ORCA_TOOLS))
  registerControlTools(gate, client, 'bot')
  registerAssistantTools(assistantToolGate(server, new Set<string>(ASSISTANT_OWN_TOOLS)), client)
}
