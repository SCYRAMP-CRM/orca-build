# Interactive proof of the key tool (item 357): starts the real .cmd files in a real console window, types into them
# with console key events (no focus needed, nothing on any command line), and checks the result.
# Uses a made-up key and a scratch key folder (ORCA_VOICE_KEY_DIR), so the real %LOCALAPPDATA%\OrcaVoice is never touched.
param([Parameter(Mandatory = $true)][string]$Scratch)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class ConKeys {
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)] public struct INPUT_RECORD { [FieldOffset(0)] public ushort EventType; [FieldOffset(4)] public KEY_EVENT_RECORD KeyEvent; }
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)] public struct KEY_EVENT_RECORD { [FieldOffset(0)] public int bKeyDown; [FieldOffset(4)] public ushort wRepeatCount; [FieldOffset(6)] public ushort wVirtualKeyCode; [FieldOffset(8)] public ushort wVirtualScanCode; [FieldOffset(10)] public char UnicodeChar; [FieldOffset(12)] public uint dwControlKeyState; }
  [DllImport("user32.dll")] static extern short VkKeyScan(char c);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool WriteConsoleInput(IntPtr h, INPUT_RECORD[] r, uint n, out uint written);
  public static void Send(uint pid, string text) {
    FreeConsole(); if (!AttachConsole(pid)) throw new Exception("attach failed " + Marshal.GetLastWin32Error());
    IntPtr h = CreateFile("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); if (h == (IntPtr)(-1)) throw new Exception("CONIN failed " + Marshal.GetLastWin32Error());
    foreach (char c in text) {
      var recs = new INPUT_RECORD[2];
      for (int i = 0; i < 2; i++) { recs[i].EventType = 1; recs[i].KeyEvent.bKeyDown = i == 0 ? 1 : 0; recs[i].KeyEvent.wRepeatCount = 1; recs[i].KeyEvent.UnicodeChar = c; ushort vk = (ushort)(c == '\r' ? 13 : (VkKeyScan(c) & 0xff)); recs[i].KeyEvent.wVirtualKeyCode = vk; recs[i].KeyEvent.wVirtualScanCode = (ushort)MapVirtualKey(vk, 0); }
      uint w; WriteConsoleInput(h, recs, 2, out w); System.Threading.Thread.Sleep(5);
    }
    FreeConsole();
  }
}
'@
$fake = 'sk-ant-api03-MADEUP-interactiveTest9f8e7d6c5b4a'
$dir = Join-Path $Scratch 'lad'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$realKeyDir = $env:ORCA_VOICE_KEY_DIR
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$tool = Join-Path $here 'key-tool'
function Run-Cmd([string]$name, [string]$typed) {
  $env:ORCA_VOICE_KEY_DIR = (Join-Path $dir 'OrcaVoice')
  try { $p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', ('"' + (Join-Path $tool $name) + '"') -WindowStyle Minimized -PassThru } finally { $env:ORCA_VOICE_KEY_DIR = $realKeyDir }
  # Wait until the .cmd has started its PowerShell (a loaded PC can take several seconds), then give the prompt a moment to appear.
  $until = (Get-Date).AddSeconds(40)
  while ((Get-Date) -lt $until -and -not (Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.Id) and Name='powershell.exe'")) { Start-Sleep -Milliseconds 200 }
  Start-Sleep -Seconds 3
  if ($typed) { foreach ($t in @($typed)) { [ConKeys]::Send([uint32]$p.Id, $t); Start-Sleep -Milliseconds 800 } }
  [ConKeys]::Send([uint32]$p.Id, "`r")   # the "press any key" at the end
  if (-not $p.WaitForExit(30000)) { $p.Kill(); throw "$name did not finish" }
}
$file = Join-Path $dir 'OrcaVoice\claude-api-key.dpapi'
$fail = 0
function Check([bool]$ok, [string]$what) { if ($ok) { "PASS $what" } else { "FAIL $what"; $script:fail++ } }

Run-Cmd 'set-claude-api-key.cmd' ($fake + "`r")
Check (Test-Path $file) 'set .cmd saved a file with the hidden prompt'
$read = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $tool 'claude-api-key.ps1') -Action Read -Dir (Join-Path $dir 'OrcaVoice')
Check ($read -eq $fake) 'the key typed into the hidden prompt reads back exactly'
$blob = [IO.File]::ReadAllText($file)
Check (-not $blob.Contains($fake)) 'the file does not contain the key in plain text'
$hist = Join-Path $env:APPDATA 'Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt'
Check (-not ((Test-Path $hist) -and ([IO.File]::ReadAllText($hist).Contains($fake)))) 'the key is not in the PowerShell history'
Run-Cmd 'set-claude-api-key.cmd' ("short`r")
$read2 = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $tool 'claude-api-key.ps1') -Action Read -Dir (Join-Path $dir 'OrcaVoice')
Check ($read2 -eq $fake) 'a too short entry does not replace the saved key'
Run-Cmd 'remove-claude-api-key.cmd' $null
Check (-not (Test-Path $file)) 'remove .cmd deletes the file'
Check (-not (Test-Path (Join-Path $dir 'OrcaVoice'))) 'remove .cmd also removes the empty folder'
$all = Get-ChildItem -Recurse -Force -File $Scratch -ErrorAction SilentlyContinue | Where-Object { [IO.File]::ReadAllText($_.FullName).Contains($fake) }
Check (-not $all) 'the made-up key is in no file of the scratch folder'
if ($fail) { "FAILED: $fail"; exit 1 } else { 'ALL PASS'; exit 0 }
