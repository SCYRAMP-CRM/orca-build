// Full access: a target that is provably the job's own raises no card, and a look-alike asks. The
// commands are inputs for the hold's judgement only, made the way the hook makes it; nothing runs.
import { describe, expect, it } from 'vitest'
import { assistantHold } from './assistant-hold'
import { madeBy } from './assistant-hold/full-access-folders'

const TEMP = 'C:\\Users\\me\\Transfer One\\local-cache\\Temp'
const T = 'c:/users/me/transfer one/local-cache/temp'
/** The job's own folder, with spaces in its path, made by an earlier call. */
const J = 'C:\\test cache\\413 - a job'
const tempDirs = { temp: TEMP, tmp: TEMP, tmpdir: TEMP }
/** Folders the job made earlier. */
const KEPT = ['c:/test cache/413 - a job']
/** What is on the made-up disk before the call. */
const PRESENT = new Set([
  'c:/users',
  'c:/users/me',
  'c:/users/me/documents',
  'c:/users/me/documents/notes.txt',
  'c:/users/me/transfer one',
  'c:/users/me/transfer one/local-cache',
  T,
  'c:/test cache',
  'c:/test cache/theirs',
  'c:/test cache/413 - a job',
  'c:/test cache/413 - a job/tmp',
  'c:/test cache/413 - a job/link-out',
  'c:/cache',
  'c:/cache/repo'
])
const realPath = (path: string): string => {
  const link = 'c:/test cache/413 - a job/link-out'
  return path === link || path.startsWith(`${link}/`)
    ? `c:/users/me/documents${path.slice(link.length)}`
    : path
}
const BUILD = 'C:\\Users\\me\\orca-build'

function judge(tool: 'Bash' | 'PowerShell', command: string) {
  const call = { tool, input: { command }, cwd: 'C:\\cache\\repo' }
  const made = madeBy({
    ...call,
    livePlaces: [BUILD],
    tempDirs,
    exists: (path) => PRESENT.has(realPath(path)),
    readText: () => null
  })
  return assistantHold({
    ...call,
    ownFolders: [...KEPT, ...made.keep, ...made.once],
    livePlaces: [BUILD],
    realPath,
    tempDirs,
    ownBots: ['lead bot'],
    fullAccess: true
  }).act
}

type Case = [tool: 'Bash' | 'PowerShell', command: string]
const ps = (command: string): Case => ['PowerShell', command]
const sh = (command: string): Case => ['Bash', command]

const CMD_RUNS: Case[] = [
  ps(`cmd /c rmdir /s /q "${J}\\tmp"`),
  ps(`cmd /c rd /s /q "${J}\\tmp"`),
  ps(`cmd /c del /q "${J}\\tmp\\a b.txt"`),
  ps(`cmd.exe /c rmdir /s /q "${J}\\tmp" 2>$null; "gone"`),
  ps(`$J='${J}'; cmd /c rmdir /s /q "$J\\tmp"`),
  ps(`$J='${J}'; cmd /c rmdir /s /q "$J\\tmp\\a b"; cmd /c del "$J\\tmp\\c d.txt"`),
  ps(`cmd /c rmdir /s /q "\\\\?\\${J}\\tmp"`),
  ps(`$a='${J}\\tmp'; cmd /c "rd /s /q \`"\\\\?\\$a\`""`),
  ps(`cmd /c "rmdir /s /q \`"${J}\\tmp\`""`),
  ps(`cmd /c 'rmdir /s /q "${J}\\tmp"'`),
  sh(`cmd //c rmdir //s //q "${J}\\tmp"`),
  sh(`cmd /c rmdir /s /q "${J}\\tmp"`)
]

const CMD_ASKS: Case[] = [
  ps('cmd /c rmdir /s /q "C:\\test cache\\theirs"'),
  ps('cmd /c rmdir /s /q "C:\\Users\\me\\documents"'),
  ps(`cmd /c rmdir /s /q "${J}\\..\\theirs"`),
  ps(`cmd /c rmdir /s /q "${J}\\tmp" "C:\\test cache\\theirs"`),
  ps(`cmd /c rmdir /s /q "${J}\\tmp\\" "C:\\test cache\\theirs"`),
  ps(`cmd /c rmdir /s /q "${J}\\link-out"`),
  ps(`cmd /c del /q "${J}\\link-out\\notes.txt"`),
  ps('cmd /c rmdir /s /q "C:\\test cache\\*"'),
  ps(`cmd /c rmdir /s /q "\\\\?\\${J}\\..\\theirs"`),
  ps('cmd /c rmdir /s /q "\\\\?\\C:\\test cache\\theirs"'),
  ps(`$J='${J}'; $J=Get-Content t.txt; cmd /c rmdir /s /q "$J\\tmp"`),
  ps(`$J='${J}'; $J='C:\\test cache\\theirs'; cmd /c rmdir /s /q "$J"`),
  ps(`cmd /c "rmdir /s /q \`"C:\\test cache\\theirs\`""`),
  ps(`cmd /c rmdir /s /q "${J}\\tmp & x" & del C:\\Users\\me\\documents\\notes.txt`),
  ps(`cmd /c "rd /s /q" "C:\\test cache\\theirs"`),
  ps(`cmd /c rmdir /s /q ${J}\\tmp`)
]

