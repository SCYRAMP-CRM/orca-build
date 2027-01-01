// The few things Node cannot ask Windows itself, each as one short PowerShell run.

import { join } from 'node:path'
import { spawnProcess } from '@orca/process-host'
import { programPathOf, type ProcessRow } from '../../../shared/orca-watchdog/job-process-record'

export function windowsPowerShellPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(
    env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  )
}

/** Single quotes are PowerShell's literal string: only the quote itself needs doubling. */
export function powerShellLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

/** Standard output of a script; null when it failed or took too long, as on a starved machine. */
export function runPowerShell(script: string, timeoutMs = 30_000): Promise<string | null> {
  const encoded = Buffer.from(
    `$ProgressPreference='SilentlyContinue';$ErrorActionPreference='Stop';${script}`,
    'utf16le'
  ).toString('base64')
  return new Promise((resolve) => {
    let out = ''
    const child = spawnProcess({
      program: windowsPowerShellPath(),
      args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      stdio: ['ignore', 'pipe', 'ignore']
    })
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout?.on('data', (chunk) => {
      out += String(chunk)
    })
    child.once('error', () => {
      clearTimeout(timer)
      resolve(null)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolve(code === 0 ? out.trim() : null)
    })
  })
}

async function readJson<T>(script: string, timeoutMs?: number): Promise<T | null> {
  const out = await runPowerShell(script, timeoutMs)
  try {
    const parsed: T | null = out ? JSON.parse(out) : null
    return parsed
  } catch {
    return null
  }
}

export async function readWindowsFreeCommitMb(): Promise<number | null> {
  const out = await runPowerShell(
    '[math]::Floor((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1024)'
  )
  const value = Number(out)
  return out && Number.isFinite(value) ? value : null
}

export async function readWindowsCpuSeconds(pid: number): Promise<number | null> {
  const out = await runPowerShell(`[math]::Round((Get-Process -Id ${Math.trunc(pid)}).CPU,2)`)
  const value = Number(out)
  return out && Number.isFinite(value) ? value : null
}

export type WindowsProcessIdentity = { startedAtMs: number; path: string }

export async function readWindowsProcessIdentity(
  pid: number
): Promise<WindowsProcessIdentity | null> {
  return readJson<WindowsProcessIdentity>(
    `$p=Get-Process -Id ${Math.trunc(pid)};@{startedAtMs=[DateTimeOffset]::new($p.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds();path=$p.Path}|ConvertTo-Json -Compress`
  )
}

export async function readWindowsHangFacts(): Promise<Record<string, number | null>> {
  const facts = await readJson<Record<string, number | null>>(
    `$os=Get-CimInstance Win32_OperatingSystem;$d=Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'";@{freeCommitMb=[math]::Floor($os.FreeVirtualMemory/1024);freePhysicalMb=[math]::Floor($os.FreePhysicalMemory/1024);diskQueue=[int]$d.CurrentDiskQueueLength;diskBusyPercent=[int]$d.PercentDiskTime}|ConvertTo-Json -Compress`,
    60_000
  )
  return facts ?? { freeCommitMb: null, diskQueue: null }
}

type RawProcess = {
  p: number
  q: number
  s: number | null
  n: string
  c: string | null
}

export async function listWindowsProcesses(): Promise<ProcessRow[]> {
  const rows = await readJson<RawProcess[]>(
    `ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process|ForEach-Object{@{p=$_.ProcessId;q=$_.ParentProcessId;s=$(if($_.CreationDate){[DateTimeOffset]::new($_.CreationDate.ToUniversalTime()).ToUnixTimeMilliseconds()}else{$null});n=$_.Name;c=$_.CommandLine}})`,
    90_000
  )
  return (rows ?? []).map((row) => ({
    pid: row.p,
    ppid: row.q,
    startedAtMs: row.s,
    command: row.c ?? '',
    path: programPathOf(row.n, row.c ?? '')
  }))
}

/** A notice on the PC: it needs no Orca, which is the point when Orca cannot start. */
export function showWindowsNotice(message: string): void {
  const text = powerShellLiteral(message)
  void runPowerShell(
    `[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]|Out-Null;` +
      `$x=[Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);` +
      `$t=$x.GetElementsByTagName('text');$t.Item(0).AppendChild($x.CreateTextNode('Orca watchdog'))|Out-Null;` +
      `$t.Item(1).AppendChild($x.CreateTextNode(${text}))|Out-Null;` +
      `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($x))`
  )
}
