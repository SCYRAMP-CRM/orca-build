// Bundle the private server, its workers and the CLI/MCP entry into a disposable folder.
// usage: node tests/tools/item3-speed/build.mjs <out-orcad-dir>
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { computeOrcadFullVersion } from '../../../config/scripts/orcad-distribution/server-bundle/orcad-artifact-version.mjs'
import {
  buildOrcadCli,
  ORCAD_BUNDLE_PLUGINS,
  ORCAD_CHILD_ENTRY_POINTS,
  ORCAD_COMMONJS_MODULE_OPTIONS,
  ORCAD_EXTERNAL_MODULES,
  ORCAD_SERVER_BUILD_TARGET,
  orcadChildOutputFilename
} from '../../../config/scripts/orcad-distribution/server-bundle/orcad-entry-build.mjs'
import { stageOrcadMcpServer } from '../../../config/scripts/orcad-distribution/server-bundle/orcad-mcp-server.mjs'

const outDir = resolve(process.argv[2])

function bundle(entryPoint, outfile) {
  return build({
    ...ORCAD_COMMONJS_MODULE_OPTIONS,
    entryPoints: [entryPoint],
    bundle: true,
    platform: 'node',
    target: ORCAD_SERVER_BUILD_TARGET,
    format: 'cjs',
    outfile,
    external: ORCAD_EXTERNAL_MODULES,
    plugins: ORCAD_BUNDLE_PLUGINS,
    minify: true,
    sourcemap: false,
    define: {
      ...ORCAD_COMMONJS_MODULE_OPTIONS.define,
      'process.env.NODE_ENV': '"production"'
    },
    logLevel: 'error'
  })
}

await bundle('tests/tools/item3-speed/speed-orcad-entry.ts', join(outDir, 'orcad-server.js'))
for (const entry of Object.values(ORCAD_CHILD_ENTRY_POINTS)) {
  await bundle(entry, join(outDir, orcadChildOutputFilename(entry)))
}
await buildOrcadCli(join(outDir, 'out', 'cli', 'index.js'))
await stageOrcadMcpServer(outDir)
// The server refuses a slot whose version file does not match its bytes.
const version = computeOrcadFullVersion(outDir, {
  target: 'win32-x64',
  agentBrowserFilename: 'agent-browser-win32-x64.exe'
})
writeFileSync(join(outDir, '.version'), version)
console.log('built', outDir, version)
