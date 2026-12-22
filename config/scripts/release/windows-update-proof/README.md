# Windows Update and rollback proof

Runs the installed Windows updater on a disposable copy of the installed Build under
`orca-dev\Testing Environment`, with its own folders, ports, profile and mock release remote.
The live Build and Dev are only read.

```sh
# The release GitHub offers right now, with the updater as installed
node config/scripts/release/windows-update-proof/prove-update.mjs --from-github --release <commit> --min-free 13
# A synthetic test release, a candidate updater change, npm unreachable
node config/scripts/release/windows-update-proof/prove-update.mjs --patch <file> --block-registry
# Also the download-and-install mode (needs config/scripts/release/artifact)
node config/scripts/release/windows-update-proof/prove-update.mjs --artifact <repo>
```

About 9 minutes plus any wait for memory, then about 5 minutes to delete the copy; peak 5 to 6 GiB.
The report is written to `Testing Environment\update-proof-<name>.txt`. A failed run keeps the copy.

It cannot prove: a clean PC (this PC's tools and package caches are copied), a click in the UI or
the Tailscale front, chats and agents surviving the restart, restart after a reboot, or a real
GitHub release download (the prebuilt release comes from a local folder).

## Results, 21 to 22 December 2026

- Installed updater, 8a3779e7 to f8a4e0a0 fetched from GitHub: update 4 min 7 s, server
  unreachable 6 s, rollback 37 s, failed start restored, failed build kept the running version.
- `update-build-watcher-reuse.patch` (not installed): update passed with npm blocked for the server
  build and with no `.git` in the installed release.
- `release-artifact-carry-watcher.patch` (for the prebuilt release list, not merged): without it, a
  compile on top of a downloaded release fails at `build:orcad`; with it, it passed with npm blocked.

The first run with `--artifact` stopped in the script's own mock remote, which was then fixed. The
prebuilt release steps were run by resuming that copy, not yet in one uninterrupted run.

## Watcher reuse for the live update script, 22 December 2026

`update-build-watcher-only.patch` is just the file watcher part of `update-build-watcher-reuse.patch`
(9 added lines in `support/release/update-build.ps1`, which lives in the orca-build repository, not in
this one). The update copies the watcher package already in the current Build into the new release, and
the orcad builder still checks it and downloads only if it does not match. Private runs of the installed
updater, 8a3779e7 to f8a4e0a0 from GitHub, one at a time:

- Without the patch, npm blocked: the update fails at `build:orcad` in `materializeWatcherPackage`
  (the 21 December failure), and the running Build is kept.
- With the patch, npm blocked: update 202 s, rollback 29 s, failed start put back, failed build kept
  the running version. No download was needed.
- With the patch, watcher removed from the installed release, npm open: the update still passed
  (397 s); the builder downloaded the package itself.
