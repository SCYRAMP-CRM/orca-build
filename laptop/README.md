# Orca Build on your Windows laptop

## First launch

From PowerShell on your laptop, clone Orca Build and run its launcher.

```powershell
git clone https://github.com/SCYRAMP-CRM/orca-build.git
Set-Location orca-build
.\laptop\Start.cmd
```

The launcher uses the bundled Windows x64 runtime and opens Orca in your browser. Keep the terminal window open while you work. The default local address is `http://127.0.0.1:16788/orca`.

Orca stores this launcher's profile under `%LOCALAPPDATA%\OrcaLaptopBuild\profile`. Sign in to Claude or Codex on the laptop when prompted by the provider.

## Christopher mode

Select **Christopher** beside **Update**, then **Switch to Christopher mode**. Sign in with your CRM account. Christopher mode opens at `http://127.0.0.1:16790/orca` with its own workspace, which starts empty. Its chats and bots are stored under `%LOCALAPPDATA%\OrcaLaptopBuild\profile-Christopher` and stay there between launches.

Your standard Orca keeps running at `http://127.0.0.1:16788/orca`, and its chats are not moved or changed. Use **Back to standard Orca** to return to it. Signing in is required again after Orca restarts. Agentic mode is not available yet.

## Get the next Build

In Orca, open **Update**, select **Check for updates**, then select **Update** when a new revision is available. Orca updates this checkout from GitHub and restarts the local server. Finish any running chats or terminal work before updating.

You can also stop Orca with Ctrl+C in the launcher window, then pull and start it from the checkout root.

```powershell
git pull --ff-only
.\laptop\Start.cmd
```

`laptop/RELEASE.json` records the source revision and platform. `laptop/SHA256SUMS` records the hashes of the bundled files.
