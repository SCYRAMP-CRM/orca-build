// A task in the owner's own session: at sign-in and every minute, which does nothing while the
// watchdog runs. No password is stored and no administrator is asked.

import { powerShellLiteral } from './watchdog-windows-powershell'

export const WATCHDOG_TASK_NAME = 'Orca watchdog (build)'
export const WATCHDOG_STOP_SHORTCUT = 'Stop Bhole AI Build.lnk'

/** Where the shortcut goes: the name lands on the desktop, a whole path stays as it is. */
const shortcutPath = (shortcut: string): string =>
  `([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), ${powerShellLiteral(shortcut)}))`

export type WatchdogTaskSpec = {
  name: string
  node: string
  script: string
  config: string
}

/** Windows keeps no console for it, so nothing shows on the screen. */
export function watchdogTaskArguments(spec: WatchdogTaskSpec): string {
  return `--headless "${spec.node}" "${spec.script}" run --config "${spec.config}"`
}

export function registerWatchdogTaskScript(spec: WatchdogTaskSpec): string {
  return [
    `$name=${powerShellLiteral(spec.name)}`,
    `$user="$env:USERDOMAIN\\$env:USERNAME"`,
    `$action=New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\\conhost.exe') -Argument ${powerShellLiteral(watchdogTaskArguments(spec))}`,
    `$triggers=@((New-ScheduledTaskTrigger -AtLogOn -User $user),(New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)))`,
    // Priority 4 is normal; a task's default is below normal, which Orca would inherit.
    `$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 4`,
    `$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited`,
    `Register-ScheduledTask -TaskName $name -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Force | Out-Null`,
    `Start-ScheduledTask -TaskName $name`,
    `'registered'`
  ].join(';')
}

/** The way back from the task: the running watchdog ends with it, Orca stays as it is. */
export function removeWatchdogTaskScript(name: string): string {
  return [
    `$name=${powerShellLiteral(name)}`,
    `if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $name; Unregister-ScheduledTask -TaskName $name -Confirm:$false }`,
    `'removed'`
  ].join(';')
}

export function removeStopShortcutScript(shortcut: string): string {
  return `Remove-Item -LiteralPath ${shortcutPath(shortcut)} -ErrorAction SilentlyContinue;'removed'`
}

export function startWatchdogTaskScript(name: string): string {
  return `Start-ScheduledTask -TaskName ${powerShellLiteral(name)};'asked'`
}

/** A desktop shortcut, the owner's plain way to stop Orca so that it stays stopped. */
export function stopShortcutScript(spec: WatchdogTaskSpec & { shortcut: string }): string {
  const command = `""${spec.node}" "${spec.script}" stop --config "${spec.config}" & pause"`
  return [
    `$shell=New-Object -ComObject WScript.Shell`,
    `$link=$shell.CreateShortcut(${shortcutPath(spec.shortcut)})`,
    `$link.TargetPath=Join-Path $env:SystemRoot 'System32\\cmd.exe'`,
    `$link.Arguments=${powerShellLiteral(`/c ${command}`)}`,
    `$link.Save()`,
    `'saved'`
  ].join(';')
}
