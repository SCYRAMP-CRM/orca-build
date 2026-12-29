import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Engine, Loose } from './types.ts'

export class EngineFault extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** The engine on this computer, called with the worker's own token. Port and token are read again when the engine was restarted. */
export function connectEngine(folder: string): Engine {
  const read = (): { url: string; token: string } => ({
    url: `http://127.0.0.1:${JSON.parse(readFileSync(join(folder, 'engine.json'), 'utf8')).port}/v1/`,
    token: readFileSync(join(folder, 'worker.token'), 'utf8').trim()
  })
  let at = read()
  const send = async (method: string, params: Record<string, unknown>): Promise<Loose> => {
    const answer = await fetch(at.url + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${at.token}` },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(120_000)
    })
    const body = (await answer.json()) as {
      ok: boolean
      data?: unknown
      error?: { code: string; message: string }
    }
    if (!body.ok) {
      throw new EngineFault(body.error?.code ?? 'bad_request', body.error?.message ?? 'refused')
    }
    return body.data
  }
  return {
    call: async (method, params) => {
      try {
        return await send(method, params)
      } catch (error) {
        if (error instanceof EngineFault) {
          throw error
        }
        await new Promise((resume) => setTimeout(resume, 1500))
        at = read()
        return send(method, params)
      }
    }
  }
}

/** Up to 500 calls as one write. An answer stands at the place of its call. */
export async function many(
  engine: Engine,
  calls: { method: string; params: Record<string, unknown> }[]
): Promise<{ data?: Loose; error?: { code: string; message: string } }[]> {
  const results: { data?: Loose; error?: { code: string; message: string } }[] = []
  for (let i = 0; i < calls.length; i += 400) {
    results.push(...(await engine.call('many', { calls: calls.slice(i, i + 400) })).results)
  }
  return results
}
