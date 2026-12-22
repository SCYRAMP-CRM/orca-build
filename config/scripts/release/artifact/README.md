# Release to Prod: compile once, publish, Build downloads it

Dev's private repository is never published. `SCYRAMP-CRM/orca-build` is public, so a release adds **one snapshot
commit** on top of what is already there, holding the source files of the Dev revision the owner clicked. Dev's history
stays private.

## What happens when the owner clicks the button

1. The Dev screen (Tailscale address, port 16789) posts `/orca-release` to the Dev connector. The connector forwards
   it to the release service on 127.0.0.1:16794 only when the signed-in owner enters from the Tailscale ingress,
   the same rule as `/orca-connect`.
2. **Refusals before any compile** (`checkReleasable`): Build must run something that is on GitHub `main`; the Dev commit
   must contain what is already released (so no feature is lost); `orca-build-release.json` must be acceptable.
3. **Snapshot** (`snapshot`): the Dev tree, minus the folders in `public-exclude.json`, becomes one commit whose parent is the
   current `main`. The files that changed since `main` are searched for secrets, private keys, tokens, this
   computer's user and host names, and every line of the owner's deny file. Any finding stops the release and the
   screen names the rule and the file (never the value).
4. **Compile** once on this PC with `update-build.ps1 -Action stage` from that snapshot commit.
5. **Pack and search again** (`pack`): the compiled folder is searched with the same rules, then packed into a manifest with a
   hash per file plus one gzip stream.
6. **Publish**: the tag is pushed, the manifest and pack are attached to a GitHub release, then `main` moves. The download
   exists before `main` points at it, so Build never sees a version it cannot fetch.
7. In Build, **Update** sees the new `main`. On this PC the compiled folder already exists, so Update only switches. On
   another PC it downloads the pack, checks every hash, installs it without compiling and verifies it. If the new server does
   not start, or its files do not match, Update goes back to the previous release by itself. **Rollback** returns to the previous
   release at any time (`update-build.ps1 -Action rollback`).

## Keeping Dev level afterwards

The snapshot is not part of Dev's history. After each release, in the Dev branch:

```sh
git fetch <orca-build remote or the Dev repo itself> refs/orca-releases/<first 8 of the release commit>
git merge -s ours --no-edit <release commit>
```

`-s ours` keeps every Dev file as it is and only records that the release commit is merged. A hotfix made straight on
orca-build then merges into Dev without conflicts against Build's old history. The service creates
`refs/orca-releases/<8>` in the checkout it releases from. `windows-update-proof/prove-release-to-prod.mjs` runs
this step and merges a sample hotfix.

## What is never published

- `public-exclude.json` lists folders that stay out of the public snapshot. Today: `config/scripts/browser-crm-gate/`
  (the Dev connector for this computer; it names this computer's Tailscale host). Build does not use it.
- Everything else Dev has (Features, Moving Parts, the CRM pages, the MCP server) is published.
- The scan blocks, with the file named on the screen: `.env`, `.npmrc`, `.netrc`, `auth.json`, private keys, `*.pem`, `*.key`,
  `*.pfx`, databases, logs, and values shaped like GitHub, Anthropic, OpenAI, AWS, Slack, Google or signed tokens
  and database URLs with a password. Names the owner lists in the deny file (one per line) and this computer's
  user name, host name and home folder are blocked too.

## Turn it on (owner's yes; nothing here has been done on the live PC)

1. Copy `config/scripts/release/artifact/*.mjs` (not the test) to `orca-build\app\support\artifact\`.
2. Copy `config/scripts/release/operations/orca-windows-build-update.mjs` to `orca-build\app\support\release\`, and add to
   `browser-update.config.json` the keys `artifactCli` (the copied `release-artifact-cli.mjs`) and `artifactSource`
   (`https://github.com/SCYRAMP-CRM/orca-build/releases/download`). Restart only the update service (16793).
3. Write `release-to-prod.config.json` (keys below), then start `node release-to-prod-service.mjs release-to-prod.config.json`
   the way the update service is started. Keep its output in a log file.
4. Dev connector: it must be a release that has the `/orca-release` route. Copy the 14 `.mjs`/`.cjs` files of
   `config/scripts/browser-crm-gate/` at the released Dev commit into a new folder under
   `AppData\OrcaBrowserWin\support\crm-browser-gate\releases\`, then stop the identity-verified old connector (the process in
   `crm-browser-gate\run\dev-gate.pid.json`) and start the new one with the same arguments as `dev-gate.spec.json`
   with the new folder. No Tailscale change is needed: the `/` mount already carries `/orca-release`.
5. Put the owner's private names (emails, tailnet name, other computers' names) in the deny file, one per line.

Keys of `release-to-prod.config.json`: `root` (orca-build\app), `checkout` (the Dev worktree to release from), `remote`, `repo`,
`gitExe`, `ghExe`, `powershellExe`, `bootstrapConfig`, `workDir`, `denyFile`, `ownerLogin`, `port`. `testAssetsDir` replaces the GitHub
release with a folder and is refused next to a github.com remote.

To turn it off: stop the release service (the button says it is not available) and remove the two keys from
`browser-update.config.json` (Update compiles as before).

## What was proven, and how to repeat it

- `node --test config/scripts/release/artifact/release-artifact.node-test.mjs` (10 tests, local mock only).
- `node config/scripts/release/windows-update-proof/prove-release-to-prod.mjs --commit <Dev commit> --released <orca-build main commit>`
  runs the whole flow on a disposable copy of Build with a bare folder as orca-build. See `windows-update-proof/README.md`.
