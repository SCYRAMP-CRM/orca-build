# Private item 3 MCP parity checkpoint

Source base: `d7f82e7b`. Current CLI comparison base: `a73a4415`. This file records source decisions for later replay onto a clean current base; it does not authorize a new tool or change host behavior.

## Priority operation gaps

| CLI path | Source finding | Next step |
| --- | --- | --- |
| `orchestration worker-retain` | Same `orchestration.workerRetain` handler as `worker-keep-open`; existing MCP `keep_worker_open` calls it. | Mark as alias after receipt comparison. |
| `orchestration deny` | CLI sends `orchestration.approvalAnswer` with `decision: deny`; existing `answer_worker_approval` checks an authentic open report and lets the person select a permitted decision. | Keep human decision policy; test the deny choice and exact replay receipt. Do not add an unconfirmed agent-side denial by name alone. |
| `orchestration inbox` | Host `orchestration.inbox` reads historical mail, optionally scoped to a terminal or Run; it can read beyond the calling bot's mailbox. | Owner-only tool with verified owner grant, bounded limit, exact Run/terminal selection and no bot discovery. Test owner read and bot denial. |
| `agent hooks prepare-codex` | Best-effort WSL wrapper preparation; native call is a no-op. | Keep in manual CLI and WSL launch lifecycle, outside ordinary agent catalog. |
| `agent hooks status/on/off` | Local managed hook installation and offline settings behavior; cannot be represented by an ordinary remote RPC alone. | Keep manual CLI, or design an owner Settings action with explicit local confirmation. |
| `agent installed` | Host `preflight.installedAgents` reads enabled agent inventory for an optional exact workspace host. | Owner-only typed operation; preserve disabled-agent filtering and cross-host refusal. |
| `agent models` | Host `preflight.agentModels` or `agentSession.modelCatalog` reads a selected native provider, with workspace placement, signed-out and timeout errors. | Owner-only typed operation; preserve agent eligibility, host selection, wait and exact failure codes. |

## Persistent local connection contract

The provider's MCP stdio server already persists, but `RuntimeClient` opens a new named pipe or Unix socket for each RPC. The runtime accepts multiple NDJSON requests on one socket and routes responses by ID. A private MCP-only transport can reuse that socket while leaving the manual CLI transport unchanged.

The first source increment adds `PersistentLocalRuntimeTransport` and opts it in through `AdmittedRuntimeClient` only. `RuntimeClient` still performs metadata lookup, source fencing, orchestration preflight and mutation recovery per call; calls with a status-based request selector use the established one-call transport. The transport pins the endpoint and runtime ID, reuses one socket, checks frame size and response ID, refreshes keepalive timeouts, and classifies pre-send versus uncertain failures. It serializes one request at a time, matching the admission queue. Cancellation handling and runtime behavior remain to be verified and completed in the measured slot; this source increment must not be packaged or deployed before those cases pass.

The separate compatibility increment registers `list_orchestration_inbox` for an authenticated owner only. It requires a local caller, limits each read to at most 200 rows, passes exact terminal and Run selectors to the existing host RPC, and rejects a host that ignores the requested Run. The bot catalog omits it; the catalog assertion is added for the later focused test run. The model and hook paths above remain unimplemented pending their host and confirmation policy review.

Before each call, refresh the protected caller grant through `OrcaControlAdmission`; retain the current expected session or terminal and owner/bot principal check. Re-read trusted runtime metadata and recheck its source fence. A cached connection is usable only when its runtime ID and endpoint match; replacement closes it and refuses in-flight mutations as uncertain. Route every response by request ID, validate each envelope and runtime ID, apply the same frame size and timeout rules, and remove a call's pending entry on abort. Socket close rejects every pending call with the existing recovery classification; durable writes keep their original orchestration request ID and replay-only path. No request can inherit another caller's admission context. The first implementation should opt in only from `AdmittedRuntimeClient` and keep `RuntimeClient`'s ordinary path for CLI commands.

## Focused verification plan for measured slot

