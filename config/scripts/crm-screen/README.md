# CRM screens: the calls and the page server, shared by Orca Dev and Orca Build

These files are the ones Orca Dev's connector runs for the CRM's own screens at `/sam-crm`
(`config/scripts/browser-crm-gate`, commit 4649f8786 of `no-pairing-dev`), byte for byte. They are here, outside the
connector's folder, because that folder is left out of a public release and Orca Build needs the same code.

- `sam-crm-paths.mjs`: the addresses (`/sam-crm`, `/sam-crm/api`).
- `sam-crm-api.mjs`: the one list of CRM calls the screens may make, and how a call is passed on (own CSRF token, no cookie
  from the page, no CRM cookie back). It is not widened for Build, with one exception (step 5): the Subscriptions page may
  call `org/claude-pool/me` (GET) and the three admin calls (`admin/overview` GET, `admin/subscriptions/:id` PATCH,
  `admin/people/:userId` PUT) and the subscription list it edits (`org/claude-subscriptions` GET and POST,
  `org/claude-subscriptions/<uuid>` PATCH and DELETE), never `/leases` or `claude-subscriptions/mine/credential` (those answers
  carry a token), the caps or the access block. **This file therefore no longer has the
  same blob id as Dev's copy**: Dev needs the same list (see the step 5 report) before the two are one file again.
- `sam-crm-runtime.mjs` and `sam-crm-next-worker.cjs`: start the packaged CRM pages (a Next.js server) on a private named
  pipe, serve their static files and put the answers in the page's own security policy.
- `sam-crm-upload.mjs`: the CRM's upload to its Drive folder.
- `local-bind-script.mjs`: the script that adds the page's own second value to every same-origin call.

What is not here and never in a release: the CRM screens package itself (built from the CRM's front-end repository, a private
repository) and that repository's source. Orca Build names a package in `<profile>/crm-screens.json`
(`src/main/runtime/rpc/transports/websocket/crm-screen`). Nothing in this folder changes unless that file exists.

- `install-crm-screens.mjs`: the one-time step on a computer: copies one built package into the profile folder
  (`<profile>/crm-screens/packages/<id>`) and writes `<profile>/crm-screens.json` last. `--off` renames that file away,
  `--status` says what is on. Nothing is restarted.

Five of the six files above (all but `sam-crm-api.mjs`, see above) have the same git blob ids as
`config/scripts/browser-crm-gate` in `no-pairing-dev` 4649f8786: `git rev-parse <commit>:<path>` gives the same id on both
sides.

For Dev to use this folder later, its `sam-crm-*.mjs` and `local-bind-script.mjs` become one-line re-exports of these files.
The behaviour does not change; see `local-cache/i308-crm-screens/report.md`.
