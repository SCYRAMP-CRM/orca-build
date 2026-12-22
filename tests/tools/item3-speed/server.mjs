// Run the isolated runtime until the stop file appears.
import { spawn } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CARRIER, DISPOSABLE, HANDLE_FILE, NODE, ORCA_EXE, PORT, PROFILE, RT, CLI, SERVER, STOP, serverEnv } from './env.mjs'

rmSync(STOP, { force: true })
rmSync(HANDLE_FILE, { force: true })
rmSync(join(PROFILE, 'orca-control-callers', CARRIER), { force: true })
writeFileSync(
  join(RT, 'bin', 'orca-launcher.cfg'),
  `node=${NODE}\ncli=${CLI}\nuser-data=${PROFILE}\n`
)
const child = spawn(
  NODE,
  [
    SERVER,
    '--bind',
    '127.0.0.1',
    '--port',
    String(PORT),
    '--refuse-public',
    // Pairing is offered only while seeding; the owner-only bot needs a paired client.
    ...(process.argv.includes('--seed') ? [] : ['--no-pairing'])
  ],
  { env: serverEnv(), cwd: DISPOSABLE, stdio: 'inherit' }
)
writeFileSync(join(DISPOSABLE, 'server.pid'), String(child.pid))
console.log('server pid', child.pid, 'port', PORT, 'cli', ORCA_EXE)
child.on('exit', (code) => process.exit(code ?? 0))
