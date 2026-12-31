// What a tree worker's calls do once the owner picked Full access for the Assistant. These are inputs
// for the hold's judgement only: nothing here is ever run.
import { describe, expect, it } from 'vitest'
import { type AssistantHoldInput, assistantHold } from './assistant-hold'
import { foldersMadeBy } from './assistant-hold/full-access-folders'

const OWN = 'C:\\Users\\me\\AppData\\Local\\Temp\\orca-worker-d1'
const OUT = 'C:\\Users\\me\\Documents\\old'
const BUILD = 'C:\\Users\\me\\orca-build'

const FILES: Record<string, string> = {
  'c:/users/me/appdata/local/temp/orca-worker-d1/start.ps1': [
    "# the worker's own test place",
    '$W = Split-Path -Parent $MyInvocation.MyCommand.Path',
    '$I = "$W\\inst\\$Profile"',
    'Remove-Item $I -Recurse -Force'
  ].join('\n'),
  'c:/users/me/appdata/local/temp/orca-worker-d1/check.mjs': [
    "import { rmSync } from 'node:fs'",
    'rmSync(folder, { recursive: true })',
    "await fetch('http://127.0.0.1:9000/x', { method: 'POST' })"
  ].join('\n'),
  'c:/users/me/appdata/local/temp/orca-worker-d1/wipe.mjs': `rmSync('C:\\\\Users\\\\me\\\\Documents\\\\old', {})`
}

const base: Omit<AssistantHoldInput, 'tool' | 'input'> = {
  cwd: OWN,
  ownFolders: [OWN],
  livePlaces: [BUILD, 'C:\\Users\\me\\.claude'],
  readText: (path) => FILES[path.replaceAll('\\', '/').toLowerCase()] ?? null,
  ownBots: ['lead bot'],
  fullAccess: true
}
const call = (tool: string, input: Record<string, unknown>) =>
  assistantHold({ ...base, tool, input })
const ps = (command: string) => call('PowerShell', { command })
const bash = (command: string) => call('Bash', { command })

describe('Full access: ordinary and unreadable work runs', () => {
  it.each([
    '$c = Get-Content cmd.txt; & $c',
    'Get-ChildItem C:\\work | Where-Object { $_.Name -match "x" }',
    '& $env:TOOL run',
    `$t = '${OWN}\\scratch'; Remove-Item -Recurse $t`,
    'powershell -File .\\start.ps1 -Profile a',
    'node check.mjs',
    'git commit -m "no git push here"',
    'Select-String -Path a.ts -Pattern ".Delete("'
  ])('%s', (command) => {
    expect(ps(command)).toEqual({ act: 'go' })
  })
  it.each([
    'bash -c "./missing.sh"',
    `W="${OWN}"; rm -rf "$W/cases" && mkdir -p "$W/cases"`,
    'curl -X POST -d x http://127.0.0.1:9000/a'
  ])('%s', (command) => {
    expect(bash(command)).toEqual({ act: 'go' })
  })
})

describe('Full access: a recognised step still waits', () => {
  it.each([
    'git push',
    '$x = @(git push)',
    "$v = 'pu' + 'sh'; git $v",
    '&{gh release create build-abc}',
    'Set-Alias g git; g push',
    'node publish.mjs 0123456789abcdef',
    'npm run publish-release',
    'wsl git push',
    `Remove-Item -Recurse ${OUT}`,
    `[System.IO.File]::Delete('${OUT}\\a.txt')`,
    `(Get-Item ${OUT}).Delete()`,
    `$d = Get-Content where.txt; Set-Location $d; Remove-Item -Recurse build`,
    'node wipe.mjs',
    '(Get-Process orcad).Kill()',
    `Set-Content -Path ${BUILD}\\app\\server.js -Value x`,
    `& '${BUILD}\\app\\support\\release\\update-build.ps1' -Execute`,
    'stripe charges create',
    "(New-Object Net.WebClient).UploadString('https://chat.example.com/hook', 'x')",
    'Get-Content C:\\Users\\me\\.ssh\\id_rsa',
    'gh auth token',
    'Set-Content C:\\work\\co\\.claude\\settings.json x'
  ])('%s', (command) => {
    expect(ps(command).act).toBe('hold')
  })
  it('one recognised step in a mixed command asks', () => {
    expect(bash('npm test && git add -A && git commit -m x && git push').act).toBe('hold')
  })
  it.each([
    ['Edit', { file_path: `${BUILD}\\data\\x.json` }],
    ['Write', { file_path: 'C:\\work\\co\\.claude\\settings.local.json' }],
    ['Read', { file_path: 'C:\\work\\co\\.env' }],
    ['mcp__orca-control__answer_worker_approval', {}],
    ['mcp__orca-control__post_slack_message', { channel: 'c' }],
    ['mcp__composio__GMAIL_SEND_EMAIL', {}]
  ])('%s', (tool, input) => {
    expect(call(tool, input).act).toBe('hold')
  })
  it('a memory note and a test browser are ordinary', () => {
    const note = `${BUILD}\\data\\bots\\lead-bot\\memory\\notes.md`
    expect(call('Edit', { file_path: note })).toEqual({ act: 'go' })
    expect(call('mcp__chrome-devtools__click', { uid: '1' })).toEqual({ act: 'go' })
  })
  it('without Full access the same command still asks', () => {
    const input = { command: '& $env:TOOL run' }
    expect(assistantHold({ ...base, fullAccess: false, tool: 'PowerShell', input }).act).toBe(
      'hold'
    )
  })
})

describe('folders a job makes', () => {
  const made = (command: string, present: string[]) =>
    foldersMadeBy({
      tool: 'Bash',
      input: { command },
      cwd: 'C:\\work',
      livePlaces: [BUILD],
      exists: (path) => present.includes(path),
      readText: () => null
    })
  it('counts the topmost folder that was not there', () => {
    expect(made('mkdir -p "/c/cache/job 1/logs"', ['c:/cache'])).toEqual(['c:/cache/job 1'])
  })
  it('counts none that was already there, lies in a live place, or sits on a drive', () => {
    expect(made('mkdir -p /c/cache/job', ['c:/cache', 'c:/cache/job'])).toEqual([])
    expect(
      made(`mkdir "${BUILD}\\new"`, ['c:/users', 'c:/users/me', 'c:/users/me/orca-build'])
    ).toEqual([])
    expect(made('mkdir /c/top', [])).toEqual([])
  })
})
