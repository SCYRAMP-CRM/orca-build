# Orca browser releases

Edit and commit code in `orca-dev`. On port 16789, `/web-index.html` connects to
the Dev runtime for terminals, agents, and host projects. At
`/preview/web-index.html`, Dev opens without pairing and creates folder projects
in browser storage. The preview retains its existing browser projects. Refresh
either page after the frontend rebuilds.

`orca-build` serves the released browser bundle and headless runtime. Its
`RELEASE.json` records the active source commit and artifact path. The employee
site keeps the same address through releases.

## Stage and publish

Run these from `orca-dev` on the Linux host:

```bash
bash release-browser.sh stage HEAD
bash release-browser.sh publish <commit-printed-by-stage>
```

Stage builds the committed Git revision in a temporary checkout and verifies the
browser and server bundles. It places the release under `orca-build/out/releases`
without restarting the employee site. Publish is the explicit production
cutover. It restarts the production runtime with its existing profile, checks the
new runtime and site, then updates `RELEASE.json`. If startup fails, it attempts
to restart the preceding release. Plan for a short interruption during publish.

The workflow targets this host's systemd user services and private Tailscale
addresses. It publishes locally.

## Pair a browser

Run `bash pair-browser.sh dev` for Dev or `bash pair-browser.sh build` for the
employee site from `orca-dev` on the server. Paste the printed `orca://pair`
URL into the site's pairing field, or open the printed browser link on the
device you want to pair. Grant production pairing only to people authorized
to use the host's terminal and projects.
