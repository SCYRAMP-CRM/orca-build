// Test-only host for the CLI/MCP speed run: the unchanged headless server plus one
// in-memory MCP caller grant for a disposable profile. Never part of a product build.
import { existsSync, readFileSync } from 'node:fs'
import '../../../src/main/orcad/main'
import { issueOrcaControlToolCaller } from '../../../src/main/runtime/agent-session/environment/shared-tool-process-callers'
import { orcaControlCallerFilePath } from '../../../src/shared/agent-session/lifecycle/launch/orca-control-caller-file'
import { writeNewOwnerOnlyFile } from '../../../src/shared/secure-storage/secure-file-exclusive-write'

const handleFile = process.env.ORCA_ITEM3_SPEED_HANDLE_FILE
const carrier = process.env.ORCA_ITEM3_SPEED_CARRIER
const stopFile = process.env.ORCA_ITEM3_SPEED_STOP

if (handleFile && carrier && process.argv.includes('--port')) {
  // The grant is issued once the run script names a real terminal of this runtime.
  const waiting = setInterval(() => {
    if (!existsSync(handleFile)) {
      return
    }
    clearInterval(waiting)
    const { token } = issueOrcaControlToolCaller({
      ORCA_TERMINAL_HANDLE: readFileSync(handleFile, 'utf8').trim()
    })
    const path = orcaControlCallerFilePath(process.env.ORCA_USER_DATA ?? '', carrier)
    if (!path) {
      throw new Error('item3-speed: no caller file path for this profile')
    }
    void writeNewOwnerOnlyFile(path, token, () => true)
  }, 200)
  waiting.unref()
}
if (stopFile && process.argv.includes('--port')) {
  setInterval(() => {
    if (existsSync(stopFile)) {
      process.exit(0)
    }
  }, 500).unref()
}
