// The browser has no pairing screen: no "Connect to Orca" card, no field for a pairing code or link, no route to one.
// This fails if the screen, its texts or its route come back in the source, the language files, or a finished web build.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../../../..')
const FORBIDDEN_TEXTS = [
  'This link connects to a different server than',
  'Pairing URL or code',
  'Paste a pairing URL from an Orca server that this browser can reach.',
  'Clear saved server',
  'Keep saved server',
  'auto.web.WebConnect'
]

function walk(dir: string, accept: (file: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      walk(path, accept, out)
    } else if (accept(path)) {
      out.push(path)
    }
  }
  return out
}

describe('the browser has no pairing screen', () => {
  it('has no WebConnect screen file and main.tsx never mounts one', () => {
    expect(existsSync(join(root, 'src/renderer/src/web/pairing/WebConnect.tsx'))).toBe(false)
    const main = readFileSync(join(root, 'src/renderer/src/web/main.tsx'), 'utf8')
    expect(main).not.toMatch(/WebConnect|readPairingInputFromLocation|decideWebPairingStartup/)
  })

  it('has none of its texts in the web source or any language file', () => {
    const files = walk(
      join(root, 'src/renderer/src'),
      (file) => /\.(tsx?|json)$/.test(file) && !file.endsWith('no-pairing-screen.test.ts')
    )
    const hits = files.flatMap((file) => {
      const text = readFileSync(file, 'utf8')
      return FORBIDDEN_TEXTS.filter((phrase) => text.includes(phrase)).map(
        (phrase) => `${file.slice(root.length)}: ${phrase}`
      )
    })
    expect(hits).toEqual([])
  })

  it('has none of its texts in a finished web build (out/web), when one is present', () => {
    const built = join(root, 'out/web')
    if (!existsSync(built)) {
      return
    }
    const hits = walk(built, (file) => /\.(js|html|json|css)$/.test(file)).flatMap((file) => {
      const text = readFileSync(file, 'utf8')
      return FORBIDDEN_TEXTS.filter((phrase) => text.includes(phrase)).map(
        (phrase) => `${file.slice(root.length)}: ${phrase}`
      )
    })
    expect(hits).toEqual([])
  })
})