const OWN_RIG = `${J}\\rig`
const STOP_RUNS: Case[] = [
  ps('$p = Start-Process node -PassThru; Stop-Process $p.Id -Force'),
  ps('$p = Start-Process node -PassThru; $p | Stop-Process'),
  ps('$p = Start-Process node -PassThru; $p.Kill()'),
  sh('node server.js & SERVER=$!; sleep 1; kill $SERVER'),
  ps(
    `$p = Start-Process node -ArgumentList x.js -PassThru; Start-Sleep 1; taskkill /T /F /PID $p.Id | Out-Null`
  ),
  ps(`$p = Start-Process node -PassThru; if ($bad) { Stop-Process -Id $p.Id -Force }`),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*413 - a job\\rig\\*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`
  ),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains("${OWN_RIG}\\") } | ForEach-Object { "stop {0}" -f $_.ProcessId; Stop-Process -Id $_.ProcessId -Force }`
  ),
  ps(
    `$W='${J}'; $mine = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$W\\*" }; foreach ($p in $mine) { Stop-Process -Id $p.ProcessId }`
  ),
  ps(
    `$mine = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${J}\\tmp*' }); $mine | ForEach-Object { taskkill /PID $_.ProcessId /T /F }`
  ),
  ps(`Get-Process node | Where-Object { $_.CommandLine -like '*${J}\\*' } | Stop-Process -Force`),
  ps(
    `Get-ChildItem "${OWN_RIG}\\pids\\a-*.pid" | ForEach-Object { $id, $start = (Get-Content $_.FullName) -split ' ', 2; $p = Get-Process -Id ([int]$id) -ErrorAction SilentlyContinue; if ($p -and $p.StartTime.ToString('o') -eq $start.Trim()) { Stop-Process -Id $p.Id -Force } }`
  ),
  sh(
    `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { \\$_.CommandLine -like '*413 - a job\\\\run-*' } | ForEach-Object { taskkill /PID \\$_.ProcessId /T /F | Out-Null }"`
  )
]

const STOP_ASKS: Case[] = [
  ps('Stop-Process -Id 26072 -Force'),
  ps('$p = Start-Process node -PassThru; Stop-Process -Id 26072'),
  ps('$p = Start-Process node -PassThru; $p = Get-Process node; Stop-Process -Id $p.Id'),
  ps('$p = Start-Process node -PassThru; Stop-Process -Id $p.Id, 4400'),
  ps('$p = Start-Process node -PassThru; taskkill /PID $p.Id /PID 4400'),
  ps('Get-Process node | Stop-Process -Force'),
  ps('Stop-Process -Name node -Force'),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*node*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }`
  ),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${J}\\*' -or $_.Name -eq 'node.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId }`
  ),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -notlike '*${J}\\*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }`
  ),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*C:\\test cache\\theirs\\*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }`
  ),
  ps(
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${J}\\..\\theirs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }`
  ),
  ps(
    `$W='${J}'; $W = Read-Host; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*$W*" } | ForEach-Object { Stop-Process -Id $_.ProcessId }`
  ),
  ps(
    `Get-ChildItem "C:\\test cache\\theirs\\pids\\*.pid" | ForEach-Object { $id, $start = (Get-Content $_.FullName) -split ' '; $p = Get-Process -Id ([int]$id); if ($p -and $p.StartTime.ToString('o') -eq $start) { Stop-Process -Id $p.Id } }`
  ),
  ps(`$id = Get-Content '${OWN_RIG}\\a.pid'; $p = Get-Process -Id $id; Stop-Process -Id $p.Id`)
]

describe('targets that are the job’s own, in Full access', () => {
  it.each([...CMD_RUNS, ...STOP_RUNS])('runs: %s %s', (tool, command) => {
    expect(judge(tool, command)).toBe('go')
  })
  it.each([...CMD_ASKS, ...STOP_ASKS])('asks: %s %s', (tool, command) => {
    expect(judge(tool, command)).toBe('hold')
  })
})
