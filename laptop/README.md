# Bhole AI Build on your Windows laptop

## First launch

From PowerShell on your laptop, clone Bhole AI Build and run its launcher.

```powershell
git clone https://github.com/SCYRAMP-CRM/orca-build.git
Set-Location orca-build
.\laptop\Start.cmd
```

The launcher uses the bundled Windows x64 runtime and opens Bhole AI in your browser. Keep the terminal window open while you work. The default local address is `http://127.0.0.1:16788/orca`.

Bhole AI stores this launcher's profile under `%LOCALAPPDATA%\OrcaLaptopBuild\profile`. Sign in to Claude or Codex on the laptop when prompted by the provider.

## Get the next Build

In Bhole AI, open **Update**, select **Check for updates**, then select **Update** when a new revision is available. Bhole AI updates this checkout from GitHub and restarts the local server. Finish any running chats or terminal work before updating.

You can also stop Bhole AI with Ctrl+C in the launcher window, then pull and start it from the checkout root.

```powershell
git pull --ff-only
.\laptop\Start.cmd
```

`laptop/RELEASE.json` records the source revision and platform. `laptop/SHA256SUMS` records the hashes of the bundled files.
