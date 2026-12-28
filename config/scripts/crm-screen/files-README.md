# Files page (`/files`)

A page of Orca's web app for the CRM's project files: browse, open, download, and save a **new version**. Nothing can be
deleted, renamed or moved from it: the server has no route for that, only `GET` and one `PUT` (a new version), and the list of
CRM calls it may make (`files-crm.mjs`) holds no delete, rename, move or overwrite.

Server side (shared by Orca Build and Orca Dev, plain files in this folder):
`files-routes.mjs` (the routes), `files-projects.mjs` (project access and who may change), `files-crm.mjs` (CRM calls),
`files-store.mjs` (where bytes come from and go), `files-mapping.mjs`, `files-settings.mjs`.
Build mounts it in `src/main/runtime/rpc/transports/websocket/crm-screen/files-screen.ts` with the localhost CRM sign-in.
Dev mounts it in `config/scripts/browser-crm-gate/files-mount.mjs` (`--files-settings-dir <folder>`).

## The two switches (owner; both off until turned on)

`files-page.json` in the profile folder (Dev: the `--files-settings-dir` folder):

```json
{ "show": true, "allowSaving": false }
```

`show`: the page exists and is listed in the menu next to CRM. `allowSaving`: the server accepts new versions; with it off the
server refuses every write, whatever the page shows. A broken file turns both off. Changes apply within a few seconds.
`node config/scripts/crm-screen/files-page-settings.mjs --dir <folder> --show on --saving off` writes the file.

## The folder list

`files-mapping.json` next to it. Without the file the list is just Projects.

```json
[{ "name": "Projects", "source": "crm-projects" }]
```

Add an entry with another `name` to add a folder (`source` today: `crm-projects`, every project the CRM shows that person).
Names: 1 to 64 characters, no `/ \ : * ? " < > |`, each different. A bad entry is named on the page; the good ones stay.

## Who may see and change

- Sees: the projects the CRM lists for that person. A project they may not open shows locked.
- Changes (asked again on every request): only an organisation admin or staff seat, in a project they may open, and one of:
  admin or head, the project's manager, a share with the file-edit right, a hierarchy update right on the project's own node (or
  the whole organisation), or a project open to the whole organisation (public, or scoped to the organisation). Client seats and
  advertisers never change anything. A view-only share changes nothing in a closed project.
- A save names the copy it started from; if the CRM's copy changed meanwhile the answer is 409 with the name of the person who
  saved, and nothing is written. The replaced copy stays as an earlier version that can be downloaded.
- Downloads use a one-use ticket (asked for with the page's second value); a Google Drive or Backblaze B2 copy is streamed from
  its storage, any other address is left to the CRM's own file route.
