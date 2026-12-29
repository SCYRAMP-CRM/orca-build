# Claude API key store for the Orca voice. Part of item 357.
#   -Action Set     asks for the key (typing hidden) and stores it encrypted for this Windows user
#   -Action Remove  deletes the stored key file
#   -Action Status  says whether a key is stored (does not decrypt anything)
#   -Action Read    decrypts the key and writes it to standard output only (used by the voice program)
#   -Action Where   prints the folder in use
# The key is never put on a command line, in an environment variable, in a log or in a message.
# -Dir and ORCA_VOICE_KEY_DIR are for tests only. The real place is the Windows 'Local AppData' folder of this user, plus OrcaVoice.
# It is read from Windows' own record of this account (its profile folder), not from the %LOCALAPPDATA% or %USERPROFILE% variables, so the double-click and the voice program (which may run with
# a changed environment) always use the same folder.
param(
  [Parameter(Mandatory = $true)][ValidateSet('Set', 'Remove', 'Status', 'Read', 'Where')][string]$Action,
  [string]$Dir = '',
  [switch]$KeyFromStdin
)
$ErrorActionPreference = 'Stop'
if (-not $Dir) { $Dir = $env:ORCA_VOICE_KEY_DIR }
if (-not $Dir) {
  # The user's profile folder as Windows itself records it for this account (by SID), not from any environment variable, which a program
  # may have changed (LOCALAPPDATA, USERPROFILE, HOME). The same place for the double-click and for the voice program.
  $local = $null
  try {
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $profile = (Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid" -Name ProfileImagePath).ProfileImagePath
    if ($profile) { $local = Join-Path ([Environment]::ExpandEnvironmentVariables($profile)) 'AppData\Local' }
  } catch { }
  if (-not $local) { $local = [Environment]::GetFolderPath('LocalApplicationData') }
  $Dir = Join-Path $local 'OrcaVoice'
}
$File = Join-Path $Dir 'claude-api-key.dpapi'

function Get-PlainText([System.Security.SecureString]$Secure) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

switch ($Action) {
  'Set' {
    if ($KeyFromStdin) {
      $line = [Console]::In.ReadLine()
      $secure = if ($line) { ConvertTo-SecureString -String $line -AsPlainText -Force } else { $null }
      $line = $null
    } else {
      $secure = Read-Host -Prompt 'Paste or type your Claude API key (nothing shows on screen), then press Enter' -AsSecureString
    }
    if (-not $secure -or $secure.Length -eq 0) { [Console]::Error.WriteLine('Nothing was typed. Nothing was saved.'); exit 2 }
    $plain = Get-PlainText $secure
    $trimmed = $plain.Trim()
    $ok = $trimmed.Length -ge 20 -and $trimmed -notmatch '\s'
    $looksReal = $trimmed.StartsWith('sk-ant-')
    $plain = $null
    if (-not $ok) { [Console]::Error.WriteLine('That does not look like a key (too short, or it has spaces in it). Nothing was saved.'); exit 2 }
    $secure = ConvertTo-SecureString -String $trimmed -AsPlainText -Force
    $trimmed = $null
    $blob = ConvertFrom-SecureString -SecureString $secure   # Windows encrypts it for this user on this PC
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    $tmp = "$File.new"
    [IO.File]::WriteAllText($tmp, $blob, [Text.Encoding]::ASCII)
    Move-Item -Force -LiteralPath $tmp -Destination $File
    [Console]::Out.WriteLine('Saved. The key is stored encrypted for your Windows user only, in:')
    [Console]::Out.WriteLine('  ' + $File)
    if (-not $looksReal) { [Console]::Out.WriteLine('Note: real Claude keys start with sk-ant-. This one does not, so check it if answers are refused.') }
    exit 0
  }
  'Remove' {
    if (Test-Path -LiteralPath $File) {
      Remove-Item -Force -LiteralPath $File
      Get-Item -LiteralPath "$File.new" -ErrorAction SilentlyContinue | Remove-Item -Force
      if (-not (Get-ChildItem -Force -LiteralPath $Dir -ErrorAction SilentlyContinue)) { Remove-Item -Force -LiteralPath $Dir }
      [Console]::Out.WriteLine('Deleted. No key is stored on this PC any more.')
    } else {
      [Console]::Out.WriteLine('No key was stored. Nothing to delete.')
    }
    exit 0
  }
  'Status' {
    if (Test-Path -LiteralPath $File) { [Console]::Out.WriteLine('A key is stored (saved ' + (Get-Item -LiteralPath $File).LastWriteTime.ToString('yyyy-MM-dd HH:mm') + ').'); exit 0 }
    [Console]::Out.WriteLine('No key is stored.'); exit 1
  }
  'Where' { [Console]::Out.Write($Dir); exit 0 }
  'Read' {
    if (-not (Test-Path -LiteralPath $File)) { [Console]::Error.WriteLine('no_key'); exit 3 }
    try {
      $secure = ConvertTo-SecureString -String ([IO.File]::ReadAllText($File).Trim())
    } catch {
      [Console]::Error.WriteLine('key_unreadable'); exit 4   # another Windows user, or another PC
    }
    $plain = Get-PlainText $secure
    [Console]::Out.Write($plain)
    $plain = $null
    exit 0
  }
}