1. In isolated local socket fixtures, exercise two concurrent replies out of order, keepalives, cancellation, malformed and mismatched frames, idle close, runtime replacement, and a mutation whose reply is lost after dispatch. Assert exactly one effect after replay.
2. Through the protected MCP entry, test valid owner and bot discovery, missing, expired and mismatched grants, revocation between catalog and call, and separate scopes for concurrent callers. Test the inbox and agent inventory methods with exact host and Run selection before registration.
3. Against one matching private Windows source build and disposable profile, run Codex and Claude fresh and resumed discovery and common calls. Measure cold and warm median and p95 for reads, mutations, sequences and refused calls, comparing old short socket and new persistent socket paths. Record process count, cores, memory and scratch use.
4. Keep macOS, Linux, WSL and private CI stopped under item 31. No shared runtime, install, release or publication step belongs in this slot.

## 21 December update

- Speed test: MCP 3-4 ms per call at the median on an open connection; CLI as agents launch it 260-530 ms. Report: `orca-dev/Final Files/item3-speed/report.md`. Harness: `tests/tools/item3-speed`.
- `agent installed`, `agent models` and `worktree ps` now have owner-only tools (`list_installed_agents`, `list_agent_models`, `list_workspace_activity`) sharing the CLI's own reads. Bots keep the catalog they had.
- `orchestration worker-retain` is the CLI alias of keep-open (`keep_worker_open`); `orchestration deny` is covered by `answer_worker_approval`. `agent hooks` stays manual.
- Persistent connection: connect time limit, restart wait on a refused connect, and release after 5 s idle (the host reaps at 30 s and serves 32 sockets). Fixture tests in `persistent-local-transport.test.ts`.
- Current Dev `d38dff6a` is merged on branch `item3-mcp-on-dev`. Dev added no CLI command or option since the inventory.
- Still open: cancellation of an in-flight local call (the one-call transport has none either); replay proof for a lost mutation reply against a real host; cold/warm writes, sequences and refusals; fresh and resumed Codex and Claude chats on the merged build; flag-by-flag effect parity for the candidates marked in `baseline.md`; native Windows package.
- Windows-only test failures that also occur on Dev: Antigravity brief-pointer expectations and the symlink ACL case (no symlink privilege).

## 21 December, after the 11 PM restart

- `find_orca_commands` and `run_orca_command` (owner only) run the CLI's own parser and handler in the MCP server over the admitted connection, for commands without a typed tool: browser, computer, emulator, plugin, webhooks, files, workspace cleanup, diagnostics and `agent show`, `bot look-around set`, `bot tools`, `bot tools rm`, `linear list`, `repo set`. Committed at 9c1ed9da; type check, tests and a real call are still to run in the heavy slot.
- Kept out: accounts, auth, Google and Orca sign-in, `linear connect`, speech key, `bot tools add|connect` (credentials); `pair`, `serve`, managed server, SSH target removal, terminal daemon, VM (lifecycle); `mcp`, agent hooks and teams; `plugin dev watch` (never ends). Whether agents should get any of these as tools is an owner decision.
- Bots do not get the two tools. Giving them to bots needs a permission review first.
- To reach Dev: merge `item3-mcp-on-dev` into `desktop-dev` (6 shared files had uncommitted Dev edits on 21 December), then release a new Build with the owner's click, since the changes are backend.

## 21 December, about midnight

- Branch `item3-mcp-level` = item 3 merged onto `item163e-dev-level` (live Build code), tip 247a0376d and later.
- Gap list (`orca-dev/Final Files/item3-mcp-gaps/gap-list.md`, generator `tests/tools/orca-mcp-coverage`): 461 commands, 295 typed, 107 bridged, 59 kept out, 0 without a route.
- MCP server and tool list are built to `out/mcp/`; the headless host starts chats from it and falls back to the CLI bundle.
- Passed: 355 tests (3 Windows-only failures shared with Dev), command-line type check, Claude fresh and resumed chats, real calls through `out/mcp`. Median write 37 ms against 330-580 ms by CLI.
- Not run: full server type check (needs about 28 GiB free commit; stopped by the watcher at 6.7), Codex chats since the merge, an orcad or desktop package.
- Seen for part E: the level branch imports `OpenChatFromLink` twice (fixed here only); in a brand new profile a bot Home chat is refused until the Agents service starts.

