# Launcher and updater changes for the watchdog (item 438)

`support\orca-win.ps1` and `support\release\update-build.ps1` live in the installed app folder, not in
this repository. `launcher-and-updater.patch` adds to them:

- a stop asks the server to stop by itself (30 s), then ends it as before;
- run by a chat of the server itself (a script below it), start, stop and update are handed to the
  watchdog, because the stop would end the script; `stop -KeepDaemon` counts as a restart. With no
  watchdog, or no answer from it, they run as before. Such a script never asks the server to stop
  by itself: the server takes it down on leaving, so the stop is refused there as it is today.

Apply from the app folder: `git apply -p1 launcher-and-updater.patch`. Way back: the same with `-R`.
