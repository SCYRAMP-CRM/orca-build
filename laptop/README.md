# Orca Build on your Windows laptop

## First launch

Sign in to GitHub with an account that has access to the private Build repository. From PowerShell on your laptop, run:

```powershell
git clone https://github.com/SCYRAMP-CRM/orca-build.git
Set-Location orca-build
.\laptop\Start.cmd
```

The launcher starts Orca on this PC with the bundled Windows x64 runtime and opens your default browser. The default address is `http://127.0.0.1:16788/orca`. The terminal shows the active address. Keep that window open while you use Orca.

Orca stores this launcher's profile in `%LOCALAPPDATA%\OrcaLaptopBuild\profile`. Sign in to Claude or Codex on the laptop when prompted by the provider.

## Get the next Build

Stop Orca with Ctrl+C in the launcher window. From the checkout root, pull the new snapshot and start again.

```powershell
git pull --ff-only
.\laptop\Start.cmd
```

The build is compiled from Orca Dev before publication. `laptop/RELEASE.json` records the source revision and platform. `laptop/SHA256SUMS` records the hashes of the bundled files.

To choose another local port, run `.\laptop\Start.cmd -Port 16790`.
