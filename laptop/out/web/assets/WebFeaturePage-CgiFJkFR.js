import{i as e}from"./rolldown-runtime-9C0vUP4u.js";import{Ao as t,Mo as n,No as r,Vo as i,Xo as a,Yo as o,_ as s,a as c,co as l,do as u,g as d}from"./agents-api-Bjze-uRp.js";import{$Gt as f,Bh as p,DGt as m,Gn as h,HWt as g,IWt as _,Ih as v,JGt as y,Mh as b,Mj as x,NWt as S,Nh as C,PGt as w,Ph as T,QWt as E,SGt as D,VGt as O,XWt as k,aKt as A,ac as j,cGt as M,dGt as N,dKt as P,dg as F,fg as I,jGt as L,jh as R,lC as z,mg as B,nGt as V,oGt as H,pg as U,qGt as W,qWt as G,sC as K,uKt as q,vWt as J,zh as ee}from"./web-index-DTrmkGs5.js";import{i as te,n as Y,r as X,t as ne}from"./tabs-n4JXjg5v.js";import{t as re}from"./arrow-right-CVj-UqBv.js";import{t as ie}from"./monitor-XBthm3qg.js";import{E as ae,O as oe,c as se,f as ce}from"./delete-agent-history-search-DWP_pkXF.js";import{i as le,r as ue,t as de}from"./bot-app-catalog-whOT_8yi.js";import{n as fe}from"./bot-connectors-CmwRMERo.js";import{n as pe}from"./quick-actions-CTzxhVou.js";import{Jt as me,t as he}from"./useSettingsNavigationMetadata-D2ZJYGw3.js";import{t as ge}from"./feature-wall-tiles-Ca1zQILR.js";import{t as _e}from"./panel-right-l-CsXj7C.js";import{t as ve}from"./layout-template-CQZNWt_d.js";import{t as ye}from"./hard-drive-DQ6wqEjG.js";import{t as be}from"./arrow-down-DVU6rZ7_.js";import{t as xe}from"./user-round-BqDMWGgJ.js";import{p as Se}from"./useShortcutLabel-CVDqcrEc.js";import{t as Ce}from"./card-DmNOOJKU.js";var Z=e(a()),Q=o();function we(e){return{5:e(`web.movingParts.namesTitle`,`Chat and workspace names in the database`),6:e(`web.movingParts.storageStepTitle`,`Add object storage and show what is synced`),7:e(`web.movingParts.forkTitle`,`Fork anyone\u2019s chat from its synced copy`),8:e(`web.movingParts.computersTitle`,`Find your computers running Orca`),9:e(`web.movingParts.continueTitle`,`Continue a chat from a different machine`),10:e(`web.movingParts.botsTitle`,`Bots and skill injection into chats`)}}function Te(e){return{5:e(`web.movingParts.namesShort`,`Names in database`),6:e(`web.movingParts.objectStorage`,`Object storage`),7:e(`web.movingParts.forkShort`,`Fork a chat`),8:e(`web.movingParts.computersShort`,`Your computers`),9:e(`web.movingParts.continueShort`,`Continue a chat`),10:e(`web.movingParts.botsShort`,`Bots and skills`)}}function Ee(e,t){switch(e){case 5:return[{title:t(`web.movingParts.chatName`,`Chat name`),description:t(`web.movingParts.chatNameDescription`,`The database keeps the name of each chat.`)},{title:t(`web.movingParts.workspaceName`,`Workspace name`),description:t(`web.movingParts.workspaceNameDescription`,`The database keeps the name of the workspace that holds the chat.`)},{title:t(`web.movingParts.namesPath`,`Computer to CRM`),description:t(`web.movingParts.namesPathDescription`,`To be executed: you sign in to the CRM on a computer\u2019s Orca screen, and that computer then sends its list to your account. It keeps a copy and sends changes when it is back online. A computer linked earlier with a one-time code keeps sending.`)},{title:t(`web.movingParts.devicesUnderName`,`Devices under your name`),description:t(`web.movingParts.devicesUnderNameDescription`,`To be executed: the device name is saved with each chat. The computer is registered under the CRM user when the person presses \u201CAdd this device\u201D in Orca web after signing in, and again whenever a chat of that computer is created. The User-wise devices page in Orca\u2019s own CRM tab lists them by person; the same page is also planned inside SamCRM itself (its own sidebar option, built and tested privately, not live). No polling, no online or offline state (that stays in Step 8), and no SamCRM front-end change. The earlier plan of a grant that each computer asked for every 10 seconds is dropped.`)},{title:t(`web.movingParts.namesOnly`,`Names only`),description:t(`web.movingParts.namesOnlyDescription`,`The database keeps the two names, with the chat\u2019s ID, its computer and when it was last active. Chat messages do not go in the database.`)}];case 6:return[{title:t(`web.movingParts.objectStorage`,`Object storage`),description:t(`web.movingParts.objectStorageDescription`,`Google Drive holds the JSONL file of each synced chat.`)},{title:t(`web.movingParts.localAndSynced`,`Local and synced`),description:t(`web.movingParts.localAndSyncedDescription`,`The chat is on this computer and its JSONL file is also on Drive.`)},{title:t(`web.movingParts.localOnly`,`Local only`),description:t(`web.movingParts.localOnlyDescription`,`The chat is on this computer and has no copy on Drive.`)},{title:t(`web.movingParts.stillOpen`,`Still to decide`),description:t(`web.movingParts.syncOpenDescription`,`Which chats sync, and when.`)}];case 7:return[{title:t(`web.movingParts.syncedSource`,`Synced copy`),description:t(`web.movingParts.syncedSourceDescription`,`Forking reads the JSONL file on Drive, so the chat has to be synced first.`)},{title:t(`web.movingParts.anyonesChat`,`Anyone\u2019s chat`),description:t(`web.movingParts.anyonesChatDescription`,`You can fork another person\u2019s synced chat, not only your own.`)},{title:t(`web.movingParts.yourFork`,`Your fork`),description:t(`web.movingParts.yourForkDescription`,`You get your own copy to continue. The original chat is not changed.`)}];case 8:return[{title:t(`web.movingParts.compare.presence.registration.name`,`Registration`),description:t(`web.movingParts.registrationDescription`,`Each Orca installation registers under the signed-in CRM user with its own installation ID.`)},{title:t(`web.movingParts.compare.presence.orcaRunning.name`,`Orca running`),description:t(`web.movingParts.orcaRunningDescription`,`Orca sends a heartbeat while it runs. A computer can be online while Orca is closed, so being online is not enough.`)},{title:t(`web.movingParts.compare.presence.unexpectedDisconnect.name`,`Unexpected disconnect`),description:t(`web.movingParts.disconnectDescription`,`Old heartbeats expire, so a computer that drops off stops showing as running.`)},{title:t(`web.movingParts.compare.presence.readyForChat.name`,`Ready for chat`),description:t(`web.movingParts.readyForChatDescription`,`Running does not mean ready. Check access and that chats can run before offering a computer.`)}];case 9:return[{title:t(`web.movingParts.findChat`,`Find the chat`),description:t(`web.movingParts.findChatDescription`,`Pick it by the chat name and workspace name from Step 5.`)},{title:t(`web.movingParts.originalComputer`,`Original computer`),description:t(`web.movingParts.originalComputerDescription`,`You continue the same chat where it already runs, so Orca must be running there. A Step 7 fork makes a separate copy instead.`)},{title:t(`web.movingParts.stillOpen`,`Still to decide`),description:t(`web.movingParts.stillOpenDescription`,`How the two computers connect: Serverless or Headscale.`)}];case 10:return[{title:t(`web.movingParts.bots`,`Bots`),description:t(`web.movingParts.botsDescription`,`Different bots, each with its own things, can be used from a chat.`)},{title:t(`web.movingParts.skillInjection`,`Skill injection`),description:t(`web.movingParts.skillInjectionDescription`,`A new chat looks up its bot, fetches that bot\u2019s files and adds its skills into the chat.`)},{title:t(`web.movingParts.botDatabase`,`In the database`),description:t(`web.movingParts.botDatabaseDescription`,`Bot names, owners, which skills each bot has, versions and who may use them. Each record points to its file.`)},{title:t(`web.movingParts.botDrive`,`On Google Drive`),description:t(`web.movingParts.botDriveDescription`,`Skill files, bot memory notes and attachments.`)},{title:t(`web.movingParts.botLocalCopy`,`When Drive is down`),description:t(`web.movingParts.botLocalCopyDescription`,`A local copy of the files keeps a chat working.`)}]}}function De(e,t){switch(e){case 5:return[t(`web.movingParts.ownComputerIdentity59`,`Cloudflare would serve static files. Orca would start and render in the viewing browser without a cloud workspace or an online target PC. Step 5 would verify the CRM user and organization. Sign-in and offline status can appear before authorization. Withhold protected content until access is verified. A read-only device list grants no terminal control.`),t(`web.movingParts.androidRowOrder`,`Workspace and bot grips are live on local Dev only. Each computer stores the order in its existing workspace and bot ranks. A saved workspace move switches sorting to Manual. Sessions and CRM links have no grip. Browser checks used the Android Web view scripts. Build rollout and a physical Fold check are pending.`),t(`web.movingParts.namesCaption`,`The chat name and workspace name are kept in the CRM database (Neon), reached through the SamCRM backend on AWS (Lambda, Mumbai). The backend is live and checked. Planned, waiting for a release: the All chats page is removed and sign-in sits under the Devices list on the Orca screen. Connecting two computers with a real CRM sign-in is still to be checked. Executed and checked: the normal /orca list shows every computer\u2019s chats, with the device name next to each thread (live on Dev and Build on 17 Dec 2026; your real two-computer and phone check is still pending). Executed and checked: another computer\u2019s chats sit inside the project of the same name, with their own device name; the CRM table has one new column for the project name, and Build release 0445c50d sends it (the laptop needs Update; your real two-computer check is still pending). Executed and checked: a Projects / Devices switch at the top of the web chat list (live on Build release 0a3af757 as a first version). Executed and checked on Dev on 18 Dec: the sidebar rework, with one Projects list (no Other computers block; other computers\u2019 threads inside projects or in groups of their own that fold like projects; same-named projects never merged), Devices grouping by computer, then project, then thread, the device name on every thread, and the phone fold buttons working in the Android Web view (app 0.0.90 and 0.0.91 unchanged). The sidebar is live on this PC in Build 6986f92b. Isolated checks kept a project called no-project-name separate from unassigned threads in both views. Built and checked in a private copy on 19 Dec (not live): every Bots row including Lead Bot, every thread and each thread header names the computer it runs on, apart from the viewing device, with two same-named computers told apart by a short id (the main Android app\u2019s bot rows on the paired computer are still to be done); pressing another computer\u2019s chat opens it in the same tab (built privately); one page holding both computers at once is a large change, not started. Executed and checked: the Android Preview app (0.0.89-preview.11, live on the private channel) has a Projects | Devices switch with the device name below every thread, for the computers the phone is paired with (your update and phone check are still pending). To be executed: the computers the phone is not paired with need a small server change (the phone cannot read the CRM chat names yet). To be executed: Devices under your name. The device name is saved with each chat; a computer is registered under the CRM user when the person presses \u201CAdd this device\u201D in Orca web and when a chat is created; the User-wise devices page in Orca\u2019s own CRM tab lists them by person. No polling, and no online or offline state (that stays in Step 8); continuing a chat on another computer stays in Step 9; forking from the JSONL file stays in Step 7. Built and tested privately; nothing is live yet.`),t(`web.movingParts.pageSearchTypography`,`Search pages and Space Grotesk are live on local Dev and PC Build 7de1ee21. Navigation and chat load the bundled font. Code and terminal fonts stay independent. The main Android channel offers 0.0.94 (58). Physical Fold checks are pending.`),t(`web.movingParts.sidebarGroupingTrial`,`Executed and checked on local Dev only. Narrow chat lists use the current Floors or Devices heading as a menu. The two choices and device names stay the same. Wide desktop lists keep both buttons. A separate fix keeps the list from moving sideways on reversing swipes and makes room for the Bots controls. Bots and Floors each use one line with the plus buttons aligned. More keeps options and collapse all available. Search stays visible when it fits. The folded section stays above the bottom bar. Touch simulations with Android 0.0.93 (57) saved 88 dp across both headings in the 34% Desktop pane versus Build f2febce8. This trial is outside the phone release. A physical Fold check is pending.`),t(`web.movingParts.androidWebView`,`Executed and checked on this PC. Build f2febce8 keeps the Web view header and controls steady while scrolling. The stable Android channel offers 0.0.93 (57), verified by downloading it over HTTPS and checking its signature and contents. Screen and touch interactions were simulated. Installation and real phone checks are pending. On wide windows the chat list stays beside the conversation. One grip changes the list width and another divides the space between Bots and Floors. Those preferences and both Scale settings stay on the phone. CRM uses the existing Dev page or Android\u2019s SamCRM screen. Notes uses the private notebook and its own sign-in. Android now reserves the status area above the page, turns off page stretch and avoids rebuilding touch styles as chat messages appear. In browser tests the page stopped at both ends and the transcript stayed visible during fast swipes. A completely black screen was not reproduced. Fold checks are pending.`),t(`web.movingParts.crmOnThisPc`,`To be executed, not live: the CRM served from this PC. A private service on the PC runs the SamCRM front end built from your local folder and talks to the AWS CRM backend with your own CRM sign-in; the Orca web app and the Android Web view open it in place, framed from its own address (a second port of this PC, so it is a different browser origin from Orca). No Vercel and no Orca Dev. Nothing is released yet.`),t(`web.movingParts.floorsRename`,`Floors, the new name for Projects: the wording is live on local Dev only. Build, the laptop and the phone are to be executed. The compatibility code is tested on synthetic profiles with old and new clients, and also on real test servers in a private copy (new server, released server, old and new command-line clients: create, read, edit, restart and roll back agreed). The deeper internal rename, its combination with the Agents work and a debug-signed Android test package are planned and exist only in private copies. No profile was migrated. A Floor keeps its Project id, and a CRM Project stays a CRM Project; Orca never links the two by name.`)];case 6:return[t(`web.movingParts.agentStorage`,`Planned agent storage keeps tests, temporary files and rebuildable caches on the user\u2019s computer. Only selected finished files belong in OVH object storage. The user chooses where to save local results.`),t(`web.movingParts.storageCaption`,`Add object storage on Google Drive, and show each chat as local and synced, or local only. This is planned, not built yet.`)];case 7:return[t(`web.movingParts.forkCaption`,`Fork anyone\u2019s chat from its synced JSONL file on Drive. This comes after the device list in Step 5. It is planned, not built yet.`)];case 8:return[t(`web.movingParts.ownComputerTarget93`,`Route desktop and phone connections to the registered computer the signed-in user selects. Check authorization for that computer. Show offline when it is unreachable and keep the selection. Handle reachability changes without polling or silently falling back to another computer.`),t(`web.movingParts.computersCaption`,`Agentic mode starts here. Orca detects which of the signed-in user\u2019s computers are running Orca, online or offline. The device list in Step 5 only records which computers a person has; it says nothing about online or offline. This is planned, not built yet.`),t(`web.movingParts.compare.presence.note`,`A PC may be online while Orca is closed. Count each installation once, even with several windows open.`)];case 9:return[t(`web.movingParts.ownComputerRun113`,`Install the proposed connector once with explicit consent. The selected PC would check each capability and run agents, terminals and permitted file operations locally. History and caches stay there. External AI providers may process model requests. Sync and sharing each require an explicit choice. After the host browser closes, only separately approved background work could continue while the PC stays reachable. Remote desktop requires its own permission. Transport remains undecided. Test two users on separate selected PCs while the Orca owner PC is off. Consider WebAssembly only for a measured browser bottleneck.`),t(`web.movingParts.continueCaption`,`Continue a chat from a different machine. You pick it by name, and the computer where it runs does the work. This is planned, not built yet.`)];case 10:return[t(`web.movingParts.originals136`,`Planned for item 136. The host checks the owner, organization, agent instance and Floor before reading visible messages from the local journal. It quotes relevant excerpts on each turn and checks access again for every source and page. Engram keeps saved decisions. Quick, worker conversations and drafts stay separate. Windows Build ba64b555 is installed and healthy. Shared recall and access to original messages passed isolated tests. Live checks are pending.`),t(`web.movingParts.homeActions134`,`Build 6d8ecdea uses the same operation to add a Home chat from either menu. It verifies the agent and chat, refreshes the sidebar and opens the new conversation. A retry reuses the original request.`),t(`web.movingParts.botTransfer152`,`Planned for item 152. The owner will review the exact identities, access and record inventory. Pause writers and callbacks, test a consistent restore and require every enrolled device to confirm its draft routes before and after the move. Verify both Homes and the selected conversation after restart. Preserve chat IDs, attachments, provider history, author and reply routing, tasks and dispatches without copying credentials or granting access. Two paired devices acknowledged the draft handoff in private testing. The destination Home stays separate. Live retry is on hold. Any later template name change requires a separate review. Test reversible removal from the active list independently of transfer. Receive a background reply, reload, reopen the same quotations session beside Architecture Home and switch back. Preserve the original ID, history, separate drafts, attachments and all nine Pascal items. Check OpenCode availability for Architecture and keep the Codex Home of Design Bot separate. No live Home was created. No conversation was closed or moved on this PC. Corrected v2 at 71bc0f7e passed 45 of 46 checks. Six Windows fixtures reported EBUSY during cleanup in the unit test group. The file holder is unconfirmed. The focused rerun at 56ccbd15 passed all 15 tests. One of six suites still reported EBUSY during cleanup of the temporary user profile, so the run exited with code 1. The paired fixture dea1890f reopened the original conversation after a synthetic background reply. Guarded rollback passed. The later private test 33719dea included the missing linked-worker reader. All nine Pascal items survived. Eight worker references matched while visible, in the background and after reopening. All nine matched after synthetic transfer and restore, including the test successor. All three backups reopened independently (e2921). Drafts and six protected links stayed intact. The separate 094e9eb1 witness passed once without reproducing EBUSY. A checkpoint worker exited late and a mail import outlasted teardown. The original lock holder is unknown. Test-only cleanup and stock startup checks remain pending. No live conversation was closed or moved.`),t(`web.movingParts.isolatedAws47`,`The isolated AWS check still needs test credentials, a separate database and a cost review.`),t(`web.movingParts.deviceLabels79`,`Use the CRM device name as a fallback. Native labels on paired devices still need verification.`),t(`web.movingParts.parkedPwa80`,`The PWA remains parked. Use the existing Android Web view.`),t(`web.movingParts.mobileRelease88`,`Mobile source stays in Dev and APKs stay in local release folders. Publish the actual mobile Web build and verification results with each offer. The phone terminal trial remains parked.`),t(`web.movingParts.pcCrm92`,`The PC-hosted CRM rollout is on hold for authentication and embedded browser checks. Scoped CRM sign-in remains planned.`),t(`web.movingParts.deviceControl93`,`Administrators should see devices in their own organization. Only device owners should edit their devices. Refresh on changes without polling.`),t(`web.movingParts.resumeAgent96`,`Reopen the last authorized agent for this device and account. Fall back to Orca Bot only when access is confirmed.`),t(`web.movingParts.prewarm102`,`Keep existing Web view prewarming and reconnect behavior. A foreground service is deferred.`),t(`web.movingParts.storage113`,`Storage controls are still private. Availability depends on installation and verification on this computer. On this PC, route new runs to orca-dev/Testing Environment or orca-build/Testing Environment under Desktop/Transfer One/bholeshubham92. Preserve the path relative to AppData/Local under the matching project\u2019s destination. Leave former test roots unused. Use only shallow directory names and existing records to identify the project. Only Home 2 may rename an owner-released test directory on the same volume. Keep mixed or active trees reserved until the exact child is released and its jobs and references are retargeted. Keep Source Code, unmerged work, evidence, real data, deliverables, live profiles, the runtime and rollback assets separate. Each project\u2019s Final Files/Move Records/Layout and recovery.md documents earlier batches. Per-user setup, clean recreation and cleanup across Windows Build remain Planned.`),t(`web.movingParts.windowsRuntimeProfile156`,`Planned for item 156. The shared Windows runtime profile would change from dev to main. The project\u2019s main checkout, worktrees, Dev source and URLs stay in place. Resolve each Windows user\u2019s own profile. Fresh installs default to main. Preserve explicit profiles, including christopher. The retry used synthetic Windows profiles only. It checked user isolation, refusal of other users\u2019 paths and database restoration and reversal. It did not switch this PC\u2019s live profile. Verify the supported launcher with separate user roots and a path with spaces. Test upgrades from dev alone, an existing main and an empty main beside populated dev. Stop on two populated stores or any ambiguity. Check that the launcher, both frontends and updater use one store. Verify stored paths, bot homes, settings, startup, restore, interrupted upgrade and rollback. Reopen the same chats, history, attachments, memory, items, bots and workspaces in both versions. Only this PC is authorized for a future switch. Require an independent coordinator outside the profile, an idle process and writer check, a fresh three-minute warning before restart and no interruption of active turns.`),t(`web.movingParts.helper153`,`The existing signed 0.0.94 helper still needs separate clearance.`),t(`web.movingParts.updateContinuity148`,`Planned continuity for compatible Windows releases. A separate session host keeps the running provider, worker and terminal. The replacement verifies ownership, resumes after the saved event number and accepts each message or approval once. A missing session, uncertain delivery or incompatible release requires a protected idle window.`),t(`web.movingParts.windowsNativeMcp3`,`Planned for item 3. Check Windows CLI command and option parity, persistent native MCP calls, manual compatibility and Codex and Claude discovery. A private build on 21 December gives agents MCP routes for every Orca command they should run, measured 3 to 40 ms per call against 250 to 600 ms per command, and builds the server to its own mcp folder. Installed in Build 757f61ea with the 22 December release (it holds the MCP folder with the server and its tool list), by the owner\u2019s Update at 15:34 IST. Not Executed until a real MCP call has been made against Build. Keep the item 31 cancellations in effect.`),t(`web.movingParts.ownerHome155`,`Planned for item 155. Add Home comes first. Check the current session, owner, organization, runtime and device on each request. Reuse the same request key on retry. Quick needs an authenticated host with read-only lookup. Missing or revoked access must stay visible. Public Windows Build 8a3779e7 includes Add Home and host identity checks. Private sign-in tests used a simulated CRM account. The actual CRM connector, Windows startup and local owner binding still require their own approval and rehearsal. Verify live Add Home and Quick after installation. Template setup is a separate operation.`),t(`web.movingParts.agentPages151`,`Planned for item 151. The sidebar will show each agent once. Overview will show the instances you can access. Old Instances links will open Overview, with no separate Instances tab. Template creation will include the first instance and reuse the same request on retry. 1Cal, Content Creation and Lead Bot are linked in place. Architechture and Design Bot remain separate during transfer review. Until registration, Design Bot will appear as pending with its existing Home. Show a loading state during brief access refresh, restore authorized chats automatically, and keep real failures and revoked access visible. The first isolated check passed 26 targeted tests. With links already in place, all 18 paired views passed on isolated 1bc6a009. In e2726 and e2727 the owner approved ongoing protection for Orca Bot only. Index only items 151 through 154. Keep 155, 156 and every later unlisted task private and unindexed. Preserve the original creator, chat, instance and template attribution, including an empty template reference. The original setup stopped when an extra item was present. Both versions kept the unlisted tasks private in isolation with the rule enabled. Public Build 8a3779e7 includes the Agents page and supports the protected setup. All six links were verified only with synthetic data. Publishing the update did not change the three existing links on this PC. Live template setup is separate from updater recovery. After a verified installation, check the profile, backup, existing IDs and scoped dry run. Register the existing Design Bot only if its registry entry is missing. Verify six in-place links and unchanged permissions. Index only Orca Bot items 151 through 154. Keep 155, 156 and every later unlisted task private and unindexed. Item 112 proposes Memory/Raw and Memory/Consolidated for each instance on its user\u2019s Windows PC. Templates would hold Memory/Consolidated only. Record only authorized conversations and observable events, excluding private reasoning. Proposed timing is immediate local recording, local consolidation every 30 minutes and a template refresh daily at 03:00 IST or on manual request. Process only changes, deduplicate, catch up after offline periods and retain versions for recovery. Trusted owner instances could contribute within existing access and sharing limits without per-memory prompts or a separate privacy filter. Unfiltered summaries can contain personal data. A disclosed one-time opt-in for other users remains undecided. All memory features and schedules remain Planned. No collection or transfer is authorized.`),t(`web.movingParts.ownerTemplates141`,`Planned for item 141. The owner selects existing Agent Instances by ID. Each gets a private version 1 template with its provider engine and fresh instructions. The original keeps its chats, Floors, settings and permissions. The host checks access before counting or showing rows and keeps unused built-in suggestions out of search and lists. Windows Build ba64b555 is installed and healthy. On this PC, 1Cal, Content Creation and Lead Bot now link to private templates. Their original IDs, settings, chats, access and Floor links stayed the same. The full roster is still pending.`),t(`web.movingParts.firstHome138`,`Planned. The host checks access and opens the owner's registered Home. It creates a Home only when it confirms none exists. It reserves one ID so simultaneous taps and retries open the same chat. If Home is unavailable, you can retry without creating a replacement. After 1e1b308e failed to prepare, this PC updated from 6d8ecdea to ba64b555 at 1:19 PM IST on 20 December. The Web health check passed. First Home has only been tested in isolation. On installed Build ba64b555, the owner reports that tapping the Architecture name still opens the ordinary conversation. A read-only check found no registered Home. The separate Home Chat action and a potential fix are under private investigation. In private tests, tapping an agent name opened its main Home on paired desktop and simulated Fold screens at 344 and 882 dp. The original conversation kept its history, draft and pending work. The private Web build passed rapid switching between chat rows at 344 and 882 dp and keyboard selection on desktop. Checks on the installed Build and a physical phone remain pending. Architecture navigation remains Planned. Verify that the agent name and Home Chat open the same independent Home. Switch back to the original quotations conversation after a reload and check both drafts, attachments and the original session ID. No live Home was created. No conversation was closed or moved on this PC. Corrected v2 at 71bc0f7e passed 45 of 46 checks. The unit test group failed during cleanup in six fixtures. In the modified paired fixture at dea1890f, the standard close action preserved the background route. After a synthetic reply, bots.chats.open reopened the exact original conversation ID beside Home and preserved drafts. The stock host and live navigation remain unverified. The live conversations are intact. In the modified private test 33719dea, the original bot reopened the same ordinary chat beside its independent Home. A different bot was refused. Two simulated clients retained all six drafts across four browser restarts, and linked work stayed readable in the background (e2922). Stock startup, real provider continuity and physical phone use remain unverified. No live chat changed. Build 8a3779e7, installed on 21 December, opens the main Home from the agent name and from Home Chat. Architecture had no Home in a read-only check that evening, and creating one there has not been tested.`),t(`web.movingParts.homePrefix140`,`Planned for item 140. The host checks access before reading or saving a personal Home prefix. The same account sees it across devices. Chat IDs and numbers stay fixed when you reorder or merge chats. Build ba64b555 did not include the rename command. A separate private update passed Windows installation and rollback checks. Public Windows Build 8a3779e7 includes Rename Home Chat. This PC installed 8a3779e7 on 21 December. The command shows only on a browser set up as the owner in Agents. Live renaming and a physical phone check remain pending.`),t(`web.movingParts.floorWorkers133`,`One ORCA lead coordinates Android, CRM and Orca. The workspace hierarchy is saved on this PC. In Build 9d7e4f6d, Home can identify the matching lead, new workers are grouped by topic within their Floor and earlier work opens from History.`),t(`web.movingParts.webViewKeyboard147`,`Planned for item 147. In the Android Web view, Tab will update the draft and caret without asking the keyboard to open. Send will keep a closed keyboard closed, even if the message field still has focus. Tap the field or keyboard icon to type. The Tab and Send fix passed private browser tests. A check on 21 December found that installed Build 8a3779e7 does not include it. It still needs release and a physical phone check.`),t(`web.movingParts.voice145`,`Planned for item 145. In a private voice session, Orca sends only a recognized test question and matching sample notes to Claude Haiku 5.5. The page shows the sources and measures when you hear the first words and the answer. An interruption stops playback while each question keeps its own result. For item 149, the stock default CPU run and documented CPU retry both failed at the one-second Qwen3.5-4B warmup timeout. Separate diagnostics saw the first output at 1,575 ms and 1,488 ms with no worker error reported. The rebuilt Windows shared libraries at the same pinned revision, 6fae929, loaded and initialized warning-level logging without a model. The local WebSocket transcribed both synthetic questions correctly. The first utterance cancelled the startup greeting (R1) before playback. R2 and R3 completed, but neither answered the question. From speech end to the first rendered browser audio, R2 took 16.587 seconds and R3 took 28.699 seconds. In the quiet-start test, interrupting cleared old playback. The arithmetic question was recognized correctly, but the new reply still described clouds. The later local acoustic test reconnected successfully. Echo and nearby speech triggered false turns. No reply audio was rendered in the five 55-second observations. Item 146 used a separate six-pipeline comparison. The authenticated Haiku request returned HTTP 403 after an acknowledgment and before a spoken answer (e2914). No Fold gateway opened for that test. The owner selected the Galaxy Z Fold7 for item 149. The temporary challenge expired without admitting a phone page or verifying a secure WebSocket. At 15:06 IST only the dedicated mapping and gateway were removed (e2923). The old link expired. Physical verification needs a fresh coordinated window.`),t(`web.movingParts.handsFreeDesktop158`,`Planned for item 158. First, reuse the existing desktop voice path. Start once, detect turns automatically and resume listening after replies. Retain mute and explicit end, keep the model replaceable and measure response and interruption delays. Save ordered user and assistant turns in the same authorized chat, agent and Floor. Keep partial transcripts separate. Verify follow-ups, interruption, reconnect and reopen without duplicate turns. Only then add API support for multiple authorized read-only lookups per request. Acknowledge once, match results by turn and speak one combined answer. Prevent stale or duplicate replies after cancellation, correction or a slow or failed lookup. Hands-free desktop voice comes first. Implementation and private preview verification remain pending. The Fold7 selection for item 149 is separate. The Android APK or WebView decision comes later. Windows updater approval is independent.`),t(`web.movingParts.voicePipeline170`,`Planned for item 170. Bring the best voice setup into Orca: speech detection, transcription and voice run on this PC, and Claude Haiku or Codex writes the reply through your signed-in subscription, with no API key. Nothing is built into Orca yet. A private trial runs the Hugging Face speech-to-speech setup outside Orca. On 22 December its baseline, Parakeet transcription and the Kokoro voice with Claude Haiku, answered all 10 synthetic test questions with every word correct and typically began speaking 1.96 seconds after speech ended. Other transcription and voice choices still need timing and ranking.`),t(`web.movingParts.releaseToProd163`,`Item 163. Executed once at 15:19 IST on 22 December, on the owner\u2019s word: Release to Prod published Dev revision 1b0bad08 to GitHub as one commit, 757f61ea, on top of f8a4e0a0, with no Dev history, 48,945 files and the Features page, Moving Parts and the CRM pages included. Source check 50 seconds, compile 3 minutes 22 seconds, packing check 10 seconds, publishing 28 seconds. Checked on GitHub, read only. The owner pressed Update at about 15:33:45 IST and Build now runs 757f61ea (state file: current 757f61ea, previous 8a3779e7; the update log says it was a plain switch to the compiled folder, nothing downloaded or compiled; the server answers with the matching page). The sidebar and reopen fixes and the MCP server are installed in Build but not Executed until checked on a phone or by a real call. The update-script fixes were not exercised by this switch and are not Executed. It is a desktop screen; Dev crashes on the owner\u2019s phone.`),t(`web.movingParts.updateWatcher163`,`Planned for item 163. The owner said yes. The update script reuses the file watcher package already on this PC, so an update no longer needs the npm registry for it. It is in the Dev source and in the live update script, and passed on a private copy with npm blocked (update 202 seconds, rollback 29 seconds). Not Executed: the Update at 15:34 IST on 22 December only switched to an already compiled folder (no compile, no watcher download), so it did not exercise this. It stays not Executed until a compile uses it.`),t(`web.movingParts.fastCheck163`,`Built privately for item 163, not in use yet. A fast check command runs the same checks on a release candidate in one kept checkout, so packages, native modules and the test cache are reused, and a run that already passed on identical inputs is not repeated.`),t(`web.movingParts.updateLockBaseline163`,`Planned for item 163. The owner said yes. The update script compares the lock file by the packages it installs, not by the section that lists a dependency, and reads a downloaded release\u2019s base commit from its release file, so Dev\u2019s first release does not try to compile node-pty. Applied to the live update script at 14:52 IST on 22 December after a backup; it parses without errors. Not Executed: the Update at 15:34 IST on 22 December only switched to an already compiled folder (no compile), so it did not exercise this. It stays not Executed until a compile uses it.`),t(`web.movingParts.updateProof163`,`Planned for item 163. Built privately, not installed. One command runs the Windows update and rollback on a disposable copy of Build with its own ports, folders and mock release source. It passed with the installed updater on f8a4e0a0. Both prepared fixes are now in the live update script, which the Update at 15:34 IST on 22 December did not exercise: it only switched to a compiled folder.`),t(`web.movingParts.levelDev163`,`Item 163. Live on Dev screens since 22 December, 01:16 IST. Dev now holds everything in the Build source as well as its own work, so a new feature starts from one place. Dev runs on Build's server, so server changes, including the Orca MCP server, work only after a Build release. Releases come from Dev; after each one the release is recorded in Dev, and a fix made straight on Build is merged into Dev before the next one.`),t(`web.movingParts.callHelperChat163`,`Planned. Claude and Codex calls open a hidden helper chat beside yours, and the rule of one chat in a workspace refuses it, so Call does not connect. The fix would exempt only that helper chat and needs a Build release. It waits for the owner's decision.`),t(`web.movingParts.reopenChat162`,`Planned for item 162. After a long idle the web app and the Android Web view keep the open chat when the connection is not back yet, retry by themselves, and reopen the last chat if the page is rebuilt. The change is offered in Build as f8a4e0a08 (21 December, 23:30 IST) for the owner to install with Update. Tests and a browser check on a private test server passed. It was installed in Build 757f61ea by the owner\u2019s Update at 15:34 IST on 22 December. Not Executed until checked on a phone.`),t(`web.movingParts.sidebarLists165`,`Planned for item 165. Installed in Build 757f61ea by the owner\u2019s Update at 15:34 IST on 22 December; not Executed until checked on a phone. Proven on a private copy. Agent chat lists in the sidebar stay open or folded through a short reconnect and live updates. On a private copy of Dev with a private server, a simulated Fold at 344 and 884 wide passed 11 of 11 checks (the unfixed code failed 5 of 11), and the web type check, build and 50 sidebar and web tests passed. It reached Build through Release to Prod. It is not checked on a phone.`),t(`web.movingParts.windowsUpdate148`,`Planned for item 148. The Windows publisher stages the reviewed commit with a copy of the previous updater, rebuilds and verifies mobile web, tests startup and rollback, then checks the exact revision and file hashes again before sending it. The Web menu shows the failed step and checks the release again before retrying. Private revision 2294166 blocks stale checkouts. Tests verified the checkout identity even when the directory stayed the same and withdrew outdated update offers. Adopting the helper is a separate step. The private 43247c6 rehearsal verified the real daemon under copied adapters. A cold switch from the installed Windows predecessor still needs an idle window. Windows Build 8a3779e7 was published at 01:21:31 IST on 21 December 2026. At 01:23:37 IST the same-origin Chrome status check returned HTTP 200. The updater was idle. This PC still had ba64b555 installed and was offered 8a3779e7. Clean staging and a repeat stage passed. The owner approved an exception for this release alone. The upgrade from ba64b555, activation retry and rollback were untested. Installation or recovery may fail. Only the owner may authorize the installation. No automatic installation or restart. Windows servicing interrupted staging during the restart that began at 01:59:04 IST on 21 December. Installed ba64b555 is an ancestor of public 8a3779e7. No new push occurred. Protect the incomplete stage. Updater status returned HTTP 502 at 13:15:42 IST and port 16793 still had no listener at 13:46:57 IST. Item 142 e2845 covers guarded recovery only on this PC. The live operator depends on Build, so the review stopped before any attempt (e2852). The stock updater has no Check-only mode that leaves state untouched. It writes PID and log files, fetches updates and exposes Apply. At 14:02 IST the synthetic controller held real Windows process handles. It refused a wrong owner, stale process identity, boot or listener mismatch, active turn, held SQLite writer and competing successor. All test processes exited voluntarily. A simulated readiness failure triggered a graceful fallback. All eight synthetic files were restored and reopened, including three databases with committed write-ahead log changes. Actual PID reuse and packaged startup remain untested. Item 142 e2878 authorized private work only. Standalone Check and intercepted tests of the unchanged widget passed on desktop and both simulated Fold sizes. A separate isolated Check using public GitHub data reported 8a3779e7 at 14:52:39 IST with installation disabled. The private contract passed 38 denial cases, one-use owner admission and checks before and after delivery. The widget retains historical wording until the next status response. Live authenticated Check has not run. Install and Apply remain held. The incomplete stage is protected. A supported independent controller, graceful startup and recovery without forced termination, tested restore, a fresh warning and an idle window remain required. The earlier offer is historical. For item 148 the private guard rechecked state after taking the lock. It passed 57 refusal cases, committed one synthetic preparation claim and independently reopened the interrupted and preparing states. No retry ran. Permanent integration, the actual first cold transition, startup and rollback remain unverified. Installed: the owner pressed Update and this PC moved to Build 8a3779e7 at 17:10 IST on 21 December, with 14 recorded steps and no warnings. The served page was checked at 17:14 IST. An earlier attempt at 16:42 IST stopped at step 13 because the Windows file watcher download could not be verified. This replaces the earlier holds for this release. Retry after a failed switch and rollback remain untested. Planned: a private repair of the Windows updater checks the file watcher package against the release lock before anything changes, keeps an unfinished stage and keeps the failed step visible in the Build menu after a new check or restart. Small offline tests passed at 18:47 IST. The stage script has had a syntax check only and the new menu text has not been rendered. It is not installed.`),t(`web.movingParts.androidPorts143`,`Planned for item 143. The main Android app keeps the chat open while a separate Orca page checks access on the selected computer. The computer scans workspace ports, verifies the web page and checks the device again before streaming an isolated browser session. Only the image and input travel between screens. A computer without this stream shows an unavailable message. Build 8a3779e7 on this PC includes the Ports web page, but its server cannot stream previews. Android 0.0.95 (59) with the Ports menu is offered and not checked on the phone. Native streaming remains unverified.`),t(`web.movingParts.androidSocket164`,`Offered for item 164, not checked on the phone. With Socket on under Ports, an Android service with a notification keeps the app connected while the screen is off. It uses more battery. Turn it off in Ports or on the notification.`),t(`web.movingParts.webViewFit132`,`Build 42b36f54 fits the workspace above the bottom bar. The divider stays outside both scrolling sections. The two lists and chat scroll independently as the keyboard opens and closes.`),t(`web.movingParts.phoneDivider131`,`The divider stayed steady in 160 simulated layouts on historical Build 42b36f54. A physical Fold check is pending. The sidebar height and fixed controls set the divider limits. Opening the keyboard preserved the saved split in simulation. On 20 December, ba64b555 was public and installed. Keep search above the Agents and Floors tabs. Search agents and Search floors should each keep their own query, clear action and scroll position. Filtering out the active conversation must preserve it and its draft. Search pages stays separate. Test overlapping names and two queries on desktop and simulated Fold widths of 344 and 882 dp. Switch both ways, clear each query separately and check empty results, rapid typing and keyboard behavior. Private source c1adf784 on public Build 8a3779e7 retains Quick, Devices, Search pages and both search drafts. In the next measured test window, check both saved orders on desktop and at 344 and 882 dp. Inspect every painted frame and the final position with no added delay and a two-pixel tolerance. Orca Dev has Agents and Floors tabs since 22 December, one list at a time, each with its own search and scroll position. It is not in Build. Screen checks on desktop and Fold widths are pending, so this stays Planned.`),t(`web.movingParts.newFloor129`,`Public Build 31901f21 includes Floor creation and touch ordering. The bot host creates a folder and resolves its Floor ID. Assignment reuses the same lead on retry. Phone drag handles persist workspace and bot positions on their host and save note order through CRM. Home and lead rows use a local display preference.`),t(`web.movingParts.quickConversation150`,`Planned for item 150. On desktop and in the Android WebView, Quick above Home will open in the main chat area. The conversation will reuse the history, routing and access checks of the Quick dialog from item 137. Back will restore the previous chat and draft. Reconnecting will recheck access and restore the Quick draft. Opening Quick or reconnecting will not focus the composer or send anything. The dedicated Quick page is in public Windows Build 8a3779e7. Earlier private desktop and simulated Fold checks preserved the draft and delivered once to the original Home using a simulated provider. This PC installed 8a3779e7 at 5:10 PM IST on 21 December. Quick needs a browser set up as the owner in Agents. Two Quick questions were saved at 6:23 PM IST, but the screen used and its layout have not been checked, so this stays Planned.`),t(`web.movingParts.persistentQuick137`,`Planned Quick conversation. The host keeps questions, answers and request IDs separate for each organization, user and agent. It checks Floor access on each read and sends only the current topic to the selected chat. A retry checks the existing delivery before sending. Windows Build ba64b555 is installed and healthy. Quick history, routing and retries passed isolated tests. Live checks are pending.`),t(`web.movingParts.quick126`,`Quick appears above Home Chat and linked Floors. It routes questions to an authorized idle chat and returns the answer in Quick. In Build 9d7e4f6d, Check access verifies the current device before opening the composer. It never grants permission or sends a question.`),t(`web.movingParts.merge139`,`Planned merge review. The host checks the protected main Home or same-Floor lead and records the selected chat IDs in SQLite. A queued merge pauses new source messages across devices while approvals and running work finish. The host resumes after restart and checks access and membership again. One transaction links the history, moves responsibilities on quit, records the result and releases the source. A failed review never changes the destination.`),t(`web.movingParts.mergeChats124`,`Planned chat consolidation. Keep at least one Home and one lead per assigned Floor. Preview the merge, recheck permission and pending work, then link the original history to the continuing chat. Keep local drafts separate. Search the archived messages from Merged history.`),t(`web.movingParts.parallelLeads`,`Planned for one agent with many conversations. Keep Home chats and Floor leads under the agent. Show worker chats inside the Floor with their lead. Engram on the host stores shared decisions per owner, agent and Floor. Check access again on recall and keep drafts and conversation histories separate.`),t(`web.movingParts.splitAnyChat174`,`Item 174, in Dev, not yet in Build, not Executed. Split screen with any chat from any workspace was redone: no separate page and no sidebar entry. A Layout button in the bottom bar next to Search pages, only on the Orca screen and not on a phone-sized screen, splits the open chat in place into 1 to 6 columns with only thin dividers, no cards, frames or black areas. The open chat stays in the first column; each new column starts on a plain chooser and shows any chat of any workspace, kept when you open another workspace and saved in this browser only. Checked on a private server in light and dark with the same colour as the normal chat. Not checked: many live chats at once and a real phone.`),t(`web.movingParts.botsCaption`,`Use different bots and add their skills into chats. Storage is decided: records in the database, files on Drive, with a local copy. None of this step is built yet.`)]}}var $=n();function Oe(){let e=(0,Q.c)(20),t=s(),n=(0,Z.useId)(),r,i,a,o,c;if(e[0]!==n||e[1]!==t){let s=we(t),l=[{title:t(`web.movingParts.localPc`,`Local PC`),executed:!0,discussed:t(`web.movingParts.christopherStep1`,`Orca Dev and Build on this PC, the Update button, and local Codex and Claude chats signed in with your email.`),state:t(`web.movingParts.christopherStep1State`,`In use on this PC.`)},{title:t(`web.movingParts.crmTitle`,`SamCRM inside Orca`),executed:!0,discussed:t(`web.movingParts.christopherStep2`,`The SamCRM frontend inside Orca, used with your CRM sign-in.`),state:t(`web.movingParts.christopherStep2State`,`Live on Dev and checked with disposable accounts. The Build on this PC does not have it yet.`)},{title:t(`web.movingParts.crmSubscriptionsTitle`,`CRM-managed subscription access`),executed:!1,discussed:t(`web.movingParts.christopherStep3`,`Claude and Codex access assigned in CRM and picked by your CRM identity.`),state:t(`web.movingParts.christopherStep3State`,`Only rehearsed privately with stand-in identities. The new usage page is built and tested privately, not on AWS or released.`)},{title:t(`web.movingParts.buildTestTitle`,`Install and test the Build on Shubham Alter`),executed:!1,discussed:t(`web.movingParts.christopherStep4`,`Install the Build on Shubham Alter, sign in to CRM and test chats with the assigned subscriptions.`),state:t(`web.movingParts.christopherStep4State`,`No test on that PC is confirmed.`)},{title:s[5],executed:!1,discussed:t(`web.movingParts.christopherStep5`,`The chat name and workspace name are kept in the database.`),state:t(`web.movingParts.christopherStep5State`,`Built and tested privately. Not on AWS or released.`)},{title:s[6],executed:!1,discussed:t(`web.movingParts.christopherStep6`,`Object storage on Google Drive, with each chat shown as local and synced, or local only.`),state:t(`web.movingParts.christopherStep6State`,`Planned, not built.`)},{title:s[7],executed:!1,discussed:t(`web.movingParts.christopherStep7`,`Fork anyone\u2019s chat from its synced JSONL file on Drive.`),state:t(`web.movingParts.christopherStep7State`,`Planned, not built.`)}];a=n,o=`space-y-2`;let u;e[7]===t?u=e[8]:(u=t(`web.movingParts.christopherStepsTitle`,`Christopher mode: Steps 1 to 7`),e[7]=t,e[8]=u),e[9]!==n||e[10]!==u?(c=(0,$.jsx)(`h3`,{id:n,className:`text-base font-semibold`,children:u}),e[9]=n,e[10]=u,e[11]=c):c=e[11],r=`divide-y divide-border rounded-xl border border-border bg-card text-card-foreground`,i=l.map((e,n)=>(0,$.jsxs)(`li`,{className:`space-y-1 px-4 py-3 text-sm leading-relaxed`,children:[(0,$.jsxs)(`div`,{className:`flex flex-wrap items-start justify-between gap-x-2 gap-y-1`,children:[(0,$.jsx)(`a`,{className:`min-w-0 font-semibold underline underline-offset-4`,href:`?page=features&tab=moving-parts&step=${n+1}`,children:t(`web.movingParts.christopherStepName`,`Step {{number}}: {{title}}`,{number:n+1,title:e.title})}),(0,$.jsx)(b,{variant:e.executed?`success`:`outline`,children:e.executed?t(`web.features.executed`,`Executed`):t(`web.features.toBeExecuted`,`To be executed`)})]}),(0,$.jsx)(`p`,{children:e.discussed}),(0,$.jsx)(`p`,{className:`text-muted-foreground`,children:e.state})]},e.title)),e[0]=n,e[1]=t,e[2]=r,e[3]=i,e[4]=a,e[5]=o,e[6]=c}else r=e[2],i=e[3],a=e[4],o=e[5],c=e[6];let l;e[12]!==r||e[13]!==i?(l=(0,$.jsx)(`ol`,{className:r,children:i}),e[12]=r,e[13]=i,e[14]=l):l=e[14];let u;return e[15]!==a||e[16]!==o||e[17]!==c||e[18]!==l?(u=(0,$.jsxs)(`section`,{"aria-labelledby":a,className:o,children:[c,l]}),e[15]=a,e[16]=o,e[17]=c,e[18]=l,e[19]=u):u=e[19],u}function ke(){let e=(0,Q.c)(108),t=s(),n=(0,Z.useId)(),r;e[0]===t?r=e[1]:(r=t(`web.movingParts.statusChristopher`,`Christopher mode switch`),e[0]=t,e[1]=r);let i;e[2]===t?i=e[3]:(i=t(`web.movingParts.statusChristopherState`,`Removed from Dev and published out of the laptop Build. Your laptop needs Update to get that, and this is not confirmed there. The Christopher steps here stay as the plan.`),e[2]=t,e[3]=i);let a;e[4]!==r||e[5]!==i?(a={title:r,state:i},e[4]=r,e[5]=i,e[6]=a):a=e[6];let o;e[7]===t?o=e[8]:(o=t(`web.movingParts.statusOneChat`,`One chat per workspace`),e[7]=t,e[8]=o);let c;e[9]===t?c=e[10]:(c=t(`web.movingParts.statusOneChatState`,`Live on this PC: every extra chat has its own workspace, and a second chat is refused or gets a new workspace. Published for the laptop, which needs Update; not confirmed there.`),e[9]=t,e[10]=c);let l;e[11]!==o||e[12]!==c?(l={title:o,state:c},e[11]=o,e[12]=c,e[13]=l):l=e[13];let u;e[14]===t?u=e[15]:(u=t(`web.movingParts.statusAgents`,`Agents page`),e[14]=t,e[15]=u);let d;e[16]===t?d=e[17]:(d=t(`web.movingParts.statusAgentsState`,`Built and tested privately with made-up people and Floors. Not on Dev, Build or the laptop; needs your yes to release.`),e[16]=t,e[17]=d);let f;e[18]!==u||e[19]!==d?(f={title:u,state:d},e[18]=u,e[19]=d,e[20]=f):f=e[20];let p;e[21]===t?p=e[22]:(p=t(`web.movingParts.statusSteps`,`Steps 8 and 9`),e[21]=t,e[22]=p);let m;e[23]===t?m=e[24]:(m=t(`web.movingParts.statusStepsState`,`Planned, not built.`),e[23]=t,e[24]=m);let h;e[25]!==m||e[26]!==p?(h={title:p,state:m},e[25]=m,e[26]=p,e[27]=h):h=e[27];let g;e[28]===t?g=e[29]:(g=t(`web.movingParts.statusBots`,`Step 10: bot and skill storage`),e[28]=t,e[29]=g);let _;e[30]===t?_=e[31]:(_=t(`web.movingParts.statusBotsState`,`Decided, not built.`),e[30]=t,e[31]=_);let v;e[32]!==g||e[33]!==_?(v={title:g,state:_},e[32]=g,e[33]=_,e[34]=v):v=e[34];let y;e[35]===t?y=e[36]:(y=t(`web.movingParts.statusT3Voice`,`T3 Code with a voice layer`),e[35]=t,e[36]=y);let b;e[37]===t?b=e[38]:(b=t(`web.movingParts.statusT3VoiceState`,`Planned. A private trial runs on this PC as a separate app; not Executed, a real microphone and phone are not yet checked.`),e[37]=t,e[38]=b);let x;e[39]!==y||e[40]!==b?(x={title:y,state:b},e[39]=y,e[40]=b,e[41]=x):x=e[41];let S;e[42]===t?S=e[43]:(S=t(`web.movingParts.statusWacrm`,`wacrm in Orca, its own backend, separate from the AWS backend`),e[42]=t,e[43]=S);let C;e[44]===t?C=e[45]:(C=t(`web.movingParts.statusWacrmState`,`Planned, not installed. A WhatsApp CRM with its own server and database, apart from the SamCRM AWS backend. Executed only when live and checked.`),e[44]=t,e[45]=C);let w;e[46]!==S||e[47]!==C?(w={title:S,state:C},e[46]=S,e[47]=C,e[48]=w):w=e[48];let T;e[49]===t?T=e[50]:(T=t(`web.movingParts.statusIssuesPanel`,`Issues panel beside the chat`),e[49]=t,e[50]=T);let E;e[51]===t?E=e[52]:(E=t(`web.movingParts.statusIssuesPanelState`,`Built, not live yet. Ctrl+L shows the issues of the chat you are in, Alt+G all of them. Screen code, read from each bot\u2019s own list; CRM goals, written step plans and \u201CCreated by me\u201D are not there yet. Executed only when live and checked.`),e[51]=t,e[52]=E);let D;e[53]!==T||e[54]!==E?(D={title:T,state:E},e[53]=T,e[54]=E,e[55]=D):D=e[55];let O;e[56]===t?O=e[57]:(O=t(`web.movingParts.statusIssueLabels`,`Every issue says whose bot made it`),e[56]=t,e[57]=O);let k;e[58]===t?k=e[59]:(k=t(`web.movingParts.statusIssueLabelsState`,`On Orca Dev, not yet checked on your screen with your own issues. A screen change only: Orca Dev needs no release, Build gets it at its next release, the Android app needs its own change. Orca does not yet record that you typed an issue yourself. Executed only when live and checked.`),e[58]=t,e[59]=k);let A;e[60]!==O||e[61]!==k?(A={title:O,state:k},e[60]=O,e[61]=k,e[62]=A):A=e[62];let j;e[63]===t?j=e[64]:(j=t(`web.movingParts.statusLeadIssues`,`Lead Bot: every bot\u2019s issues in one list`),e[63]=t,e[64]=j);let M;e[65]===t?M=e[66]:(M=t(`web.movingParts.statusLeadIssuesState`,`Built, not working yet: it needs a Build release and an Update, on Orca Dev too, because Dev runs on the Build server. Each issue stays its own bot\u2019s, seen together only by the Lead Bot on your account. Executed only when live and checked.`),e[65]=t,e[66]=M);let N;e[67]!==j||e[68]!==M?(N={title:j,state:M},e[67]=j,e[68]=M,e[69]=N):N=e[69];let P;e[70]===t?P=e[71]:(P=t(`web.movingParts.statusShubhamBot`,`Shubham Bot, an assistant on top of the whole app`),e[70]=t,e[71]=P);let F;e[72]===t?F=e[73]:(F=t(`web.movingParts.statusShubhamBotState`,`Planned, nothing built. An assistant of its own, separate from the voice in each chat. It knows every chat and every bot\u2019s issues, has its own voice, speaks up when something needs you, opens things for you, and can use the Orca page you have open. Today\u2019s Lead Bot gets this name. Executed only when live and checked.`),e[72]=t,e[73]=F);let I;e[74]!==P||e[75]!==F?(I={title:P,state:F},e[74]=P,e[75]=F,e[76]=I):I=e[76];let L;e[77]===t?L=e[78]:(L=t(`web.movingParts.statusCrmSignIn`,`Sign in to CRM on the Orca screen`),e[77]=t,e[78]=L);let R;e[79]===t?R=e[80]:(R=t(`web.movingParts.statusCrmSignInState`,`Planned: built and tested with a stand-in CRM, waiting for a release and your check. Sign in under the Devices list on the Orca screen; that computer then sends its chat and Floor names to your CRM account, never chat text, and lists your other computers\u2019 chats. The All chats page and its one-time code step are removed. A computer linked earlier with a code keeps sending. A sudden shutdown no longer loses the saved connection. Not tried with your CRM, so not Executed.`),e[79]=t,e[80]=R);let z;e[81]!==L||e[82]!==R?(z={title:L,state:R},e[81]=L,e[82]=R,e[83]=z):z=e[83];let B;e[84]!==h||e[85]!==v||e[86]!==x||e[87]!==a||e[88]!==w||e[89]!==D||e[90]!==A||e[91]!==N||e[92]!==I||e[93]!==z||e[94]!==l||e[95]!==f?(B=[a,l,f,h,v,x,w,D,A,N,I,z],e[84]=h,e[85]=v,e[86]=x,e[87]=a,e[88]=w,e[89]=D,e[90]=A,e[91]=N,e[92]=I,e[93]=z,e[94]=l,e[95]=f,e[96]=B):B=e[96];let V=B,H;e[97]===t?H=e[98]:(H=t(`web.movingParts.statusTitle`,`Where things stand on 16 Dec 2026`),e[97]=t,e[98]=H);let U;e[99]!==n||e[100]!==H?(U=(0,$.jsx)(`h3`,{id:n,className:`text-sm font-semibold`,children:H}),e[99]=n,e[100]=H,e[101]=U):U=e[101];let W;e[102]===V?W=e[103]:(W=(0,$.jsx)(`dl`,{className:`mt-2 space-y-2 text-sm leading-relaxed`,children:V.map(Ae)}),e[102]=V,e[103]=W);let G;return e[104]!==n||e[105]!==U||e[106]!==W?(G=(0,$.jsxs)(`section`,{"aria-labelledby":n,className:`rounded-xl border border-border bg-card px-4 py-3 text-card-foreground`,children:[U,W]}),e[104]=n,e[105]=U,e[106]=W,e[107]=G):G=e[107],G}function Ae(e){return(0,$.jsxs)(`div`,{children:[(0,$.jsx)(`dt`,{className:`font-medium`,children:e.title}),(0,$.jsx)(`dd`,{className:`text-muted-foreground`,children:e.state})]},e.title)}function je(){let e=(0,Q.c)(49),t=s(),n=(0,Z.useId)(),r;e[0]===t?r=e[1]:(r=t(`web.movingParts.awsTitle`,`Where AWS sits`),e[0]=t,e[1]=r);let i;e[2]!==n||e[3]!==r?(i=(0,$.jsx)(`h3`,{id:n,className:`font-semibold`,children:r}),e[2]=n,e[3]=r,e[4]=i):i=e[4];let a;e[5]===t?a=e[6]:(a=t(`web.movingParts.awsIntro`,`The CRM backend runs on AWS Lambda.`),e[5]=t,e[6]=a);let o;e[7]===a?o=e[8]:(o=(0,$.jsx)(`p`,{children:a}),e[7]=a,e[8]=o);let c;e[9]===t?c=e[10]:(c=t(`web.movingParts.awsLiveTitle`,`In use now`),e[9]=t,e[10]=c);let l;e[11]===c?l=e[12]:(l=(0,$.jsx)(`dt`,{className:`font-medium`,children:c}),e[11]=c,e[12]=l);let u;e[13]===t?u=e[14]:(u=t(`web.movingParts.awsLive`,`Orca Dev uses that AWS API for CRM sign-in, records and CRM documents. The CRM database is Neon.`),e[13]=t,e[14]=u);let d;e[15]===t?d=e[16]:(d=t(`web.movingParts.awsNames`,`Chat and workspace names (Step 5): the two tables are in Neon and the backend part is live on AWS, checked on 17 Dec. Connecting two computers with a real CRM sign-in is not checked yet.`),e[15]=t,e[16]=d);let f;e[17]===d?f=e[18]:(f=(0,$.jsx)(`p`,{className:`mt-1`,children:d}),e[17]=d,e[18]=f);let p;e[19]!==u||e[20]!==f?(p=(0,$.jsxs)(`dd`,{className:`text-muted-foreground`,children:[u,f]}),e[19]=u,e[20]=f,e[21]=p):p=e[21];let m;e[22]!==l||e[23]!==p?(m=(0,$.jsxs)(`div`,{children:[l,p]}),e[22]=l,e[23]=p,e[24]=m):m=e[24];let h;e[25]===t?h=e[26]:(h=t(`web.movingParts.awsPlannedTitle`,`Not on AWS yet`),e[25]=t,e[26]=h);let g;e[27]===h?g=e[28]:(g=(0,$.jsx)(`dt`,{className:`font-medium`,children:h}),e[27]=h,e[28]=g);let _;e[29]===t?_=e[30]:(_=t(`web.movingParts.awsSubscriptions`,`Checking subscriptions and the usage page (Step 3): built and tested privately. Handing one out is waiting for your decision.`),e[29]=t,e[30]=_);let v;e[31]===_?v=e[32]:(v=(0,$.jsx)(`dd`,{className:`text-muted-foreground`,children:(0,$.jsx)(`ul`,{className:`list-disc pl-5`,children:(0,$.jsx)(`li`,{children:_})})}),e[31]=_,e[32]=v);let y;e[33]!==g||e[34]!==v?(y=(0,$.jsxs)(`div`,{children:[g,v]}),e[33]=g,e[34]=v,e[35]=y):y=e[35];let b;e[36]!==m||e[37]!==y?(b=(0,$.jsxs)(`dl`,{className:`mt-2 space-y-2`,children:[m,y]}),e[36]=m,e[37]=y,e[38]=b):b=e[38];let x;e[39]===t?x=e[40]:(x=t(`web.movingParts.awsRule`,`Code goes to AWS only after it is tested separately and you approve it.`),e[39]=t,e[40]=x);let S;e[41]===x?S=e[42]:(S=(0,$.jsx)(`p`,{className:`mt-2`,children:x}),e[41]=x,e[42]=S);let C;return e[43]!==n||e[44]!==i||e[45]!==b||e[46]!==S||e[47]!==o?(C=(0,$.jsxs)(`section`,{"aria-labelledby":n,className:`rounded-xl border border-border bg-card px-4 py-3 text-sm leading-relaxed text-card-foreground`,children:[i,o,b,S]}),e[43]=n,e[44]=i,e[45]=b,e[46]=S,e[47]=o,e[48]=C):C=e[48],C}function Me(e){let t=(0,Q.c)(225),{headingId:n,showIntro:r,children:i}=e,a=r===void 0||r,o=s(),c=(0,Z.useId)(),l;t[0]===o?l=t[1]:(l=o(`web.movingParts.overviewLocal`,`Local`),t[0]=o,t[1]=l);let u=l,d;t[2]===o?d=t[3]:(d=o(`web.movingParts.overviewOptionalSync`,`Optional sync`),t[2]=o,t[3]=d);let f=d,p;t[4]===o?p=t[5]:(p=o(`web.movingParts.overviewNeverSynced`,`Never synced`),t[4]=o,t[5]=p);let m=p,h;t[6]===o?h=t[7]:(h=o(`web.movingParts.overviewChatSync`,`Local, or local and synced`),t[6]=o,t[7]=h);let g=h,_;t[8]===Symbol.for(`react.memo_cache_sentinel`)?(_=(0,$.jsx)(`span`,{"aria-hidden":!0,children:`\u2705`}),t[8]=_):_=t[8];let v;t[9]===o?v=t[10]:(v=o(`web.movingParts.overviewYes`,`Yes`),t[9]=o,t[10]=v);let y;t[11]===v?y=t[12]:(y=(0,$.jsxs)($.Fragment,{children:[_,(0,$.jsx)(`span`,{className:`sr-only`,children:v})]}),t[11]=v,t[12]=y);let b=y,x;t[13]===Symbol.for(`react.memo_cache_sentinel`)?(x=(0,$.jsx)(`span`,{"aria-hidden":!0,children:`\u274C`}),t[13]=x):x=t[13];let S;t[14]===o?S=t[15]:(S=o(`web.movingParts.overviewNo`,`No`),t[14]=o,t[15]=S);let C;t[16]===S?C=t[17]:(C=(0,$.jsxs)($.Fragment,{children:[x,(0,$.jsx)(`span`,{className:`sr-only`,children:S})]}),t[16]=S,t[17]=C);let w=C,T;t[18]===o?T=t[19]:(T=o(`web.movingParts.steps`,`Steps`),t[18]=o,t[19]=T);let E;t[20]===o?E=t[21]:(E=o(`web.movingParts.overviewStepRange`,`1\u20137`),t[20]=o,t[21]=E);let D;t[22]===o?D=t[23]:(D=o(`web.movingParts.overviewLaterSteps`,`8 onwards`),t[22]=o,t[23]=D);let O;t[24]!==T||t[25]!==E||t[26]!==D?(O=[T,E,D],t[24]=T,t[25]=E,t[26]=D,t[27]=O):O=t[27];let k;t[28]===o?k=t[29]:(k=o(`web.movingParts.overviewOrcaApplication`,`Orca application`),t[28]=o,t[29]=k);let A;t[30]!==u||t[31]!==k?(A=[k,u,u],t[30]=u,t[31]=k,t[32]=A):A=t[32];let j;t[33]===o?j=t[34]:(j=o(`web.movingParts.overviewCrmLogin`,`CRM login`),t[33]=o,t[34]=j);let M;t[35]!==j||t[36]!==b?(M=[j,b,b],t[35]=j,t[36]=b,t[37]=M):M=t[37];let N;t[38]===o?N=t[39]:(N=o(`web.movingParts.overviewManagedSubscriptions`,`CRM-managed AI subscriptions`),t[38]=o,t[39]=N);let P;t[40]!==N||t[41]!==b?(P=[N,b,b],t[40]=N,t[41]=b,t[42]=P):P=t[42];let F;t[43]===o?F=t[44]:(F=o(`web.movingParts.overviewDevices`,`Multiple devices`),t[43]=o,t[44]=F);let I;t[45]!==w||t[46]!==F||t[47]!==b?(I=[F,w,b],t[45]=w,t[46]=F,t[47]=b,t[48]=I):I=t[48];let L;t[49]===o?L=t[50]:(L=o(`web.movingParts.overviewDeviceStatus`,`Device online status`),t[49]=o,t[50]=L);let R;t[51]!==w||t[52]!==L||t[53]!==b?(R=[L,w,b],t[51]=w,t[52]=L,t[53]=b,t[54]=R):R=t[54];let z;t[55]===o?z=t[56]:(z=o(`web.movingParts.overviewCrossComputerChat`,`Cross-computer chat`),t[55]=o,t[56]=z);let B;t[57]!==w||t[58]!==z||t[59]!==b?(B=[z,w,b],t[57]=w,t[58]=z,t[59]=b,t[60]=B):B=t[60];let V;t[61]===o?V=t[62]:(V=o(`web.movingParts.overviewProjects`,`Floors`),t[61]=o,t[62]=V);let H;t[63]===o?H=t[64]:(H=o(`web.movingParts.overviewSharedDirectory`,`Shared directory`),t[63]=o,t[64]=H);let U;t[65]!==u||t[66]!==V||t[67]!==H?(U=[V,u,H],t[65]=u,t[66]=V,t[67]=H,t[68]=U):U=t[68];let W;t[69]===o?W=t[70]:(W=o(`web.movingParts.overviewChatHistory`,`Chat history`),t[69]=o,t[70]=W);let G;t[71]!==g||t[72]!==W?(G=[W,g,g],t[71]=g,t[72]=W,t[73]=G):G=t[73];let K;t[74]===o?K=t[75]:(K=o(`web.movingParts.overviewBotMemory`,`Bot memory`),t[74]=o,t[75]=K);let q;t[76]===o?q=t[77]:(q=o(`web.movingParts.overviewBotDrive`,`On Drive, local copy`),t[76]=o,t[77]=q);let J;t[78]!==u||t[79]!==K||t[80]!==q?(J=[K,u,q],t[78]=u,t[79]=K,t[80]=q,t[81]=J):J=t[81];let ee;t[82]===o?ee=t[83]:(ee=o(`web.movingParts.overviewDocuments`,`Documents`),t[82]=o,t[83]=ee);let te;t[84]!==u||t[85]!==f||t[86]!==ee?(te=[ee,u,f],t[84]=u,t[85]=f,t[86]=ee,t[87]=te):te=t[87];let Y;t[88]===o?Y=t[89]:(Y=o(`web.movingParts.storageAttachments`,`Attachments`),t[88]=o,t[89]=Y);let X;t[90]!==u||t[91]!==f||t[92]!==Y?(X=[Y,u,f],t[90]=u,t[91]=f,t[92]=Y,t[93]=X):X=t[93];let ne;t[94]===o?ne=t[95]:(ne=o(`web.movingParts.storageSettings`,`Settings`),t[94]=o,t[95]=ne);let re;t[96]!==u||t[97]!==f||t[98]!==ne?(re=[ne,u,f],t[96]=u,t[97]=f,t[98]=ne,t[99]=re):re=t[99];let ie;t[100]===o?ie=t[101]:(ie=o(`web.movingParts.overviewGoogleDrive`,`Google Drive`),t[100]=o,t[101]=ie);let ae;t[102]===o?ae=t[103]:(ae=o(`web.storage.manualLabel`,`Manual, chat sync planned`),t[102]=o,t[103]=ae);let oe;t[104]===ae?oe=t[105]:(oe=(0,$.jsx)(`a`,{className:`underline underline-offset-4`,href:`?page=features&tab=moving-parts&step=storage`,children:ae},`drive-manual`),t[104]=ae,t[105]=oe);let se;t[106]===o?se=t[107]:(se=o(`web.storage.agenticLabel`,`Chat sync, other sync optional later`),t[106]=o,t[107]=se);let ce;t[108]===se?ce=t[109]:(ce=(0,$.jsx)(`a`,{className:`underline underline-offset-4`,href:`?page=features&tab=moving-parts&compare=sync`,children:se},`drive-agentic`),t[108]=se,t[109]=ce);let le;t[110]!==ie||t[111]!==oe||t[112]!==ce?(le=[ie,oe,ce],t[110]=ie,t[111]=oe,t[112]=ce,t[113]=le):le=t[113];let ue;t[114]===o?ue=t[115]:(ue=o(`web.movingParts.overviewProviderCredentials`,`Provider credentials`),t[114]=o,t[115]=ue);let de;t[116]!==m||t[117]!==ue?(de=[ue,m,m],t[116]=m,t[117]=ue,t[118]=de):de=t[118];let fe;t[119]===o?fe=t[120]:(fe=o(`web.movingParts.overviewAppUpdates`,`App updates`),t[119]=o,t[120]=fe);let pe;t[121]!==fe||t[122]!==b?(pe=[fe,b,b],t[121]=fe,t[122]=b,t[123]=pe):pe=t[123];let me;t[124]!==O||t[125]!==A||t[126]!==M||t[127]!==P||t[128]!==I||t[129]!==R||t[130]!==B||t[131]!==U||t[132]!==G||t[133]!==J||t[134]!==te||t[135]!==X||t[136]!==re||t[137]!==le||t[138]!==de||t[139]!==pe?(me=[O,A,M,P,I,R,B,U,G,J,te,X,re,le,de,pe],t[124]=O,t[125]=A,t[126]=M,t[127]=P,t[128]=I,t[129]=R,t[130]=B,t[131]=U,t[132]=G,t[133]=J,t[134]=te,t[135]=X,t[136]=re,t[137]=le,t[138]=de,t[139]=pe,t[140]=me):me=t[140];let he=me,ge;t[141]!==a||t[142]!==o?(ge=a&&(0,$.jsx)(`p`,{className:`text-sm leading-relaxed text-muted-foreground`,children:o(`web.movingParts.overviewNote`,`This comparison describes the plan. Chat sync to Drive is not built yet. Both modes can use online CRM and provider services.`)}),t[141]=a,t[142]=o,t[143]=ge):ge=t[143];let _e;t[144]===a?_e=t[145]:(_e=a&&(0,$.jsx)(ke,{}),t[144]=a,t[145]=_e);let ve;t[146]===a?ve=t[147]:(ve=a&&(0,$.jsx)(je,{}),t[146]=a,t[147]=ve);let ye;t[148]===a?ye=t[149]:(ye=a&&(0,$.jsx)(Oe,{}),t[148]=a,t[149]=ye);let be;t[150]===o?be=t[151]:(be=o(`web.storage.christopherSetup`,`Christopher uses serverless automatically. Both modes include Google Drive. Chats stay on this PC today; Steps 6 and 7 plan syncing them to Drive and forking them.`),t[150]=o,t[151]=be);let xe;t[152]===be?xe=t[153]:(xe=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed`,children:be}),t[152]=be,t[153]=xe);let Se;t[154]===Symbol.for(`react.memo_cache_sentinel`)?(Se=(0,$.jsxs)(`colgroup`,{children:[(0,$.jsx)(`col`,{className:`w-[38%] sm:w-[40%]`}),(0,$.jsx)(`col`,{className:`w-[34%] sm:w-[30%]`}),(0,$.jsx)(`col`,{className:`w-[28%] sm:w-[30%]`})]}),t[154]=Se):Se=t[154];let Ce;t[155]===o?Ce=t[156]:(Ce=o(`web.movingParts.overviewFeature`,`Feature`),t[155]=o,t[156]=Ce);let we;t[157]===Ce?we=t[158]:(we=(0,$.jsx)(`th`,{scope:`col`,className:`px-2 py-2.5 font-semibold sm:px-4`,children:Ce}),t[157]=Ce,t[158]=we);let Te;t[159]===o?Te=t[160]:(Te=o(`web.movingParts.overviewChristopher`,`Christopher`),t[159]=o,t[160]=Te);let Ee;t[161]===Te?Ee=t[162]:(Ee=(0,$.jsx)(`th`,{scope:`col`,className:`px-2 py-2.5 font-semibold sm:px-4`,children:Te}),t[161]=Te,t[162]=Ee);let De;t[163]===o?De=t[164]:(De=o(`web.movingParts.overviewAgentic`,`Agentic`),t[163]=o,t[164]=De);let Ae;t[165]===De?Ae=t[166]:(Ae=(0,$.jsx)(`th`,{scope:`col`,className:`px-2 py-2.5 font-semibold sm:px-4`,children:De}),t[165]=De,t[166]=Ae);let Me;t[167]!==we||t[168]!==Ee||t[169]!==Ae?(Me=(0,$.jsx)(`thead`,{className:`border-b border-border bg-muted`,children:(0,$.jsxs)(`tr`,{children:[we,Ee,Ae]})}),t[167]=we,t[168]=Ee,t[169]=Ae,t[170]=Me):Me=t[170];let Pe;t[171]===he?Pe=t[172]:(Pe=(0,$.jsx)(`tbody`,{className:`divide-y divide-border`,children:he.map(Ne)}),t[171]=he,t[172]=Pe);let Fe;t[173]!==n||t[174]!==Me||t[175]!==Pe?(Fe=(0,$.jsx)(`div`,{className:`overflow-hidden rounded-xl border border-border bg-card text-card-foreground`,children:(0,$.jsxs)(`table`,{"aria-labelledby":n,className:`w-full table-fixed text-left text-sm leading-snug wrap-anywhere`,children:[Se,Me,Pe]})}),t[173]=n,t[174]=Me,t[175]=Pe,t[176]=Fe):Fe=t[176];let Ie;t[177]===o?Ie=t[178]:(Ie=o(`web.movingParts.agenticOptions`,`Agentic options`),t[177]=o,t[178]=Ie);let Le;t[179]!==c||t[180]!==Ie?(Le=(0,$.jsx)(`h3`,{id:c,className:`text-base font-semibold`,children:Ie}),t[179]=c,t[180]=Ie,t[181]=Le):Le=t[181];let Re;t[182]===o?Re=t[183]:(Re=o(`web.movingParts.agenticOptionsNote`,`Either option would still need Orca presence, CRM permissions, and chat routing.`),t[182]=o,t[183]=Re);let ze;t[184]===Re?ze=t[185]:(ze=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed text-muted-foreground`,children:Re}),t[184]=Re,t[185]=ze);let Be;t[186]===o?Be=t[187]:(Be=o(`web.movingParts.agenticServerless`,`Serverless`),t[186]=o,t[187]=Be);let Ve;t[188]===Be?Ve=t[189]:(Ve=(0,$.jsx)(`dt`,{className:`text-sm font-semibold`,children:Be}),t[188]=Be,t[189]=Ve);let He;t[190]===o?He=t[191]:(He=o(`web.movingParts.agenticServerlessDescription`,`AWS would handle presence and messaging. Peer transfers and remote control would require custom implementation if added.`),t[190]=o,t[191]=He);let Ue;t[192]===He?Ue=t[193]:(Ue=(0,$.jsx)(`dd`,{className:`text-sm leading-relaxed`,children:He}),t[192]=He,t[193]=Ue);let We;t[194]!==Ve||t[195]!==Ue?(We=(0,$.jsxs)(`div`,{className:`space-y-1 rounded-xl border border-border bg-card px-4 py-3 text-card-foreground`,children:[Ve,Ue]}),t[194]=Ve,t[195]=Ue,t[196]=We):We=t[196];let Ge;t[197]===o?Ge=t[198]:(Ge=o(`web.movingParts.agenticHeadscale`,`Headscale`),t[197]=o,t[198]=Ge);let Ke;t[199]===Ge?Ke=t[200]:(Ke=(0,$.jsx)(`dt`,{className:`text-sm font-semibold`,children:Ge}),t[199]=Ge,t[200]=Ke);let qe;t[201]===o?qe=t[202]:(qe=o(`web.movingParts.agenticHeadscaleDescription`,`Each PC would run a client on a self-hosted private network. Compatible tools could handle file transfers and Remote Desktop.`),t[201]=o,t[202]=qe);let Je;t[203]===qe?Je=t[204]:(Je=(0,$.jsx)(`dd`,{className:`text-sm leading-relaxed`,children:qe}),t[203]=qe,t[204]=Je);let Ye;t[205]!==Ke||t[206]!==Je?(Ye=(0,$.jsxs)(`div`,{className:`space-y-1 rounded-xl border border-border bg-card px-4 py-3 text-card-foreground`,children:[Ke,Je]}),t[205]=Ke,t[206]=Je,t[207]=Ye):Ye=t[207];let Xe;t[208]!==We||t[209]!==Ye?(Xe=(0,$.jsxs)(`dl`,{className:`grid gap-3 sm:grid-cols-2`,children:[We,Ye]}),t[208]=We,t[209]=Ye,t[210]=Xe):Xe=t[210];let Ze;t[211]!==i||t[212]!==c||t[213]!==Le||t[214]!==ze||t[215]!==Xe?(Ze=(0,$.jsxs)(`section`,{"aria-labelledby":c,className:`space-y-3`,children:[Le,ze,Xe,i]}),t[211]=i,t[212]=c,t[213]=Le,t[214]=ze,t[215]=Xe,t[216]=Ze):Ze=t[216];let Qe;return t[217]!==ge||t[218]!==_e||t[219]!==ve||t[220]!==ye||t[221]!==xe||t[222]!==Fe||t[223]!==Ze?(Qe=(0,$.jsxs)($.Fragment,{children:[ge,_e,ve,ye,xe,Fe,Ze]}),t[217]=ge,t[218]=_e,t[219]=ve,t[220]=ye,t[221]=xe,t[222]=Fe,t[223]=Ze,t[224]=Qe):Qe=t[224],Qe}function Ne(e){let[t,n,r]=e;return(0,$.jsxs)(`tr`,{children:[(0,$.jsx)(`th`,{scope:`row`,className:`px-2 py-2 align-top font-medium sm:px-4`,children:t}),(0,$.jsx)(`td`,{className:`px-2 py-2 align-top sm:px-4`,children:n}),(0,$.jsx)(`td`,{className:`px-2 py-2 align-top sm:px-4`,children:r})]},t)}function Pe(e){return[{id:`bot-home`,title:e(`web.features.entries.bot-home.title`,`Bot Home and fleet`),description:e(`web.features.entries.bot-home.description`,`Create and manage bots, organize the fleet, and open a bot\u2019s chat, work, and settings.`),group:`bots`,status:`available`,location:e(`web.features.entries.bot-home.location`,`Orca \u00B7 Bots`)},{id:`bot-items`,title:e(`web.features.entries.bot-items.title`,`Bot Items`),description:e(`web.features.entries.bot-items.description`,`Open the work items a bot is tracking, review their status, and continue a conversation on an item.`),group:`bots`,status:`available`,location:e(`web.features.entries.bot-items.location`,`Bot Home \u00B7 Items`),keywords:[e(`web.features.entries.bot-items.keyword1`,`tasks`),e(`web.features.entries.bot-items.keyword2`,`triage`),e(`web.features.entries.bot-items.keyword3`,`queue`),e(`web.features.entries.bot-items.keyword4`,`work items`)]},{id:`bot-memory`,title:e(`web.features.entries.bot-memory.title`,`Bot memory and skills`),description:e(`web.features.entries.bot-memory.description`,`Give a bot reusable instructions and skills. Review the memory it carries between runs.`),group:`bots`,status:`available`,location:e(`web.features.entries.bot-memory.location`,`Bot Home \u00B7 Settings`)},{id:`bot-workspace`,title:e(`web.features.entries.bot-workspace.title`,`Bot workspaces`),description:e(`web.features.entries.bot-workspace.description`,`Attach work to a bot, open its workspaces, and remove a workspace from the bot when no longer needed.`),group:`bots`,status:`available`,location:e(`web.features.entries.bot-workspace.location`,`Bot Home \u00B7 Workspaces`),keywords:[e(`web.features.entries.bot-workspace.keyword1`,`hand to bot`),e(`web.features.entries.bot-workspace.keyword2`,`remove from bot`)]},{id:`bot-control`,title:e(`web.features.entries.bot-control.title`,`Bot runs and collaboration`),description:e(`web.features.entries.bot-control.description`,`Hand work to bots and follow their updates. Hosts and integrations determine which tools each bot can use.`),group:`bots`,status:`setup`,location:e(`web.features.entries.bot-control.location`,`Bot Home`)},{id:`bot-sharing`,title:e(`web.features.entries.bot-sharing.title`,`Scoped bot chat sharing`),description:e(`web.features.entries.bot-sharing.description`,`Grant access to selected bot chats and choose who can send messages through the Dev CRM access policy.`),group:`bots`,status:`preview`,location:e(`web.features.entries.bot-sharing.location`,`Orca Dev \u00B7 CRM access`)},{id:`google-hosted`,title:e(`web.features.entries.google-hosted.title`,`Orca-hosted Google connection`),description:e(`web.features.entries.google-hosted.description`,`Orca-hosted sign-in for bot Google tools is listed as coming soon in the connection picker.`),group:`integrations`,status:`planned`,location:e(`web.features.entries.google-hosted.location`,`Bot Home \u00B7 Connect Google`)}]}function Fe(e){return[{id:`voice-chat`,title:e(`web.features.entries.voice-chat.title`,`Voice in every chat`),description:e(`web.features.entries.voice-chat.description`,`Talk to a Claude or Codex chat and hear the answer. Work you ask for goes to that chat with its own model, effort and access.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-chat.location`,`Orca Dev \u00B7 Chat composer`),keywords:[e(`web.features.entries.voice-chat.keyword1`,`talk`),e(`web.features.entries.voice-chat.keyword2`,`microphone`),e(`web.features.entries.voice-chat.keyword3`,`call`),e(`web.features.entries.voice-chat.keyword4`,`speech`)]}]}function Ie(e){return[{id:`voice-call`,title:e(`web.features.entries.voice-call.title`,`Live voice calls`),description:e(`web.features.entries.voice-call.description`,`Talk to a chat or bot and hear replies. Microphone access and speech settings are required.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-call.location`,`Orca Dev \u00B7 Chat composer`),keywords:[e(`web.features.entries.voice-call.keyword1`,`speech`),e(`web.features.entries.voice-call.keyword2`,`microphone`),e(`web.features.entries.voice-call.keyword3`,`call`),e(`web.features.entries.voice-call.keyword4`,`read aloud`)]},{id:`voice-engines`,title:e(`web.features.entries.voice-engines.title`,`Speech recognition & playback`),description:e(`web.features.entries.voice-engines.description`,`Choose browser speech or supported on-host recognition with Whisper or Nemotron. Local models need to be ready first.`),group:`voice`,status:`setup`,location:e(`web.features.entries.voice-engines.location`,`Orca Dev \u00B7 Voice call settings`),keywords:[e(`web.features.entries.voice-engines.keyword1`,`STT`),e(`web.features.entries.voice-engines.keyword2`,`TTS`),e(`web.features.entries.voice-engines.keyword3`,`transcription`),e(`web.features.entries.voice-engines.keyword4`,`model`),e(`web.features.entries.voice-engines.keyword5`,`local`)]},{id:`voice-push`,title:e(`web.features.entries.voice-push.title`,`Voice cues and hands-free turns`),description:e(`web.features.entries.voice-push.description`,`Use Listen and Done or Hey Ryan and Done to start and finish a request. You can interrupt playback to speak again.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-push.location`,`Orca Dev \u00B7 Voice call settings`),keywords:[e(`web.features.entries.voice-push.keyword1`,`barge-in`),e(`web.features.entries.voice-push.keyword2`,`wake word`),e(`web.features.entries.voice-push.keyword3`,`dun dun done`)]},{id:`voice-speaker`,title:e(`web.features.entries.voice-speaker.title`,`Speaker verification`),description:e(`web.features.entries.voice-speaker.description`,`Enroll your voice before using the optional local speaker filter.`),group:`voice`,status:`setup`,location:e(`web.features.entries.voice-speaker.location`,`Orca Dev \u00B7 Voice call settings`),keywords:[e(`web.features.entries.voice-speaker.keyword1`,`speaker enrollment`),e(`web.features.entries.voice-speaker.keyword2`,`owner filter`)]},{id:`voice-confirm`,title:e(`web.features.entries.voice-confirm.title`,`Spoken approval and cancellation`),description:e(`web.features.entries.voice-confirm.description`,`Review an action as it is read back, then approve or cancel it in voice mode.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-confirm.location`,`Orca Dev \u00B7 Voice call`)},{id:`voice-context`,title:e(`web.features.entries.voice-context.title`,`Voice chat context`),description:e(`web.features.entries.voice-context.description`,`Give the selected target context from the current chat so it can follow the request.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-context.location`,`Orca Dev \u00B7 Voice call`)},{id:`voice-fleet`,title:e(`web.features.entries.voice-fleet.title`,`Fleet calls and transfers`),description:e(`web.features.entries.voice-fleet.description`,`Start a voice call from the bot fleet and transfer the conversation to another available bot.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-fleet.location`,`Orca Dev \u00B7 Bot fleet`)},{id:`voice-history`,title:e(`web.features.entries.voice-history.title`,`Voice call history`),description:e(`web.features.entries.voice-history.description`,`Reopen recent calls from the bot fleet.`),group:`voice`,status:`preview`,location:e(`web.features.entries.voice-history.location`,`Orca Dev \u00B7 Bot fleet`)}]}function Le(e){return[{id:`native-chat`,title:e(`web.features.entries.native-chat.title`,`Claude and Codex chat`),description:e(`web.features.entries.native-chat.description`,`Start a structured chat in a workspace, choose a supported model and review responses, tool calls and approvals.`),group:`chat`,status:`setup`,location:e(`web.features.entries.native-chat.location`,`Orca \u00B7 Workspace tabs`),keywords:[e(`web.features.entries.native-chat.keyword1`,`Claude Code`),e(`web.features.entries.native-chat.keyword2`,`Codex`),e(`web.features.entries.native-chat.keyword3`,`native chat`),e(`web.features.entries.native-chat.keyword4`,`agent session`)]},{id:`chat-composer`,title:e(`web.features.entries.chat-composer.title`,`Chat composer and context`),description:e(`web.features.entries.chat-composer.description`,`Add files, images and context from the workspace, paste longer text, and queue messages when the host supports it.`),group:`chat`,status:`available`,location:e(`web.features.entries.chat-composer.location`,`Orca \u00B7 Chat composer`),keywords:[e(`web.features.entries.chat-composer.keyword1`,`attachment`),e(`web.features.entries.chat-composer.keyword2`,`prompt`),e(`web.features.entries.chat-composer.keyword3`,`paste`),e(`web.features.entries.chat-composer.keyword4`,`queue`)]},{id:`chat-rail`,title:e(`web.features.entries.chat-rail.title`,`Message rail`),description:e(`web.features.entries.chat-rail.description`,`Jump between messages and expand the conversation rail to inspect message context.`),group:`chat`,status:`available`,location:e(`web.features.entries.chat-rail.location`,`Orca \u00B7 Chat`),keywords:[e(`web.features.entries.chat-rail.keyword1`,`Alt+P`),e(`web.features.entries.chat-rail.keyword2`,`timeline`),e(`web.features.entries.chat-rail.keyword3`,`message navigation`)]},{id:`chat-history`,title:e(`web.features.entries.chat-history.title`,`Resume chat sessions`),description:e(`web.features.entries.chat-history.description`,`Reopen supported sessions from workspace history and continue a conversation after reconnecting.`),group:`chat`,status:`available`,location:e(`web.features.entries.chat-history.location`,`Orca \u00B7 Workspace chat`)},{id:`chat-permissions`,title:e(`web.features.entries.chat-permissions.title`,`Agent tool approvals`),description:e(`web.features.entries.chat-permissions.description`,`Review permission requests and control which supported tools a chat can use.`),group:`chat`,status:`available`,location:e(`web.features.entries.chat-permissions.location`,`Orca \u00B7 Chat`)}]}function Re(e){return[{id:`projects`,title:e(`web.features.entries.projects.title`,`Floors, folders and Git worktrees`),description:e(`web.features.entries.projects.description`,`Add an existing folder or repository, create a folder from the Add Floor browser, and open isolated Git worktrees.`),group:`workspaces`,status:`available`,location:e(`web.features.entries.projects.location`,`Orca \u00B7 Workspace list`),keywords:[e(`web.features.entries.projects.keyword1`,`clone`),e(`web.features.entries.projects.keyword2`,`new folder`),e(`web.features.entries.projects.keyword3`,`floor setup`)]},{id:`workspace-board`,title:e(`web.features.entries.workspace-board.title`,`Workspace board`),description:e(`web.features.entries.workspace-board.description`,`See workspace and agent status in a board on profiles where the feature is enabled.`),group:`workspaces`,status:`preview`,location:e(`web.features.entries.workspace-board.location`,`Orca \u00B7 Workspace list`)},{id:`activity`,title:e(`web.features.entries.activity.title`,`Activity inbox`),description:e(`web.features.entries.activity.description`,`Follow agent attention, unread sessions, and activity from the workspace list.`),group:`workspaces`,status:`available`,location:e(`web.features.entries.activity.location`,`Orca \u00B7 Activity`)},{id:`workspace-layout`,title:e(`web.features.entries.workspace-layout.title`,`Workspace tabs and pane splits`),description:e(`web.features.entries.workspace-layout.description`,`Group terminal, chat, browser, editor and diff tabs. Split views to work side by side.`),group:`workbench`,status:`available`,location:e(`web.features.entries.workspace-layout.location`,`Orca \u00B7 Workspace tabs`)},{id:`workspace-ports`,title:e(`web.features.entries.workspace-ports.title`,`Workspace ports`),description:e(`web.features.entries.workspace-ports.description`,`Inspect listening services and open forwarded ports when the host supports forwarding.`),group:`workspaces`,status:`setup`,location:e(`web.features.entries.workspace-ports.location`,`Orca \u00B7 Workspace ports`),keywords:[e(`web.features.entries.workspace-ports.keyword1`,`forward`),e(`web.features.entries.workspace-ports.keyword2`,`preview service`)]},{id:`workspace-cleanup`,title:e(`web.features.entries.workspace-cleanup.title`,`Workspace cleanup rules`),description:e(`web.features.entries.workspace-cleanup.description`,`Review the workspaces that match cleanup rules before running cleanup.`),group:`workspaces`,status:`available`,location:e(`web.features.entries.workspace-cleanup.location`,`Settings \u00B7 Workspace cleanup`)},{id:`workbench-files`,title:e(`web.features.entries.workbench-files.title`,`File explorer and quick open`),description:e(`web.features.entries.workbench-files.description`,`Browse, search and edit workspace files, including hidden files and Markdown.`),group:`workbench`,status:`available`,location:e(`web.features.entries.workbench-files.location`,`Orca \u00B7 Workspace files`),keywords:[e(`web.features.entries.workbench-files.keyword1`,`Monaco`),e(`web.features.entries.workbench-files.keyword2`,`file tree`),e(`web.features.entries.workbench-files.keyword3`,`search`)]},{id:`source-control`,title:e(`web.features.entries.source-control.title`,`Git changes and commits`),description:e(`web.features.entries.source-control.description`,`Inspect, stage, diff and commit changes from a Git worktree. Open linked reviews and follow checks.`),group:`workbench`,status:`available`,location:e(`web.features.entries.source-control.location`,`Orca \u00B7 Source control`)},{id:`browser-use`,title:e(`web.features.entries.browser-use.title`,`Browser tabs and agent browser use`),description:e(`web.features.entries.browser-use.description`,`Open pages in supported browser tabs and share selected elements or screenshots with an agent.`),group:`workbench`,status:`setup`,location:e(`web.features.entries.browser-use.location`,`Orca \u00B7 Workspace browser`),keywords:[e(`web.features.entries.browser-use.keyword1`,`browser annotations`),e(`web.features.entries.browser-use.keyword2`,`design mode`)]},{id:`spaces`,title:e(`web.features.entries.spaces.title`,`Spaces`),description:e(`web.features.entries.spaces.description`,`Open shared Spaces where a connected account or host supports them.`),group:`workspaces`,status:`setup`,location:e(`web.features.entries.spaces.location`,`Orca \u00B7 Space`)}]}function ze(e){return[{id:`automation-schedule`,title:e(`web.features.entries.automation-schedule.title`,`Scheduled automations`),description:e(`web.features.entries.automation-schedule.description`,`Run supported agent jobs on a schedule and inspect the results of past runs.`),group:`automations`,status:`setup`,location:e(`web.features.entries.automation-schedule.location`,`Orca \u00B7 Automations`),keywords:[e(`web.features.entries.automation-schedule.keyword1`,`recurring`),e(`web.features.entries.automation-schedule.keyword2`,`cron`),e(`web.features.entries.automation-schedule.keyword3`,`run history`)]},{id:`automation-webhook`,title:e(`web.features.entries.automation-webhook.title`,`Webhook triggers`),description:e(`web.features.entries.automation-webhook.description`,`Configure a bot webhook to wake a run from a supported external event.`),group:`automations`,status:`setup`,location:e(`web.features.entries.automation-webhook.location`,`Bot Home \u00B7 Webhooks`),keywords:[e(`web.features.entries.automation-webhook.keyword1`,`event trigger`),e(`web.features.entries.automation-webhook.keyword2`,`HTTP`)]},{id:`orchestration-runs`,title:e(`web.features.entries.orchestration-runs.title`,`Multi-agent runs`),description:e(`web.features.entries.orchestration-runs.description`,`Dispatch and follow workers, record task progress, and collect results in one orchestration run.`),group:`automations`,status:`setup`,location:e(`web.features.entries.orchestration-runs.location`,`Orca \u00B7 Agent orchestration`),keywords:[e(`web.features.entries.orchestration-runs.keyword1`,`coordination`),e(`web.features.entries.orchestration-runs.keyword2`,`worker`),e(`web.features.entries.orchestration-runs.keyword3`,`dispatch`)]},{id:`crm-access`,title:e(`web.features.entries.crm-access.title`,`CRM browser access`),description:e(`web.features.entries.crm-access.description`,`Sign in through CRM and open the workspace or bot chats allowed by the Orca Dev access policy.`),group:`crm`,status:`setup`,location:e(`web.features.entries.crm-access.location`,`Orca Dev \u00B7 CRM`),keywords:[e(`web.features.entries.crm-access.keyword1`,`session`),e(`web.features.entries.crm-access.keyword2`,`direct entry`),e(`web.features.entries.crm-access.keyword3`,`sign in`)]}]}function Be(e){return[{path:`/contacts`,title:e(`web.features.samCrm.contacts`,`Contacts and clients`),description:e(`web.features.samCrm.contactsDescription`,`Manage contacts, clients, leads, deals, companies and vendors.`)},{path:`/projects`,title:e(`web.features.samCrm.projects`,`Projects and tasks`),description:e(`web.features.samCrm.projectsDescription`,`Track projects, tasks, subtasks, milestones, shares and attachments.`)},{path:`/goals`,title:e(`web.features.samCrm.goals`,`Goals and reports`),description:e(`web.features.samCrm.goalsDescription`,`Plan goals and review team, weekly and monthly reports.`)},{path:`/services`,title:e(`web.features.samCrm.services`,`Products and services`),description:e(`web.features.samCrm.servicesDescription`,`Manage services, service teams, scope of work and business models.`)},{path:`/finance-dashboard`,title:e(`web.features.samCrm.finance`,`Finance and banking`),description:e(`web.features.samCrm.financeDescription`,`Review transactions, bank statements, ledgers, expenses and recurring payments.`)},{path:`/invoice-builder`,title:e(`web.features.samCrm.invoices`,`Invoices`),description:e(`web.features.samCrm.invoicesDescription`,`Create invoices and export them to PDF.`)},{path:`/sops`,title:e(`web.features.samCrm.sops`,`Procedures and SOP runs`),description:e(`web.features.samCrm.sopsDescription`,`Browse, maintain and track standard operating procedures.`)},{path:`/knowledge-bank`,title:e(`web.features.samCrm.knowledge`,`Knowledge and documents`),description:e(`web.features.samCrm.knowledgeDescription`,`Open the knowledge bank, wiki pages, drawings and Source of Truth.`)},{path:`/org-members`,title:e(`web.features.samCrm.members`,`Organization and access`),description:e(`web.features.samCrm.membersDescription`,`Review members, departments, branches, hierarchy and project access.`)},{path:`/discussions`,title:e(`web.features.samCrm.discussions`,`Discussions and notes`),description:e(`web.features.samCrm.discussionsDescription`,`Read and contribute to CRM discussions, questions and notes.`)},{path:`/mcp-handled`,title:e(`web.features.samCrm.mcp`,`MCP run library`),description:e(`web.features.samCrm.mcpDescription`,`Browse definitions, execution reports, usage and tutorials.`)},{path:`/attendance`,title:e(`web.features.samCrm.attendance`,`Attendance`),description:e(`web.features.samCrm.attendanceDescription`,`Review attendance, check in and request attendance corrections.`)}].map(({path:e,title:t,description:n})=>({id:`sam-crm:${e.slice(1)}`,source:`web`,group:`crm`,status:`available`,destination:{route:`crm`,samCrm:e},title:t,description:n}))}var Ve=Object.assign({"../../components/bots/bots.feature.ts":Pe,"../../components/chat-voice/chat-voice.feature.ts":Fe,"../../components/native-chat/composer/controls/voice-mode.feature.ts":Ie,"../../components/native-chat/native-chat.feature.ts":Le,"../../components/sidebar/workspaces.feature.ts":Re,"./automation.feature.ts":ze});function He(e){let t={repos:[],isLinearConnected:!0,mcpServersAvailable:!0,mobileEmulatorCreationEnabled:!0,managedBrowserCreationEnabled:!0,showAgentDashboardExperiment:!0,defaultWorktreeHostAvailable:!0},n=he({...t,isWebClient:!0,isWindows:!1,isMac:!1},e),r=[...he({...t,isWebClient:!1,isWindows:!0,isMac:!1},e),...he({...t,isWebClient:!1,isWindows:!1,isMac:!0},e)],i=new Set(n.map(e=>e.id)),a=new Map;for(let t of[...n,...r]){let n=se(t),r=a.get(t.id);r?r.searchEntries?.push(...n):a.set(t.id,{id:`settings:${t.id}`,source:`settings`,title:t.title,description:t.description,group:t.id===`drive`?`crm`:`settings`,status:t.group===`experimental`?`preview`:t.group===`setup`||t.id===`drive`||t.id===`devices`?`setup`:`available`,location:i.has(t.id)?e(`web.features.locations.settings`,`Settings`):e(`web.features.locations.desktopSettings`,`Desktop Settings`),destination:t.id===`drive`?{devPage:`drive`}:void 0,searchEntries:n})}return[...a.values()]}function Ue(e){let t=e(`web.features.locations.botConnectors`,`Bot Home \u00B7 Add a connector`),n=e(`web.features.locations.botApps`,`Bot Home \u00B7 Add an app`);return[...fe.map(n=>{let r=de.find(e=>e.route===`connector`&&e.connector===n.id);return{id:`connector:${n.id}`,source:`connector`,title:n.label,description:r?le(r):e(`web.features.connectorDescription`,`Connect this service to a bot.`),group:`integrations`,status:n.available?`setup`:`planned`,location:t}}),...de.flatMap(e=>e.route===`mcp`?[{id:`mcp-app:${e.id}`,source:`connector`,title:e.name,description:le(e),group:`integrations`,status:`setup`,location:n}]:[]),...ue(new Set).map(t=>({id:`composio:${t.slug}`,source:`connector`,title:t.name,description:t.line,group:`integrations`,status:`setup`,location:e(`web.features.locations.composio`,`Bot Home \u00B7 Composio`)}))]}function We(e,t,n=!1){let r=e=>e===`plugins`?`preview`:e===`mobile`?`setup`:`available`,i=[...R(e,!1,!0,!0).map(e=>({id:`web:${e.route}`,source:`web`,title:e.label,description:e.hint,group:`pages`,status:e.route===`crm`&&!n||e.route===`knowledge`||e.route===`accounts`?`setup`:`available`,destination:e.route===`features`?void 0:{route:e.route}})),...ae.map(t=>({id:`rail:${t}`,source:`rail`,title:oe(e,t),description:``,group:`pages`,status:r(t),location:t===`plugins`?e(`web.features.locations.desktopNavigation`,`Desktop navigation`):e(`web.features.locations.orcaNavigation`,`Orca navigation`)})),...He(e),...pe().map(t=>({id:`command:${t.id}`,source:`command`,title:t.title,description:t.description,group:`commands`,status:`available`,location:e(`web.features.locations.commandPalette`,`Command palette`),keywords:t.verbKeywords})),...ge.map(t=>({id:`tour:${t.id}`,source:`tour`,title:t.title,description:t.caption,group:`workbench`,status:t.kind===`agent-status-mockup`?`preview`:`available`,location:e(`web.features.locations.orcaTour`,`Orca product tour`)})),...Ue(e),...Object.values(Ve).flatMap(t=>t(e)).map(e=>({...e,source:`declared`}))];t&&(i.push({id:`crm:files`,source:`web`,title:e(`web.features.crmFiles`,`CRM Files`),description:e(`web.features.crmFilesDescription`,`Browse allowed CRM projects and folders, inspect versions, and download files.`),group:`crm`,status:`setup`,destination:{devPage:`crm-files`}}),i.push({id:`crm:devices`,source:`web`,title:e(`web.features.crmDevices`,`User-wise devices`),description:e(`web.features.crmDevicesDescription`,`See the devices each person has added to the CRM, and rename or remove them.`),group:`crm`,status:`setup`,destination:{devPage:`crm-devices`}})),n&&i.push(...Be(e));let a=new Set;for(let e of i){if(a.has(e.id))throw Error(`Duplicate Orca feature ID: ${e.id}`);a.add(e.id)}return i}var Ge=[`pages`,`workspaces`,`workbench`,`chat`,`voice`,`bots`,`automations`,`integrations`,`crm`,`commands`,`settings`],Ke=[`available`,`setup`,`preview`,`planned`],qe=`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Company \u00B7 Orca features</title>
  </head>
  <body>
    <main>
      <article data-id="channel:dev" data-status="planned" data-added="2026-12-15">
        <h2>Orca Dev Company</h2>
        <p>A separate development environment for Company features.</p>
        <blockquote>
          I am going to create two more Orca: one Orca Dev Company and Orca Build Company.
        </blockquote>
      </article>
      <article data-id="channel:build" data-status="planned" data-added="2026-12-15">
        <h2>Orca Build Company</h2>
        <p>A separate Company release with its own feature selection.</p>
      </article>
      <article data-id="channel:connection" data-status="planned" data-added="2026-12-15">
        <h2>CRM connection</h2>
        <p>Company will have its own connection. No Company endpoint is configured.</p>
        <blockquote>There'll be a different connection for that.</blockquote>
      </article>
    </main>
  </body>
</html>
`,Je=`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Shubham \u00B7 Orca features</title>
  </head>
  <body>
    <main>
      <article
        data-id="chat:independent-chat-engine"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Keep chats running during Dev and Build updates</h2>
        <p>
          To be executed. Give each computer\u2019s chat engine its own update schedule. A normal
          Dev or Build screen update would leave the same Claude or Codex reply and its tools
          running. The Android app and its Build Web view could rejoin that reply without
          sending the message again.
        </p>
        <p data-implementation>
          Item 104 proposes keeping one local runtime per existing profile. Start with separate
          releases for the screens. Keep the same addresses, sign-ins, permissions and history.
        </p>
        <p data-limits>
          Schedule engine maintenance when work finishes. A crash or PC shutdown can interrupt
          a reply. Check what completed before continuing in a new turn.
        </p>
        <ul>
          <li data-update="2026-12-20">
            For compatible owner-authorized Windows updates, keep the running chat, tools,
            approvals and terminal through reconnect. Continuity remains Planned until checked
            live.
          </li>
        </ul>
      </article>
      <article
        data-id="web:features"
        data-status="available"
        data-added="2026-12-15"
        data-done="2026-12-15"
      >
        <h2>Features</h2>
        <p>Find Orca capabilities and track requests separately for Shubham and Company.</p>
        <blockquote>
          also make sure whenever we add a new feature it automatically gets updated in the features
          page
        </blockquote>
        <ul>
          <li data-update="2026-12-15">
            The first Dev release listed 153 capabilities in 11 categories. A missed rebuild when a
            new declaration was added led to a fix in the file watcher.
          </li>
          <li data-update="2026-12-15">
            Features and Moving Parts now share one entry in Search pages. The environment tabs
            switch between Shubham, Company and Differences.
          </li>
          <li data-update="2026-12-15">
            Bookmarks with ?page=moving-parts now open ?page=features&amp;tab=moving-parts in place.
            The selected step or comparison, other query options and fragment survive the redirect.
          </li>
        </ul>
        <p data-implementation>
          Open Features from the bottom bar or at /?page=features. The catalog reads routes, app
          rail destinations, Settings, commands, tour cards, connectors and *.feature.ts
          declarations. Stable IDs attach requests to their catalog entries. Features compares the
          two environments. Moving Parts compares Christopher with Agentic.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/WebFeaturePage.tsx</li>
          <li data-file>src/renderer/src/web/routes/web-feature-catalog.ts</li>
          <li data-file>src/renderer/src/web/routes/feature-log.ts</li>
          <li data-file>config/build-plugins/feature-catalog-watch.ts</li>
          <li data-file>src/renderer/src/web/routes/web-route.ts</li>
        </ul>
        <p data-verification>
          The catalog passed 24 focused tests, including checks for discovery, renaming and removal.
          The final route passed seven tests and all six views at 390 and 1440 px with a disposable
          CRM session, including Back, Forward, reload and one search result.
        </p>
        <p data-release>
          Shubham Dev published the catalog in generation 20261215203643, the combined page in
          20261215233423 and the bookmark correction in 20261215234139.
        </p>
        <p data-limits>
          A capability needs a registry entry or a feature declaration. New directories must be
          included in the Dev build.
        </p>
        <ul>
          <li data-commit="805c1cee33508348542671c397f04aca7c466eff">
            Discover and filter capabilities
          </li>
          <li data-commit="0a124f9bd9299a68134a10155776c7229f246c94">
            Localize feature declarations
          </li>
          <li data-commit="a97e5e523405a7de86808d991e157e3fa6f87524">
            Combine both views and separate the logs
          </li>
          <li data-commit="afd822fdb0950c6a929335e3969299b7f0fc5d5b">
            Rewrite legacy bookmarks in place
          </li>
        </ul>
      </article>
      <article
        data-id="web:moving-parts"
        data-status="available"
        data-added="2026-12-15"
        data-done="2026-12-15"
      >
        <h2>Moving Parts</h2>
        <p>Follow Christopher setup one step at a time and compare Agentic options.</p>
        <blockquote>
          All tables that we discussed till now place them in the right places.
        </blockquote>
        <ul>
          <li data-update="2026-12-15">
            The first page opened with an empty canvas and a collapsible sidebar. The local PC
            diagram became the first of four Christopher steps. The right sidebar and Previous and
            Next now select a single step.
          </li>
          <li data-update="2026-12-15">
            Each step gained Diagram and Moving Parts tabs. Earlier connections stay visible as the
            diagram grows, with captions underneath.
          </li>
          <li data-update="2026-12-15">
            Main now precedes Step 1. Christopher uses Serverless automatically. The choice between
            Serverless and Headscale appears only under Agentic.
          </li>
          <li data-update="2026-12-16">
            Plan change: Christopher mode now runs through Step 7. Step 5 keeps chat and workspace
            names in the database, Step 6 adds object storage and Step 7 forks synced chats. Agentic
            starts at Step 8. Step 10 adds bots and skill injection.
          </li>
          <li data-update="2026-12-16">
            Step 10 storage is decided and not built: records in the database, files on Drive and a
            local copy. Main now lists where the Christopher mode switch, one chat per workspace,
            Steps 8 and 9 and this decision stand.
          </li>
          <li data-update="2026-12-16">
            Main and Features now name Christopher Steps 1 to 7. Steps 1 and 2 are delivered, Step 2
            on Dev only. Steps 3 to 7 are not.
          </li>
        </ul>
        <p data-implementation>
          Main opens a 16-row overview. The 14 Agentic tables are grouped by topic. Christopher
          starts with a local PC, then adds SamCRM, subscription assignments and the proposed
          second-PC Build test. Step 3 links to storage. Steps 5 to 7 are planned, and \u201CChristopher
          mode completed\u201D appears below Step 7 as not reached. Agentic Steps 8 and 9 find computers
          running Orca and continue a chat from a different machine. Step 10 adds bots and skill
          injection.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/WebMovingParts.tsx</li>
          <li data-file>src/renderer/src/web/routes/MovingPartsDiagram.tsx</li>
          <li data-file>src/renderer/src/web/routes/MovingPartsStepTabs.tsx</li>
          <li data-file>src/renderer/src/web/routes/moving-parts-comparisons.ts</li>
        </ul>
        <p data-verification>
          All eight step and tab combinations passed browser checks. Testers checked the overview,
          14 comparison tables with 92 rows, keyboard, touch, history and deep links at 320, 390,
          820 and 1440 px with a disposable CRM session.
        </p>
        <p data-release>
          The Agentic tables reached Shubham Dev in generation 20261215230613. The combined page
          followed in 20261215233423.
        </p>
        <p data-limits>
          The walkthrough describes the plan. Chat names in the database are built privately and not live. Drive sync, forking,
          device discovery, cross-computer chat and skill injection are not built. Bot and skill
          storage is decided. The Agentic network choice remains open.
        </p>
        <ul>
          <li data-commit="529d3343006afb5cedfdd2204d51c335efe6be40">
            Start with the empty diagram layout
          </li>
          <li data-commit="690be64d85af4b80a3f840f1b42cf21d5adba659">
            Describe the four Christopher steps
          </li>
          <li data-commit="3a9fa5eb12fd1786d4583207efca423358bfaab9">
            Show one Christopher step at a time
          </li>
          <li data-commit="11e3abf90502113b0148682e6c17bc6db3b45b32">
            Keep earlier diagram layers visible
          </li>
          <li data-commit="6a1b974b896c69fa3fc3341175fe4393781e6785">
            Add both tabs to every step
          </li>
          <li data-commit="7e7aed56233341628dda8ceefdc69e2e3c51c85b">Compare operating modes</li>
          <li data-commit="e876fb479d857d97b38719f9a3e6302275eaebad">
            Group the Agentic tables by topic
          </li>
          <li data-commit="a97e5e523405a7de86808d991e157e3fa6f87524">
            Place Moving Parts inside Features
          </li>
        </ul>
      </article>
      <article data-id="channel:dev" data-status="available">
        <h2>Orca Dev</h2>
        <p>Shubham uses the current Orca Dev environment.</p>
        <blockquote>
          The current thing that we are working on, Orca Dev, is basically Shubham's version.
        </blockquote>
        <ul>
          <li data-update="2026-12-15">
            Company received a separate plan for Dev, Build and its connection. The environment tabs
            change which log you see.
          </li>
        </ul>
        <p data-implementation>
          Shubham combines recorded requests with the catalog. Company reads only its plan.
          Differences matches stable IDs and leaves every undecided Company feature open.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/shubham-features.html</li>
          <li data-file>src/renderer/src/web/routes/company-features.html</li>
          <li data-file>src/renderer/src/web/routes/FeatureDifferences.tsx</li>
        </ul>
        <p data-verification>
          The six views passed with a disposable CRM session at 320, 390, 820 and 1440 px.
        </p>
        <p data-release>Shubham Dev generation 20261215233423 introduced the separate logs.</p>
        <ul>
          <li data-commit="a97e5e523405a7de86808d991e157e3fa6f87524">
            Separate the Shubham and Company plans
          </li>
        </ul>
      </article>
      <article data-id="channel:build" data-status="available">
        <h2>Orca Build</h2>
        <p>Check for updates to the installed Orca app from the bottom bar.</p>
        <ul>
          <li data-update="2026-12-12">
            The browser gained update checks and progress reporting. Build then moved to the bottom
            right, keeping Search pages centered.
          </li>
          <li data-update="2026-12-16">
            The laptop Build uses an Update button to check GitHub for a newer compiled snapshot.
            Applying it fast-forwards the Build checkout and restarts the local Orca runtime.
          </li>
        </ul>
        <p data-implementation>
          The Dev button opens Build. In Build, check the installed revision and look for a newer
          release. Install update appears when one is available and shows progress while the server
          restarts.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/WebBuildButton.tsx</li>
          <li data-file>config/scripts/release/operations/orca-windows-build-update.mjs</li>
        </ul>
        <p data-verification>
          The separate speech backend update reconnected on 14 Dec 2026. The combined Features page
          was verified on Dev only.
        </p>
        <p data-limits>
          Updating can interrupt active sessions while Orca restarts. Publishing a Dev change alone
          does not update the installed Build.
        </p>
        <ul>
          <li data-commit="e10548eeef5f4159f36094ce55f6f7e6e8185aed">
            Add the browser update flow
          </li>
          <li data-commit="06e92693e05798a7f1db8430bc0174e6249012f9">
            Validate update status and report progress
          </li>
          <li data-commit="45013ab37739746ffd7a5af65a152f31b599aa6a">
            Move Build to the bottom right
          </li>
        </ul>
      </article>
      <article data-id="channel:connection" data-status="available" data-group="crm">
        <h2>CRM connection</h2>
        <p>Orca Dev uses its existing CRM sign-in and services.</p>
        <ul>
          <li data-update="2026-12-15">
            An alternate local configuration was tested with fixtures and then stopped. Shubham Dev
            kept its existing connection.
          </li>
        </ul>
        <p data-implementation>
          Orca Dev uses the existing AWS CRM service for sign-in, records and CRM documents. The
          initial Connections, Models and Usage dashboard gained a session gate before the full CRM
          workspace was added.
        </p>
        <ul>
          <li data-file>cloud/crm-connections/handler.mjs</li>
          <li data-file>config/scripts/browser-crm-gate/crm-session-gate.mjs</li>
          <li data-file>config/scripts/browser-crm-gate/dev-connector.mjs</li>
        </ul>
        <p data-verification>
          The alternate configuration passed readback, loader, connection and startup checks on test
          data.
        </p>
        <p data-release>Shubham Dev kept the hosted service. No Company endpoint was configured.</p>
        <ul>
          <li data-commit="16455ab23bd438b4f0a2093d4b3b58bee8e84bd5">
            Add CRM connection summaries
          </li>
          <li data-commit="8a2e3c532cb2bee0083d3462bfcfee7b12f61f5f">Build the CRM dashboard</li>
          <li data-commit="fae40e60a8274cc7240b7c8a3aedec9af4e0c703">Require CRM sign-in on Dev</li>
        </ul>
      </article>
      <article data-id="web:orca" data-status="available">
        <h2>Orca</h2>
        <p>Open floors, terminals and agent chats in the browser workspace.</p>
        <ul>
          <li data-update="2026-12-13">The web navigation bar gained Search pages.</li>
          <li data-update="2026-12-14">
            Approved Dev users gained direct access to the configured local runtime through CRM
            sign-in.
          </li>
        </ul>
        <p data-implementation>
          The browser workspace exposes Claude and Codex choices and floor controls. On Shubham
          Dev, the signed-in user can enter without a separate Connect to Orca step.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/main.tsx</li>
          <li data-file>src/renderer/src/components/tab-bar/strip/TabBarAgentQuickLaunch.tsx</li>
          <li data-file>config/scripts/browser-crm-gate/dev-connector.mjs</li>
        </ul>
        <p data-verification>
          Shubham confirmed the workspace opened after CRM sign-in. Signed-out requests to protected
          routes were denied and 27 focused checks passed.
        </p>
        <p data-release>Direct entry reached Shubham Dev in generation 20261214220627.</p>
        <p data-limits>
          Seeing a provider in the workspace does not establish that a CRM subscription has been
          assigned or tested.
        </p>
        <ul>
          <li data-commit="a73a44159d8cf0f8b6fa2a606841045d624b88d8" data-github="confirmed">
            Show Claude and Codex in the browser workspace
          </li>
          <li data-commit="528297f2aae9568a9ab939243ee86ecd9809ab0d">
            Expose route search in the bottom bar
          </li>
          <li data-commit="1e495ea5ede5c95167b7d10e7bd41f2efb674c57">
            Restore local direct entry for the Dev trial
          </li>
        </ul>
      </article>
      <article
        data-id="web:crm"
        data-status="available"
        data-group="crm"
        data-added="2026-12-15"
        data-done="2026-12-15"
      >
        <h2>SamCRM</h2>
        <p>Open the SamCRM workspace from Search pages \u2192 CRM.</p>
        <blockquote>integrate the whole crm as a route please</blockquote>
        <ul>
          <li data-update="2026-12-15">
            The CRM route gained the full frontend, with existing sign-in, bottom navigation and
            older CRM links preserved.
          </li>
          <li data-update="2026-12-15">
            Saved drawing previews now load through the authenticated CRM service.
          </li>
          <li data-update="2026-12-18">
            Executed and checked: Alt+N opens the CRM notes (your private notebook, the same one the CRM
            keeps) as a native full-window screen in the Orca Dev web app, replacing the earlier
            Alt+N that opened the CRM tools page (Connections, Models, Usage). It matches the Agentic
            Claude Manager build: the same list, new note, search, edit, delete and drag-to-reorder,
            Escape, Alt+N again or Close to leave, saving an unsaved note first. A \u201CNotes\u201D entry in
            Search pages opens the same screen for touch. It reads and writes the same notes as the
            SamCRM notebook through your Dev CRM sign-in (nothing new on the server). Live on Dev (page
            generation 20261218112228). Checked with a made-up CRM account in a private browser run
            (47 of 47, real Chrome at desktop, phone 360 and 390 wide and landscape: open and close
            with Alt+N, Escape and Close, edit, save, new, delete in two taps, search, drag to
            reorder and keep the order after a reload, a failed save or order, signed-out and CRM
            down messages, every touch target 44 px) on my build and again on the served Dev files,
            and 23 unit tests. Not checked with your real CRM sign-in and your real notes: your
            check is still pending. The CRM tools page stays reachable from its own button.
          </li>
          <li data-update="2026-12-18">
            Executed and checked on the Build web app of this PC (release 0a3af757, live 18 Dec
            16:05 IST after one restart; terminals and Dev unchanged): Notes with an in-page CRM
            sign-in and a small allow-listed relay in the Build server (token only in an HttpOnly
            cookie of your own browser, rate-limited sign-in, no logging; switched on by a file
            in the data folder, delete it to turn it off), together with the phone layout, the
            keyboard fixes and the Floors / Devices views. Checked live: the page serves the
            release, the relay answers signed-out on the tailnet address, the launcher now owns
            the Build server and the Update preflight passes. Checked before with a made-up CRM in
            real Chrome at phone width and with unit tests. Not checked: your real CRM sign-in and
            notes, the keyboard on a real phone, a real press of Update.
          </li>
          <li data-update="2026-12-18">
            Published on 18 Dec after review: GitHub orca-build main is now 0a3af757 (a normal
            fast-forward from d1948a1b, 11 commits, source files only, no credentials or private
            data found). The Update check on this PC now says the installed release is the newest
            (current and latest are both 0a3af757); the earlier \u201CCould not verify a release\u201D is
            gone. That was a check, not an install: nothing was installed or restarted. The laptop
            has not pulled this yet.
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.85, version code 49): the CRM notes as a native Notes
            screen in the phone app, working with every PC off. A one-tap \u201CNotes\u201D button sits beside
            the Search pages field on the bottom bar (on every screen that shows the bar, hidden
            only while the keyboard is open), and \u201CNotes\u201D is in the Search pages list next to Orca
            mobile. First time you sign in to the CRM inside the app (username and password typed
            once; the password is never kept, the session goes to the phone\u2019s secure storage, and a
            Sign out button ends it). Then the same private notebook the CRM keeps: list, new note,
            search, edit and save, delete in two taps, and Move up / Move down to reorder (saved to
            the CRM, so the order matches SamCRM\u2019s and your Alt+N notes). It talks to the CRM
            directly, so no PC needs to be on. Live as signed Orca Tailnet 0.0.85 (49) on the
            private update channel (+51 KB over 0.0.84; same signer; the updater selects it from
            0.0.78 to 0.0.84). Checked in a 320, 360 and 390 px browser run of the real screen and
            bar with a made-up CRM account (50 of 50: sign-in, wrong password, a kept and an expired
            session, offline with Retry, save, reorder, delete, sign-out, no password stored, bar
            fits at 320 px) and 33 unit tests. No handset or emulator was available, so installing
            it, the first start, the real keyboard, hardware Back, and above all signing in to your
            real CRM account from the phone are not verified: your phone check is still pending
            (Settings \u2192 Android app update \u2192 Check for updates, then Search pages \u2192 Notes).
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.86, version code 50): a \u201CWeb
            view\u201D button in the phone app that opens the whole Orca Dev web app inside the app, over
            Tailscale, so every web feature (CRM tab, devices, notes, Search pages, Features) is on the
            phone at once. The button sits beside Notes on the bottom Search pages bar (a globe icon,
            with the label on wider phones), and \u201CWeb view (Orca web app)\u201D is near the top of the
            Search pages list. It opens the Dev page (16789) in a guarded view: only that address
            loads, every path of it works, other links open in the phone\u2019s browser, the sign-in is kept,
            Android Back goes back inside the page and then leaves. If the PC is off or the phone is
            not on Tailscale it says so, with Retry, Back and \u201COpen Orca Build web (16787) instead\u201D.
            Live as signed Orca Tailnet 0.0.86 (50) on the private update channel (+9 KB over 0.0.85;
            same signer; the updater selects it from 0.0.78 to 0.0.85). Checked in a 320 to 412 px
            browser run of the real bar and screen (66 of 66: button placement and 44 px targets,
            only the Dev origin loads with every path, other links refused, Retry, the Build
            fallback, the 30 second slow message) and unit tests. No handset was available, so
            installing it, the first start, signing in to the Dev web app inside the phone\u2019s web
            view, the keyboard over the composer and hardware Back are not verified: your phone
            check is still pending (Settings \u2192 Android app update \u2192 Check for updates, then tap
            Web view).
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.87, version code 51): the phone\u2019s Web view now opens the
            Orca BUILD web app (port 16787 on this PC), not Dev. Settings \u2192 Web view has \u201CWeb view
            shows\u201D (Build by default, Dev only when you choose it) and \u201CWeb view device\u201D (this PC
            or the laptop at port 16788): you choose the computer
            once, it is remembered across restarts, and every Web view tap opens it directly. The
            Web view header has a \u201CChange device\u201D button and a settings gear, and a line under it
            says which app, port and computer is open. The page is laid out as the web app\u2019s
            desktop layout, like a phone browser\u2019s \u201CDesktop site\u201D (desktop user agent, a 980 px
            wide layout zoomed out to fit, pinch to zoom in). If the computer cannot be reached the
            screen says so with Retry, Back and, on this PC, a tap to try the Dev web app instead.
            The Build web app has no CRM tab or CRM sign-in, so Notes and the User-wise devices
            page are Dev-only there; the native Notes button is unchanged. Live as signed Orca
            Tailnet 0.0.87 (51) on the private update channel (+13.9 KB over 0.0.86; same signer).
            Checked in a 320 to 390 px browser run of the real screen and settings page (43 checks)
            and in real Chrome against the live Build page with the same viewport script (980 px
            wide, desktop layout), and unit tests. No handset was available, so installing it, the
            first start, how the real Android web view lays the page out, the keyboard over the
            composer and hardware Back are not verified: your phone check is still pending.
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.88, version code 52): the phone\u2019s Web view is now full
            screen. The app\u2019s own title bar and its bottom Search pages, Notes and Web view bar are
            gone while the Web view is open, so you see the Orca web app\u2019s own bottom bar once. The
            page is drawn under the status bar and the gesture bar with the safe areas kept clear
            and shortens above the keyboard. The way out is a slim semi-transparent grey tab on the
            right edge: drag it up or down (its place is remembered; it stops short of the top bar
            and of the message box area), tap it or slide it in to open a small menu with Exit Web
            view, Change device, Web view settings and Reload, and the menu says which app, port and
            computer is open. Android Back first closes the menu, then goes back inside the page, then
            leaves the Web view; a Back that goes nowhere leaves instead of looping. The tab is also on
            the first-time picker and on the \u201Ccould not be reached\u201D screen, which keep Retry and Back.
            Settings \u2192 Web view has \u201CAndroid bars\u201D: Show (default) or Hide in the Web view, which also
            hides the clock bar and gesture bar (swipe from the edge to show them). Build by default,
            the device chosen once, and the desktop layout stay as in 0.0.87. Live as signed Orca
            Tailnet 0.0.88 (52) on the private update channel (+12.7 KB over 0.0.87; same signer).
            Checked in a 320 to 915 px portrait and landscape browser run of the real screen (58
            checks: bars absent, page fills the screen between the safe areas, handle, menu, drag and
            remembered position, Back rules, failure screen, hidden-bars setting) and in real Chrome
            over the live Build page (nothing interactive under the tab), and unit tests. No handset
            was available, so installing it, the first start, how the real Android bars hide and
            return, and the tab over the real web app on a phone are not verified: your phone check
            is still pending.
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.90, version code 54): the phone\u2019s Web view of the Build web
            app (served as it is, no Build release was made). It now reads the screen: Settings \u2192 Web
            view \u2192 \u201CWeb view layout\u201D is Auto (default) or Desktop, and \u201CWeb view size\u201D is Normal, Large
            (default) or Extra large, which divides the page width by 1, 1.15 or 1.3 so everything is
            drawn bigger. Auto gives a portrait phone a 600 px wide page (522 at Large), a tablet or a
            phone held wide its real width, and keeps the phone\u2019s own user agent; Desktop sends a
            desktop user agent and a 980 px page. The Build web app has no phone layout of its own, so
            when a chat opens too narrow to type in the Web view presses the web app\u2019s own \u201CToggle
            right sidebar\u201D and \u201CToggle sidebar\u201D buttons once for that chat, so the chat gets the width;
            reopen either panel with its button. Browser zoom is off: no pinch, no double-tap zoom, no
            zoom buttons, the page scale is locked; the size setting is how to make things bigger. The
            web app\u2019s own bottom bar (Search pages, Build) is hidden while the keyboard is open or a
            text field has focus and comes back after. A chat opening no longer opens the keyboard: a
            text field takes focus only from your tap or from typing. Buttons keep their drawn size but
            take taps from a wider area (up to 10 px past the edge, about 36 dp for the small ones);
            the exit handle\u2019s touch area is 28 \u00D7 72 dp. The Dev web app already has the keyboard fix at
            its source and its own phone layout; the Build gets them in its next release. A pinch that
            changed the chat text size was not added: that size is a setting shared with the PC, so a
            pinch on the phone would change it on the desktop too. Live as signed Orca Tailnet 0.0.90
            (54) on the private update channel (same signer). Checked against the live Build page in
            real Chrome with the app\u2019s own script at 360, 390, 412, 430 and 800 px wide and landscape
            (no horizontal scroll, the chat opens unfocused with room to type, a tap on the composer
            focuses it and typing works, the bar hides and returns) and in a 97-check run of the real
            screen, plus unit tests. No handset was available, so installing it, how the real Android
            web view applies the script, the real keyboard and the tap areas on a thumb are not
            verified: your phone check is still pending.
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.91, version code 55): the phone\u2019s Web view no longer shows a
            reconnecting phase on open. One Web view page is created quietly about 1.5 seconds after the
            app starts (when a computer is saved) and kept for the whole app session: opening Web view
            only shows that page, already loaded and connected, and leaving only hides it (it is
            never destroyed on exit). A new page is made only for a new computer, flavour or layout,
            Reload, Retry or a lost renderer. Settings \u2192 Web view \u2192 \u201CKeep Web view ready\u201D (On by
            default; Off loads it only when opened and drops it when left; it costs some memory and a
            little battery). A native spinner covers the page until the web app reports its connection
            ready, for at most 3.5 seconds. When the app comes back after 20 seconds or more in the
            background, or the page reports the network is back, the page reconnects at once instead
            of waiting out its own 0.5 to 15 second back-off (one quiet status check first if it says
            it is ready; never a reconnect of a ready connection). Measured against the live Build
            page in headless Chrome: a dropped socket recovers in about 0.63 seconds on its own and
            0.13 to 0.21 seconds with the resume script, and the reconnect leaves the open chat and the
            lists intact. Not a background socket: Android can still freeze the page in the background,
            so a short resync after a long absence is possible; a foreground service was not added (your
            decision is pending). No handset was available: install, the real background freezing, an
            off-screen page keeping its socket, memory, Tailscale start-up timing and battery are not
            verified: your phone check is still pending.
          </li>
        </ul>
        <p data-implementation>
          The initial Connections, Models and Usage screen gained an Alt+N overlay on 14 Dec 2026; on 18 Dec 2026 you asked for Alt+N to open the CRM notes instead.
          The full SamCRM frontend now runs inside the Orca shell at /?page=crm. Nested paths follow
          browser history. The Files and Drive links and bottom navigation remain available.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/SamCrmApp.tsx</li>
          <li data-file>src/renderer/src/web/routes/sam-crm-route.ts</li>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
          <li data-file>config/scripts/browser-crm-gate/sam-crm-embed.patch</li>
        </ul>
        <p data-verification>
          Of 113 routes, 91 rendered, five redirected, 15 enforced admin restrictions and two
          required WhatsApp. The disposable backend covered contact creation, project denial,
          downloads, stored drawings, Alt+N, Escape, reload and 390 px navigation. Thirteen focused
          tests passed.
        </p>
        <p data-release>
          Shubham Dev generation 20261215221036 included the full frontend and preview fix.
          Signed-out access redirected to CRM sign-in.
        </p>
        <p data-limits>
          Attendance regularization hit an upstream database error. SOP document editing and local
          MCP execution require Christopher services. Signed-in checks used disposable accounts.
        </p>
        <ul>
          <li data-commit="4217fe1a6db254c2bcbefb319539b6a5a5786fee">Open CRM with Alt+N</li>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Integrate the SamCRM frontend
          </li>
          <li data-commit="4a7d973e3f436a9a4d4d7913f53db0e73f0a9234">
            Load stored previews through CRM
          </li>
        </ul>
      </article>
      <article data-id="crm-access" data-status="setup" data-group="crm" data-done="2026-12-14">
        <h2>CRM browser access</h2>
        <p>
          Use CRM sign-in to open the authorized Dev workspace. Remember me is optional on each
          device.
        </p>
        <blockquote>remove the requirement of doing this for evey pc please remove it</blockquote>
        <ul>
          <li data-update="2026-12-14">
            The first CRM gate separated browser data by account. Direct entry then removed the
            extra Connect to Orca pairing prompt for the Dev trial. Shubham confirmed \u201COrca
            workspace opens\u201D.
          </li>
          <li data-update="2026-12-15">
            The five-second session check now runs in the background. Returning to the window checks
            only when due, keeping drafts and chat selection visible.
          </li>
          <li data-update="2026-12-15">
            The sign-in redesign added accessible field labels, autofill, Show password and an
            unchecked Remember me control.
          </li>
        </ul>
        <p data-implementation>
          Without Remember me, the browser uses a session cookie. With it, reopening the browser
          uses the remaining verified CRM session for up to seven days. A late response cannot
          restore revoked access.
        </p>
        <ul>
          <li data-file>config/scripts/browser-crm-gate/crm-sign-in-page.mjs</li>
          <li data-file>config/scripts/browser-crm-gate/crm-session-gate.mjs</li>
          <li data-file>src/renderer/src/web/routes/CrmBrowserGuard.tsx</li>
          <li data-file>src/renderer/src/web/routes/crm-profile-store.ts</li>
          <li data-file>config/scripts/browser-crm-gate/test/crm-tabs-check.mjs</li>
        </ul>
        <p data-verification>
          Three refocus cycles caused zero extra requests or loading screens. One overdue return
          triggered a single check. Disposable sessions covered reopen, outage recovery, logout and
          revocation. Keyboard checks passed on the live sign-in form at 1440 \u00D7 900 and 320 \u00D7 640.
        </p>
        <p data-release>
          Shubham Dev published direct entry in 20261214220627 and quiet checks in 20261215202347.
          The redesigned form went live after the connector restarted on 15 Dec 2026.
        </p>
        <p data-limits>
          Sign-out, CRM expiry, revocation or a connector restart can end the session earlier. The
          seven-day limit was tested with fixtures. Build coverage is unconfirmed.
        </p>
        <ul>
          <li data-commit="fae40e60a8274cc7240b7c8a3aedec9af4e0c703">
            Gate Dev access through CRM
          </li>
          <li data-commit="5d0487426dbe4c30182ab0597daabae422fb863b">
            Separate browser storage by account
          </li>
          <li data-commit="1e495ea5ede5c95167b7d10e7bd41f2efb674c57">
            Remove the extra pairing step on Dev
          </li>
          <li data-commit="3f245ad722d2b1e452a33d71316d617d8b9f6fa9">
            Revalidate in the background
          </li>
          <li data-commit="1b7632dc97e1b127881fe1a473e022852675b06c">
            Add Remember me and redesign sign-in
          </li>
        </ul>
      </article>
      <article data-id="crm:devices" data-status="setup" data-group="crm" data-added="2026-12-18">
        <h2>User-wise devices</h2>
        <p>See the devices each person has added to the CRM, and rename or remove them.</p>
        <ul>
          <li data-update="2026-12-18">
            To be executed: a section of Orca\u2019s own CRM tab (?page=crm&amp;section=devices) and an
            entry in Search pages. Part of the web build; the SamCRM front end is not involved.
            Built and tested privately; the CRM backend and the sign-in front restart come first.
          </li>
          <li data-update="2026-12-20">
            Administrators should see devices in their own organization. Only device owners
            should edit their devices. Refresh on changes without polling.
          </li>
        </ul>
        <p data-limits>It shows no online or offline state and no last-seen time.</p>
      </article>
      <article data-id="crm:files" data-status="setup" data-group="crm" data-done="2026-12-14">
        <h2>CRM Files</h2>
        <p>Browse allowed projects, folders and file versions in CRM Files.</p>
        <ul>
          <li data-update="2026-12-15">
            The full SamCRM integration preserved the existing ?page=crm&amp;section=files link.
          </li>
        </ul>
        <p data-implementation>
          Project and folder selection narrows the file list to the current CRM account. Open
          version history or download an allowed file through the CRM service.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/WebCrmFiles.tsx</li>
          <li data-file>config/scripts/browser-crm-gate/crm-files-routes.mjs</li>
          <li data-file>config/scripts/browser-crm-gate/crm-files-routes.test.mjs</li>
        </ul>
        <p data-verification>
          At 1280 \u00D7 800 and 360 \u00D7 740, Edge fixtures verified downloaded bytes, versions, folder
          navigation, project restrictions and organization boundaries. Signed-out live requests
          were denied.
        </p>
        <p data-release>The first version reached Shubham Dev in generation 20261214230719.</p>
        <p data-limits>
          A CRM session and project access are required. Full parity with the reference and
          real-account acceptance remain open.
        </p>
        <ul>
          <li data-commit="1ac53f1cb2363670850b0608d2f606279c642ece">
            Add scoped CRM Files and Drive settings
          </li>
        </ul>
      </article>
      <article data-id="settings:drive" data-status="setup" data-group="crm" data-done="2026-12-14">
        <h2>Google Drive settings</h2>
        <p>Review the connection to Google Drive from Settings.</p>
        <ul>
          <li data-update="2026-12-15">
            Both operating modes gained manual links back to the existing connection settings.
          </li>
        </ul>
        <p data-implementation>
          Settings \u2192 Drive opens at /orca?settings=drive. The panel distinguishes checking,
          unavailable, unconfigured, disconnected and connected states. The Dev connector handles
          the Google OAuth flow.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/settings/DriveSettingsPane.tsx</li>
          <li data-file>config/scripts/browser-crm-gate/drive-oauth-routes.mjs</li>
        </ul>
        <p data-verification>
          Desktop and phone-width fixtures confirmed Connect was disabled without configuration.
          Signed-out status and connect requests were denied on Dev.
        </p>
        <p data-release>Shubham Dev generation 20261214230719 included Drive settings.</p>
        <p data-limits>
          Connecting a real Google account requires a web OAuth client on the Dev server. Live
          Google authorization was outside these checks.
        </p>
        <ul>
          <li data-commit="1ac53f1cb2363670850b0608d2f606279c642ece">
            Add Drive settings and OAuth routes
          </li>
        </ul>
      </article>
      <article
        data-id="storage:google-drive"
        data-status="available"
        data-group="crm"
        data-added="2026-12-15"
        data-done="2026-12-15"
      >
        <h2>Google Drive storage</h2>
        <p>Open Google Drive manually in both modes.</p>
        <blockquote>
          The Google Drive is going to be in both the Agentic version and the Christopher version
          but the Christopher version is going to be a simpler version.
        </blockquote>
        <ul>
          <li data-update="2026-12-15">
            Earlier plan, replaced on 16 Dec: Christopher kept conversations and their JSONL files
            on this PC only.
          </li>
          <li data-update="2026-12-16">
            Christopher now plans chat sync to Drive in Step 6 and forking from the synced JSONL in
            Step 7. Neither is built.
          </li>
        </ul>
        <p data-implementation>
          Moving Parts links Step 3 to the storage diagram. The Christopher and Agentic comparisons
          both lead to manual Drive access and the existing settings.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/GoogleDriveStorage.tsx</li>
          <li data-file>src/renderer/src/web/routes/MovingPartsStorageDiagram.tsx</li>
          <li data-file>src/renderer/src/web/routes/MovingPartsStepTabs.tsx</li>
        </ul>
        <p data-verification>
          A disposable CRM session covered both Drive links, storage navigation and links back to
          the walkthrough across four viewport sizes.
        </p>
        <p data-release>Manual access reached Shubham Dev in generation 20261215233423.</p>
        <p data-limits>
          No automatic sync was enabled. Live Google sign-in and a physical phone were outside these
          checks.
        </p>
        <ul>
          <li data-commit="a97e5e523405a7de86808d991e157e3fa6f87524">
            Add manual Drive access to both modes
          </li>
        </ul>
      </article>
      <article data-id="voice-chat" data-status="preview" data-group="voice">
        <h2>Voice in every chat</h2>
        <p>
          Talk to a Claude or Codex chat and hear the answer. Work you ask for goes to that chat
          with its own model, effort and access.
        </p>
        <p data-implementation>
          A small voice service on this PC turns speech into text, lets Claude Haiku decide what to
          say or hand down, and speaks the reply. The browser carries the audio and writes to the
          open chat. Only the owner can reach it, through Orca Dev. The orb opens a panel with mute,
          stop talking, end, the current work and the voice settings. Where it is offered it takes the place of the old Call; Build and the laptop keep the old Call.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/chat-voice/chat-voice-bridge.ts</li>
          <li data-file>src/renderer/src/components/chat-voice/ChatVoicePanel.tsx</li>
          <li data-file>config/voice-layer/bot.py</li>
          <li data-file>config/scripts/browser-crm-gate/voice-route.mjs</li>
        </ul>
        <p data-limits>
          Orca Dev only. A spoken yes is taken only for the exact request just read out, and longer
          permission requests need a tap. It does not recognize who is speaking.
        </p>
      </article>
      <article data-id="voice-push" data-status="preview" data-group="voice" data-done="2026-12-14">
        <h2>Voice cues and hands-free turns</h2>
        <p>
          Say Hey Ryan to start a request or interrupt playback, pause as needed and say Done to
          finish.
        </p>
        <ul>
          <li data-update="2026-12-14">
            The optional Listen and Done trial initially missed some cue words and could submit
            speech without a fresh cue. The first clear Done now ends the turn, and stray repeats
            leave held work intact.
          </li>
          <li data-update="2026-12-14">
            The opening phrase changed from Listen to Hey Ryan. The recognizer also handles fast
            repetitions such as \u201Cdun dun done\u201D.
          </li>
          <li data-update="2026-12-14">
            A rapid Hey Ryan after Done could drop the completed request in After I finish mode. The
            fix keeps the completed turn while accepting the next cue. An explicit spoken
            cancellation can still stop a held action.
          </li>
        </ul>
        <p data-implementation>
          The voice session recognizes the start cue and ends a turn on Done. The next cue
          interrupts speech playback while the previous completed action proceeds. The tests also
          cover repeated Done and spoken cancellation.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-listen-done.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/session/listen-done-words.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-brain-turn.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/ui/voice-listen-done-setting.tsx</li>
        </ul>
        <p data-verification>
          615 voice tests and web typecheck passed. All 12 isolated race runs on the released
          revision produced 24 expected turns and 20 expected mock actions.
        </p>
        <p data-release>Shubham Dev generation 20261214223605 included the fix.</p>
        <p data-limits>
          The cue mode is a preview. These race checks used simulated actions. A signed-in
          microphone test and reliable owner-only recognition remain open.
        </p>
        <ul>
          <li data-commit="07314f58c29a184080a1b6855efba07d0d7e3d74">
            Add optional Listen and Done turns
          </li>
          <li data-commit="6f849ffa4437187087797094fae81ffdf4733257">Take the first clear Done</li>
          <li data-commit="3da473081c86ef1663f819bb6f7eb39f1800afde">Handle fast repetitions</li>
          <li data-commit="1eb10ce359f4e51668368e49b6d14a2cbea78b40">
            Support Hey Ryan and interruption
          </li>
          <li data-commit="82becc076c47ef722bb938842b75105d91531230">
            Keep requests completed by Done
          </li>
          <li data-commit="32e6ce05fa37dfa9432b36b0d197ea39e969bb5a">
            Honor explicit cancellation
          </li>
        </ul>
      </article>
      <article data-id="voice-confirm" data-status="preview" data-group="voice">
        <h2>Spoken approval and cancellation</h2>
        <p>Hear an action before approving or cancelling it.</p>
        <ul>
          <li data-update="2026-12-13">
            The preview began requiring a complete readout and an unambiguous reply.
          </li>
          <li data-update="2026-12-14">
            A stray Done leaves a held request intact. An explicit cancellation still stops it after
            Hey Ryan.
          </li>
        </ul>
        <p data-implementation>
          The action waits until the readout finishes. Starting another request or mentioning a
          cancellation word in passing does not cancel the previous action.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/voice-mode/bridge/voice-approval-reading.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-action-gate.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-request-readout.ts</li>
        </ul>
        <p data-verification>
          The Dev voice suite passed 615 checks after the cancellation fix. Isolated rapid-cue tests
          covered held work and interruption.
        </p>
        <p data-limits>The preview does not guarantee speaker identity.</p>
        <ul>
          <li data-commit="5097b12c0fe4d9108d33e5503b11a44d9dcd96ab">Require a complete readout</li>
          <li data-commit="561694225e6b316f1fe966a32a7a9f6df6246251">
            Ignore stray Done on held work
          </li>
          <li data-commit="32e6ce05fa37dfa9432b36b0d197ea39e969bb5a">
            Keep explicit cancellation available
          </li>
        </ul>
      </article>
      <article data-id="voice-call" data-status="preview" data-group="voice">
        <h2>Live voice calls</h2>
        <p>Start a call beside Send and see which chat is listening.</p>
        <ul>
          <li data-update="2026-12-13">
            The voice bar began showing its target chat across tab changes and renames.
          </li>
          <li data-update="2026-12-14">
            The panel gained a remembered position. Chat and the bot fleet gained call controls.
          </li>
        </ul>
        <p data-implementation>
          The composer connects the microphone and reply playback to the selected chat. Speech
          settings are available before capture. Chrome can resume recognition after an
          interruption.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/voice-mode/bridge/voice-agent-bridge.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/ui/VoiceModePill.tsx</li>
          <li data-file>src/renderer/src/components/voice-mode/ui/use-voice-bar-placement.ts</li>
          <li data-file>
            src/renderer/src/components/voice-mode/speech/web-speech/web-speech-session.ts
          </li>
        </ul>
        <p data-verification>
          376 tests and recorded-speech checks covered chat actions across both providers. Seeded
          chats verified target naming. Synthetic calls covered setup, movement and ending a call.
        </p>
        <p data-release>
          Shubham Dev generation 20261213220935 showed the target name. Generation 20261214152303
          included the later controls.
        </p>
        <p data-limits>
          These checks did not establish physical microphone reliability or live provider latency.
        </p>
        <ul>
          <li data-commit="465181e7e0756345dd625c153672bd12ccb5551c">
            Connect calls to the active chat
          </li>
          <li data-commit="3b77a798d055aafbf2cfeb018e2b829354d17d72">Show the target name</li>
          <li data-commit="12bc9f15b2df27c07cf675eab64fa3171dde1bbd">
            Remember the panel position
          </li>
          <li data-commit="7a49566e69409944d2f5b503d173d7b1028a521b">
            Expose call controls in Chat and Fleet
          </li>
        </ul>
      </article>
      <article
        data-id="voice-engines"
        data-status="setup"
        data-group="voice"
        data-done="2026-12-13"
      >
        <h2>Speech recognition and playback</h2>
        <p>Choose browser speech or supported on-host recognition with Whisper or Nemotron.</p>
        <ul>
          <li data-update="2026-12-14">
            \u201CGo on\u201D can replay the interrupted sentence without repeating an action. New English
            profiles prefer Google UK English Male when available.
          </li>
          <li data-update="2026-12-14">
            Both Nemotron models gained Live and After I finish timing options. The chosen timing
            persists.
          </li>
        </ul>
        <p data-implementation>
          Local transcription lists model sizes and readiness. Whisper offers multiple model sizes.
          Nemotron can stream text during speech or wait until the speaker finishes.
        </p>
        <ul>
          <li data-file>src/main/speech/model-catalog.ts</li>
          <li data-file>
            src/renderer/src/components/voice-mode/speech/local-host/local-host-model.ts
          </li>
          <li data-file>
            src/renderer/src/components/voice-mode/ui/voice-local-transcription-panel.tsx
          </li>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-replay.ts</li>
        </ul>
        <p data-verification>
          58 timing checks passed. On one 97-word sample, both timings had a 2.1% word error rate.
          Median final text arrived after 0.89 seconds in Live and 1.59 seconds in After I finish. A
          synthetic replay ran once without repeating an action.
        </p>
        <p data-release>
          The separate Build speech backend restarted and reconnected. Dev reached Listening with a
          local model.
        </p>
        <p data-limits>
          One live final turn timed out. The timing sample and simulated voice list do not predict
          every microphone or device.
        </p>
        <ul>
          <li data-commit="692907321e6eee682dac60b17c6a263a5699d154">Add local transcription</li>
          <li data-commit="5c581411bf426a29497da5cdd8a858c011882673">Expand the Whisper catalog</li>
          <li data-commit="a9c205963e34a2abdf2841da05c29bc990e6f384">Offer Nemotron streaming</li>
          <li data-commit="fa4b442c6283d1969477cb59a612832f116a10c1">Replay interrupted speech</li>
          <li data-commit="7a49566e69409944d2f5b503d173d7b1028a521b">
            Prefer Google UK English Male
          </li>
          <li data-commit="cb67b50af091cb8981420d9093b19afbb53a87a3">
            Add both recognition timings
          </li>
        </ul>
      </article>
      <article data-id="voice-speaker" data-status="setup" data-group="voice">
        <h2>Speaker verification</h2>
        <p>Enroll a voice locally to use the optional English speaker filter.</p>
        <ul>
          <li data-update="2026-12-14">
            Later private experiments tested background voices and overlapping speech. One stricter
            candidate accepted only 24 of 65 genuine attempts.
          </li>
        </ul>
        <p data-implementation>
          Enrollment supplies a local voice sample. The capture filter checks speech before the
          voice session accepts it.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/voice-mode/speech/owner/owner-engine.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/speech/owner/owner-enrollment.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-listen.ts</li>
        </ul>
        <p data-verification>
          In private trials the filter rejected all 39 other-speaker clips and 38 of 40 mixed clips.
          Two faint mixes and a replay passed.
        </p>
        <p data-limits>
          The experiments stayed private. Reliable owner-only recognition in noisy rooms and in cue
          mode remains unverified.
        </p>
        <ul>
          <li data-commit="ba564d3e5777e8f4088a03b26f1f4ce0135c434f">
            Add optional local speaker verification
          </li>
        </ul>
      </article>
      <article
        data-id="voice-context"
        data-status="preview"
        data-group="voice"
        data-done="2026-12-14"
      >
        <h2>Voice chat context</h2>
        <p>
          Keep answers focused on the target chat, including the request, recent decisions, current
          work and blockers.
        </p>
        <ul>
          <li data-update="2026-12-14">
            Worker progress now refreshes after three seconds even if the chat receives no new
            messages.
          </li>
        </ul>
        <p data-implementation>
          The voice bridge summarizes the selected chat and its active work. Switching bots keeps
          late responses separate from the new conversation.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/voice-mode/bridge/voice-bridge-digest.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/bridge/voice-worker-context.ts</li>
          <li data-file>src/renderer/src/components/voice-mode/bridge/voice-fleet-status.ts</li>
        </ul>
        <p data-verification>
          58 targeted checks and 20 refresh checks passed. An 80-turn test retained a later
          instruction to hold publication. The 500-turn sample went from 19,926 to 4,160 characters.
        </p>
        <p data-release>The files on Shubham Dev matched the checked revision.</p>
        <ul>
          <li data-commit="d13fff0a577d64370818f6c1d6abcd15dd1e98d3">Summarize the target chat</li>
          <li data-commit="00ed94aaaa3a4bd86c7f157fe0f59544610e54eb">Refresh delegated work</li>
        </ul>
      </article>
      <article
        data-id="voice-fleet"
        data-status="preview"
        data-group="voice"
        data-done="2026-12-14"
      >
        <h2>Fleet calls and transfers</h2>
        <p>Start with Lead Bot and transfer the call to another available bot.</p>
        <ul>
          <li data-update="2026-12-14">
            The fleet gained a Call Lead Bot button. A transfer opens the selected bot\u2019s Home and
            keeps the call running.
          </li>
        </ul>
        <p data-implementation>
          Spoken and clicked transfers change the active target. Named status requests follow the
          selected bot. Replayed or provisional speech stays out of fleet actions.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/voice-mode/session/voice-fleet-switch.ts</li>
          <li data-file>
            src/renderer/src/components/voice-mode/session/voice-fleet-status-turn.ts
          </li>
          <li data-file>src/renderer/src/components/bots/FleetCallButton.tsx</li>
        </ul>
        <p data-verification>
          Simulated voice layers covered multiple transfers. Shubham separately confirmed two
          switches in Android Preview.
        </p>
        <p data-release>Shubham Dev generation 20261214152303 included the call controls.</p>
        <p data-limits>Hands-free relay still needs trusted voice and playback checks.</p>
        <ul>
          <li data-commit="94b0663f9d0a3981d95477eca2963b2394091e18">Route live fleet calls</li>
          <li data-commit="69664ce3e3158d93a73937a35474865ca3d936e9">
            Open the selected bot after transfer
          </li>
          <li data-commit="ba8f22bbf35ba57ac1a8b5fda84d9d15f70b3568">
            Ignore replayed and provisional speech
          </li>
          <li data-commit="7a49566e69409944d2f5b503d173d7b1028a521b">Add fleet call controls</li>
        </ul>
      </article>
      <article
        data-id="voice-history"
        data-status="preview"
        data-group="voice"
        data-done="2026-12-14"
      >
        <h2>Voice call history</h2>
        <p>
          Search recent calls in the bot fleet and reopen a conversation with its last available
          bot.
        </p>
        <p data-implementation>
          The browser keeps text for up to 40 calls. Audio and interim captions are excluded.
          Resuming a call does not replay previous actions.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/bots/VoiceCallHistoryButton.tsx</li>
          <li data-file>
            src/renderer/src/components/voice-mode/session/voice-call-history-store.ts
          </li>
          <li data-file>
            src/renderer/src/components/voice-mode/session/voice-call-history-write.ts
          </li>
        </ul>
        <p data-verification>
          The feature reached Shubham Dev on 14 Dec 2026. A later fixture checked access to recent
          calls.
        </p>
        <p data-limits>
          History is local to this browser. Earlier unsaved calls were not recovered. Provider
          transcripts and cross-device chat are separate.
        </p>
        <ul>
          <li data-commit="27eeb59a7db4754a60864149e49788dfee4003f3">
            Persist voice calls and expose history
          </li>
        </ul>
      </article>
      <article data-id="native-chat" data-status="setup" data-group="chat">
        <h2>Claude and Codex chat</h2>
        <p>Choose Claude or Codex from a browser workspace.</p>
        <p data-implementation>
          The landing page and tab bar expose provider choices. Preview floors supply a workspace
          for the browser. A connected provider is still required to start a real conversation.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/onboarding/landing/LandingAgentChoices.tsx</li>
          <li data-file>src/renderer/src/components/tab-bar/strip/TabBarAgentQuickLaunch.tsx</li>
          <li data-file>src/renderer/src/web/preload-api/workspaces/web-preview-projects.ts</li>
        </ul>
        <p data-verification>
          Isolated voice tests on 13 Dec 2026 exercised chat tasks through both providers.
        </p>
        <p data-limits>CRM-managed subscription selection remains a separate proposal.</p>
        <ul>
          <li data-commit="a73a44159d8cf0f8b6fa2a606841045d624b88d8" data-github="confirmed">
            Show Claude and Codex in the browser workspace
          </li>
        </ul>
      </article>
      <article data-id="web:home" data-status="available" data-group="pages">
        <h2>Home</h2>
        <p>Open Home or the Orca workspace from Search pages.</p>
        <ul>
          <li data-update="2026-12-13">
            Route search moved into the bottom bar and adopted the sidebar styling.
          </li>
          <li data-update="2026-12-15">Features and Moving Parts became a single search result.</li>
        </ul>
        <p data-implementation>
          Home has its own address. The router keeps the mount path when navigating between Home,
          Orca and other pages.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/WebHome.tsx</li>
          <li data-file>src/renderer/src/web/routes/WebRouteSearch.tsx</li>
          <li data-file>src/renderer/src/web/routes/web-route-search-model.ts</li>
          <li data-file>src/renderer/src/web/routes/web-route.test.ts</li>
        </ul>
        <p data-verification>
          Seven routing tests passed on the single Features release. Browser checks covered keyboard
          and touch entry, Back and reload.
        </p>
        <ul>
          <li data-commit="a73a44159d8cf0f8b6fa2a606841045d624b88d8" data-github="confirmed">
            Add the web shell and Home page
          </li>
          <li data-commit="528297f2aae9568a9ab939243ee86ecd9809ab0d">
            Show route search in the bottom bar
          </li>
          <li data-commit="5bdd8233b1c946b3339e7a21c4da2a5dfa2820ab">Match the sidebar styling</li>
        </ul>
      </article>
      <article data-id="chat-rail" data-status="available" data-group="chat">
        <h2>Message rail</h2>
        <p>Press Alt+P to expand the message rail in the active chat.</p>
        <p data-implementation>
          The expanded panel lists messages for the current conversation and restores focus when
          closed.
        </p>
        <ul>
          <li data-file>
            src/renderer/src/components/native-chat/viewport/rail/NativeChatMessageRail.tsx
          </li>
          <li data-file>
            src/renderer/src/components/native-chat/viewport/rail/NativeChatRailMessagePanel.tsx
          </li>
        </ul>
        <p data-release>The web shortcut was delivered on 13 Dec 2026.</p>
        <p data-limits>No separate test count or release generation was recorded.</p>
        <ul>
          <li data-commit="b8558b40993875028b64d208800066cadbcf5bbe">
            Expand the native chat message rail with Alt+P
          </li>
        </ul>
      </article>
      <article
        data-id="web:page-search"
        data-status="available"
        data-group="pages"
        data-added="2026-12-18"
      >
        <h2>Search pages and Space Grotesk on Dev</h2>
        <p>
          Open Search pages to find a destination by name or description. A check marks the current
          page. Use the arrow keys and Enter or tap a result. Narrow screens keep room for the
          nearby CRM, Notes and Build actions.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Executed and checked on local Dev. The Web interface and chat load Space Grotesk
            locally. Existing custom fonts still take priority. Code remains monospace.
          </li>
        </ul>
      </article>
      <article
        data-id="web:page-search-release"
        data-status="available"
        data-group="pages"
        data-added="2026-12-18"
      >
        <h2>Search pages on Build and the main Android app</h2>
        <p>
          The Android sheet puts the field and close button on one line. Both surfaces keep the
          page description and a clear action when nothing matches.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Executed and checked on this PC. Build 7de1ee21 serves the new Search pages and
            Space Grotesk. The main Android channel offers 0.0.94 (58). The signed download and
            bundled fonts were verified. Layout, pinch, Back and keyboard tests used synthetic
            data. Installation and a physical Fold check are pending.
          </li>
        </ul>
      </article>
      <article
        data-id="web:android-quick-actions"
        data-status="available"
        data-group="pages"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 CRM and Notes beside Search pages</h2>
        <p>
          Open full SamCRM or the private Notes notebook in one tap and return
          to the same chat, draft and reading position. Each keeps its existing sign-in.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Build 6986f92b is live on this PC. Android 0.0.92 (56) is available through Update. A
            browser simulation verified the CRM handoff and opening and closing Notes. A real CRM
            or Notes sign-in and hardware Back still need a phone check.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:web-view-composer-keys"
        data-status="available"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 accept a suggestion and control the keyboard by touch</h2>
        <p>
          Tap the right end of the message box to accept a suggestion without sending it.
          Show or hide the keyboard from the message box and use Tab by touch. Opening a chat
          keeps the keyboard closed.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Build 6986f92b is live on this PC. Android 0.0.92 (56) is available through Update.
            Browser checks with the Android script covered the right-side button, draft insertion,
            undo and keyboard focus. The real keyboard still needs a Fold check.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:web-view-split"
        data-status="available"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 keep the list and conversation side by side</h2>
        <p>
          On an unfolded Galaxy Z Fold or another wide window, give the chat list
          a quarter of the width. Drag it up to half the width and remember the split or a closed
          list. Use a drawer on the narrow cover. Let the conversation scroll behind the Android
          clock while protecting controls, text at rest and camera cutouts.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Build 6986f92b is live on this PC. Android 0.0.92 (56) is available through Update.
            The combined Build simulation kept the 25\u201350% split and remembered a closed list. The
            Android clock, cutouts and fold transition still need a phone check.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:web-view-scale"
        data-status="available"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 Scale on the right handle</h2>
        <p>
          Beside Exit Web view, open Scale to adjust Chat text and Whole view
          separately. Preview each change immediately, reset either size and remember it locally.
          Pinching the conversation changes the same Chat text value.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Build 6986f92b is live on this PC. Android 0.0.92 (56) is available through Update.
            The Android wrapper simulation covered the handle controls, and Chrome verified the
            page response. The handle still needs a check on the phone.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:web-view-scroll"
        data-status="available"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 keep the conversation steady</h2>
        <p>
          Keep the header, chat list and input bar in place while messages move. Stop at the first
          and last message without stretching the page. Keep the status icons clear of the text.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Executed and checked on this PC. Build f2febce8 keeps the header and input bar
            steady when you scroll. Update offers Android 0.0.93 (57), which reserves the
            status area and turns off page stretch. A long test conversation stayed visible
            in simulated flings with both changes. The physical Fold and reports of a
            completely black screen still need a check.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:web-view-message-size"
        data-status="available"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 pinch to resize chat text</h2>
        <p>
          In Orca Tailnet\u2019s Web view, spread two fingers in a conversation to
          enlarge the message text or pinch them together to shrink it. Keep your place, the page
          scale and the controls steady. Offer smaller, larger and reset buttons. Remember the size
          on this phone for the selected computer without changing the computer\u2019s font setting.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Build 6986f92b is live on this PC. Android 0.0.92 (56) is available through Update.
            Simulated pinches kept the reading line within one pixel and left the page scale,
            controls and code size unchanged. Check a live transcript on the phone.
          </li>
        </ul>
      </article>
      <article
        data-id="bots:web-view-section-height"
        data-status="available"
        data-group="bots"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 resize Bots and Floors by touch</h2>
        <p>
          Drag the horizontal grip to give either list more room. Remember the
          proportions as the window changes size. Keep both sections independently collapsible.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Build 6986f92b is live on this PC. Android 0.0.92 (56) is available through Update. In
            the 844 \u00D7 390 simulation, the Bots list had 86 px and its controls were reachable. All
            18 sidebar interactions passed. The separate page error check found an existing Linear
            error. Real touch still needs a phone check.
          </li>
        </ul>
      </article>
      <article
        data-id="bots:web-view-touch-order"
        data-status="available"
        data-group="bots"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 reorder bots with a grip</h2>
        <p>
          On local Dev, use Manual order and close Bots search. Hold the grip on a connected
          bot and drag it to the line. Tap the grip for Move up or Move down, or focus it and
          press Up or Down. Bots stay on their own computers. The rest of the row still
          opens the bot, scrolls or shows its usual menu.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Executed and checked on local Dev only. Touch simulation covered long lists,
            canceled moves, failed saves and bot groups. Build rollout and a Fold check are
            pending.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:web-view-touch-order"
        data-status="available"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Android Web view \u2014 reorder local chats with a grip</h2>
        <p>
          On local Dev, hold a workspace grip in Floors or Devices and drag within the group.
          Tap the grip for Move up or Move down, or focus it and press Up or Down. Saving
          a move switches the list to Manual. Individual sessions and links to chats on
          other computers have no grip.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Executed and checked on local Dev only. In touch simulation, the selected chat,
            reading position and draft stayed in place. Build rollout and a Fold check are
            pending.
          </li>
        </ul>
      </article>
      <article
        data-id="chat:phone-keyboard"
        data-status="available"
        data-group="chat"
        data-added="2026-12-17"
        data-done="2026-12-17"
      >
        <h2>Phone: opening a chat keeps the keyboard closed</h2>
        <p>On a phone, opening or switching to a chat no longer opens the keyboard; it opens when you tap the message box.</p>
        <blockquote>
          Whenever I click on any chat, the keyboard just opens up in the application on the
          browser. Anytime I click on the chat, the keyboard should not open up until I click on
          the input.
        </blockquote>
        <ul>
          <li data-update="2026-12-17">
            Built and tested privately on a phone-sized touch emulation. Opening a chat, switching
            chats and returning to the tab no longer focus the message box on a touch device; a
            tap on the box still does. Desktop still focuses it on open.
          </li>
          <li data-update="2026-12-17">
            Executed on Dev at 15:25 and checked again on the live Dev web files in the same
            phone-sized touch emulation. To be executed: the real phone check by the owner (open
            Dev on the phone, tap a chat, the keyboard must stay closed, tap the box, it opens).
            Terminal tabs still open the keyboard on a phone; that is not changed here.
          </li>
        </ul>
        <p data-implementation>
          A touch device is one whose main pointer is a finger. On it, the automatic focus of the
          message box, the focus return after a picker or queue action, and the answer field of a
          question card are skipped. Focus after sending a message is kept.
        </p>
        <ul>
          <li data-file>src/renderer/src/lib/text-input/focus/touch-keyboard-focus.ts</li>
          <li data-file>
            src/renderer/src/components/native-chat/composer/focus/use-native-chat-composer-reveal-focus.ts
          </li>
        </ul>
        <p data-verification>
          Nine unit tests, a type check and the changed-code gate passed. In the emulated phone
          the message box was never focused by the app on open, switch, tab return or reload; a
          tap on it focused it. On desktop it still focuses on open.
        </p>
        <p data-release>Dev web only, 17 Dec 2026. No server restart and no Build release.</p>
        <p data-limits>Emulation cannot show a real software keyboard.</p>
      </article>
      <article
        data-id="chat:phone-layout"
        data-status="available"
        data-done="2026-12-17"
        data-group="chat"
        data-added="2026-12-17"
      >
        <h2>Phone: one pane at a time</h2>
        <p>On a phone the web app shows the chat full width; the chat list and the side panel open over it from buttons in the top bar.</p>
        <blockquote>
          I still want the web app to be better on the phone ... If we can make the phone browser
          application into an app, that will be better.
        </blockquote>
        <ul>
          <li data-update="2026-12-17">
            Built and tested privately in a phone-sized touch emulation at 360, 390 and 430 px
            wide, portrait and landscape. The list button opens the chat list over the chat;
            tapping a chat closes it. The side panel opens full screen from its button. Both start
            closed, only one is open at a time, and the top bar, message box and controls are at
            least 44 px. Desktop and tablet screens are unchanged (their layout was compared
            element by element against the old build).
          </li>
          <li data-update="2026-12-17">
            Executed on Dev at 16:26 (generation 20261217162638) and checked again on the live
            Dev web files in the same phone-sized touch emulation. To be executed: the real phone
            check by the owner: open Dev on the phone, reload once, tap the list button, tap a chat (the list closes), tap the panel button (it opens full screen and closes again).
          </li>
        </ul>
        <p data-implementation>
          A phone is a screen whose main pointer is a finger and that is narrow (up to 700 px) or
          short (up to 500 px, landscape). Only the web app switches; the desktop app never does.
          The list and the side panel use the same open flags as before, so nothing else changes;
          the side panel choice on a phone is not saved to the computer.
        </p>
        <ul>
          <li data-file>src/renderer/src/lib/phone-layout/phone-layout.ts</li>
          <li data-file>src/renderer/src/app-shell/chrome/use-phone-layout-controller.ts</li>
          <li data-file>src/renderer/src/app-shell/chrome/phone-layout.css</li>
        </ul>
        <p data-limits>Emulation cannot show a real software keyboard or a real phone screen.</p>
        <p data-verification>
          Unit tests, a type check and the changed-code gate passed. At 360, 390 and 430 px, portrait and landscape: no sideways scroll, the top bar fits, controls are at least 44 px. Tablet and desktop layouts matched the old build element by element.
        </p>
        <p data-release>Dev web only, 17 Dec 2026 16:26. No server restart and no Build release.</p>
      </article>
      <article
        data-id="chat:phone-panes-stay-open"
        data-status="available"
        data-done="2026-12-17"
        data-group="chat"
        data-added="2026-12-17"
      >
        <h2>Phone: the chat list and side panel stay open when a chat is opened</h2>
        <p>On a phone, the chat list that slides over the chat no longer closes by itself when you tap a chat. It stays until you close it with the Close button at its top, the dimmed strip beside it, or the list button. The side panel also stays open when a chat opens.</p>
        <blockquote>
          When we open any chat the pane closes automatically in the web view in phone please fix that.
        </blockquote>
        <ul>
          <li data-update="2026-12-17">
            Found: the chat list drawer closed itself on every chat tap, and when a chat opened by
            any other route (this was the phone layout's own rule, written as "tapping a chat
            closes the list"). The side panel was not closed by opening a chat, but opening a bot's
            chat could open or close it on its own; that is switched off on a phone.
            This replaces the "tap a chat, the list closes" step of the phone layout entry above.
          </li>
          <li data-update="2026-12-17">
            Executed on Dev at 20:15 (generation 20261217201524) and checked on the served Dev
            web files in a phone-sized touch emulation. To be executed: the real phone check by the
            owner (steps below). The Build web (port 16787) gets this in the next Build release.
          </li>
        </ul>
        <p data-implementation>
          The list button shows Close (an X and the word) while the list is open, so it is obvious
          how to close the list when the chat you opened is hidden behind it. On a portrait phone
          the chat is still behind the list, with the dimmed strip at its edge; close the list to
          see it. Only one pane is open at a time as before: opening the side panel closes the list
          and the other way round. Desktop and tablet are unchanged.
        </p>
        <ul>
          <li data-file>src/renderer/src/app-shell/chrome/use-phone-layout-controller.ts</li>
          <li data-file>src/renderer/src/app-shell/chrome/TitlebarLeftControls.tsx</li>
          <li data-file>src/renderer/src/components/bots/use-bot-panel-memory.ts</li>
        </ul>
        <p data-limits>Emulation cannot show a real phone screen or a real keyboard. Not tested with real bots.</p>
        <p data-verification>
          Unit tests (the list and the side panel stay open when a chat opens, and close only when closed; the bot rule is off on a phone) and a type check passed. In the emulated phone at 360, 390 and 430 px portrait and 844x390 landscape: the list stayed open after tapping chats, closed with the backdrop and with the Close button, stayed closed when another chat opened; the same for the side panel; no sideways scroll, the keyboard did not open, the Close button is 74x44. Desktop and tablet matched the old build element by element.
        </p>
        <p data-release>Dev web only, 17 Dec 2026 20:15. No server restart and no Build release.</p>
      </article>
      <article
        data-id="chat:phone-keyboard-keeps-layout"
        data-status="available"
        data-done="2026-12-17"
        data-group="chat"
        data-added="2026-12-17"
      >
        <h2>Phone: the keyboard no longer changes the layout or closes the chat list</h2>
        <p>Pressing the message box no longer closes the chat list (Bots, Floors). The on-screen keyboard used to flip the whole screen to the phone drawers when it opened; now the list opens the same way, as a side column that shifts the chat, with the keyboard open or closed.</p>
        <blockquote>
          The left-side chat, which has bots and projects open, shuts down automatically as soon as I press on the input bar in the chat.
          When I have the keyboard open and I press the pin, it opens on top as an overlay and not as a drawer, which comes from the side and shifts the chat also.
        </blockquote>
        <ul>
          <li data-update="2026-12-17">
            Found: on a wide touch screen (a tablet, or a phone in Desktop site mode) the keyboard
            makes the page shorter than 500 px. The phone layout rule counted that as a short
            phone screen, switched the whole app to the phone drawers and reset the chat list to
            closed. The "pin" is the sidebar button at the top left (Toggle sidebar; it reads
            Close in the phone layout). Now the phone rule uses the tallest page height at the
            current width, so the keyboard cannot change it.
          </li>
          <li data-update="2026-12-17">
            Executed on Dev at 21:00 (generation 20261217210038) and checked on the served Dev web
            files in a phone-sized and a wide touch emulation, with the keyboard emulated by
            shrinking the page. To be executed: the real phone check by the owner. The Build web
            (port 16787) gets this in the next Build release.
          </li>
        </ul>
        <p data-implementation>
          On a real phone screen (up to 700 px wide, or landscape) the list is still a drawer over
          the chat, the same with the keyboard open or closed; on a wider screen it is the side
          column that shifts the chat, the same with the keyboard open or closed. In the phone
          layout a press on the message box that shows beside the open list puts the cursor in it
          instead of closing the list; the dimmed area elsewhere and the Close button still close it.
        </p>
        <ul>
          <li data-file>src/renderer/src/lib/phone-layout/phone-layout.ts</li>
          <li data-file>src/renderer/src/app-shell/chrome/PhoneLayoutBackdrop.tsx</li>
        </ul>
        <p data-limits>Emulation shrinks the page for the keyboard but is not a real keyboard or a real phone. On a 390 px portrait phone the list drawer still covers the message box (the chat shows only in a 28 px strip).</p>
        <p data-verification>
          Unit tests (the phone rule ignores a keyboard-sized shrink, the list stays open, the backdrop passes a press on the message box) and a type check passed. In emulation at 1280x800, 980x1800, 360x740, 390x844, 430x932 and 844x390, each with a shrunk page for the keyboard: the layout mode did not change, the list stayed open while pressing the box and typing, the pin opened the same drawer with the keyboard open or closed, and the Close button closed it; no sideways scroll. Desktop and tablet matched the old build element by element.
        </p>
        <p data-release>Dev web only, 17 Dec 2026 21:00. No server restart and no Build release.</p>
      </article>
      <article
        data-id="terminal:phone-keyboard"
        data-status="available"
        data-done="2026-12-17"
        data-group="chat"
        data-added="2026-12-17"
      >
        <h2>Phone: opening a terminal keeps the keyboard closed</h2>
        <p>On a phone, opening a terminal tab, switching to it or starting a Claude or Codex quick launch no longer opens the keyboard; it opens when you tap the terminal.</p>
        <ul>
          <li data-update="2026-12-17">
            Built and tested privately: in a phone-sized touch emulation no terminal input was
            focused on tab open, tab switch, reload or quick launch; a tap on the terminal still
            focuses it. On desktop the terminal still focuses as before.
          </li>
          <li data-update="2026-12-17">
            Executed on Dev at 16:26 (generation 20261217162638) and checked again on the live
            Dev web files in the same phone-sized touch emulation. To be executed: the real phone
            check by the owner: open a workspace whose tab is a terminal, or start a Claude quick launch: the keyboard must stay closed; tap the terminal, it opens.
          </li>
        </ul>
        <p data-implementation>
          On a touch device a terminal ignores focus requests that were not a tap on it. A tap on
          the terminal, or on the Keyboard key of the key row, still focuses it.
        </p>
        <ul>
          <li data-file>src/renderer/src/lib/text-input/focus/touch-keyboard-focus.ts</li>
          <li data-file>src/renderer/src/lib/pane-manager/pane-dom-creation.ts</li>
        </ul>
        <p data-verification>
          In the emulated phone no terminal input was focused by the app on tab open, switch, reload or quick launch; a tap on the terminal focused it. On desktop the terminal still focuses as before.
        </p>
        <p data-release>Dev web only, 17 Dec 2026 16:26. No server restart and no Build release.</p>
      </article>
      <article
        data-id="terminal:phone-keys"
        data-status="available"
        data-done="2026-12-17"
        data-group="chat"
        data-added="2026-12-17"
      >
        <h2>Phone: Tab / auto-complete button, detected automatically</h2>
        <p>On a phone there is a \u00BB button in the message box that accepts the suggestion, and a row of Esc, Tab, Ctrl and arrow keys above the keyboard for terminals. No setting: it shows on any touch device, in the browser or the installed app.</p>
        <blockquote>
          When I'm using the phone application, there is no tab button, right? It should
          automatically detect if I'm using the phone ... Like the phone app has, we should have
          it here: the right-arrow button, which does the auto-completion.
        </blockquote>
        <ul>
          <li data-update="2026-12-17">
            The Android Preview app has two such controls: a \u00BB (double right arrow) button on the
            message box that accepts the suggested prompt, and a terminal key row with Esc, Tab,
            Ctrl, arrows and more. Both are now in the web app on touch devices. Tab in the
            terminal completed a command in a real shell in the phone emulation.
          </li>
          <li data-update="2026-12-17">
            Executed on Dev at 16:26 (generation 20261217162638) and checked again on the live
            Dev web files in the same phone-sized touch emulation. To be executed: the real phone
            check by the owner: open a terminal tab, tap Tab after typing the start of a command (it completes), tap an arrow, tap Ctrl then c. In a chat with a suggestion, tap the \u00BB button; the keyboard must stay open.
          </li>
        </ul>
        <p data-implementation>
          Shown when the main pointer is a finger (the installed app window does not change that
          rule); hidden for a mouse. A key goes down on touch without taking focus, so the
          keyboard stays open. Arrows repeat while held; Ctrl applies to the next typed key.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/terminal-touch-keys/TerminalTouchKeys.tsx</li>
          <li data-file>
            src/renderer/src/components/native-chat/composer/editor/NativeChatPromptSuggestionBadge.tsx
          </li>
        </ul>
        <p data-verification>
          Unit tests for the visibility rule and each key's bytes passed. In the emulated phone the row showed on a touch screen and not with a mouse; Tab completed Get-ChildItem in a real shell, the arrows moved the cursor, Ctrl then c sent Ctrl+C, and focus stayed in the terminal.
        </p>
        <p data-release>Dev web only, 17 Dec 2026 16:26. No server restart and no Build release.</p>
      </article>
      <article
        data-id="web:install-as-app"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Install the web app as an app on the phone (parked)</h2>
        <p>Install Orca from Chrome so it opens full screen from the home screen, with the phone layout.</p>
        <blockquote>
          The PWA, as of now, I don't think it's required. I think the mobile APK is enough for
          the web view.
        </blockquote>
        <ul>
          <li data-update="2026-12-18">
            Parked: not required for now: the Android app web view is enough (owner, 18 Dec). Nothing
            of this is live on Dev or Build.
          </li>
          <li data-update="2026-12-18">
            Built privately and kept as it is: a manifest named after each computer, icons, a small
            offline service worker, an Install Orca app entry, and the Dev and Build routes for
            them. Only unit tests and an earlier Chrome installability check (no errors) were run;
            the offline page, HTTPS, the sign-in gate and a real Android install were not tried.
          </li>
          <li data-update="2026-12-20">
            The PWA remains parked. Use the existing Android Web view.
          </li>
        </ul>
      </article>
      <article data-id="settings:devices" data-status="setup" data-group="settings">
        <h2>Devices</h2>
        <p>View online Tailscale devices visible to this host in Settings.</p>
        <ul>
          <li data-update="2026-12-14">
            Dev gained opt-in access controls. The network list still shows reachability only.
          </li>
        </ul>
        <p data-implementation>
          The host reads its visible devices and supplies the rows to Settings. Refresh requests an
          updated list.
        </p>
        <ul>
          <li data-file>src/main/runtime/rpc/methods/host-management/tailscale-devices.ts</li>
          <li data-file>config/scripts/development/tailnet-devices-reader.mjs</li>
          <li data-file>src/renderer/src/components/settings/DevicesSettingsPane.tsx</li>
        </ul>
        <p data-verification>The Build check showed seven rows and one host, and refresh worked.</p>
        <p data-limits>
          A visible device may not be running Orca. Agentic Step 8 still needs presence by CRM user.
        </p>
        <ul>
          <li data-commit="e913705c9b52e2fdae7b1a633fe9d1d233d70522">
            List host-visible Tailscale devices
          </li>
          <li data-commit="5dbfe1d57bb9657e0c0fc8b7ebbba1677f92edb0">
            Read the host list in Settings
          </li>
          <li data-commit="c962d256b986489a16e8596285b2c043b9664ab9">
            Add optional access controls on Dev
          </li>
        </ul>
      </article>
      <article data-id="projects" data-status="available" data-group="workspaces">
        <h2>Floors</h2>
        <p>Create and open a folder from Add Floor.</p>
        <p data-implementation>
          The folder browser uses the selected parent directory and checks for invalid or duplicate
          names before opening the new folder as a floor.
        </p>
        <ul>
          <li data-file>
            src/renderer/src/components/sidebar/host-path-browser/NewProjectFolderButton.tsx
          </li>
          <li data-file>
            src/renderer/src/components/sidebar/host-path-browser/project-folder-name.ts
          </li>
          <li data-file>
            src/renderer/src/components/sidebar/project-admission/create/useCreateRepo.ts
          </li>
        </ul>
        <p data-limits>
          The source is present. A separate acceptance test and release generation were not
          recorded. Switching between Floors and Devices remains planned.
        </p>
        <ul>
          <li data-commit="069e79a56506dd4743f13f97ef01d3c5bdce2a7d">
            Create folders from the Add Floor browser
          </li>
        </ul>
      </article>
      <article
        data-id="plan:own-computer-59"
        data-status="planned"
        data-group="workspaces"
        data-added="2026-12-20"
      >
        <h2>Use Orca on your own computer without cloning Build</h2>
        <p>
          Cloudflare would serve static files. Orca would start and render in the browser on
          your phone or computer. You could open the interface without a cloud workspace or an
          online target computer. The browser could show sign-in and offline status while
          keeping protected content hidden until you have access.
        </p>
        <ul>
          <li data-update="2026-12-20">
            Hosted sign-in would verify your identity and organization. Choose your authorized
            computer on desktop or phone. Install its local connector once with explicit
            consent. It would check each capability and run agents, terminals and permitted file
            operations on that PC. History and caches stay local. An external AI provider may
            process model requests. Sync and sharing each require an explicit choice. If you
            close the browser on the host PC, only separately approved background work could
            continue while that PC stays reachable. Remote desktop needs its own permission. The
            transport choice remains open.
          </li>
          <li data-update="2026-12-20">
            Test two users on separate selected computers while the Orca owner PC is off.
            Consider WebAssembly only if measurements show a browser bottleneck. These proposals
            leave Build, Dev and PC SamCRM unchanged.
          </li>
        </ul>
      </article>
      <article data-id="plan:local-agent-storage" data-status="planned" data-group="workspaces" data-added="2026-12-19">
        <h2>Local temporary files and agent cache</h2>
        <p>
          Keep finished files in the workspace or folder you choose. Temporary work belongs on
          the computer running the agent. Only selected final files belong in OVH object storage.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Planned for Settings \u2192 General \u2192 Agent storage. Review temporary files and rebuildable
            caches separately before clearing them. Active and unrecognized folders stay protected.
            Codex, Claude and other Orca agents receive storage guidance. The new host must be
            installed and checked before these controls are available.
          </li>
          <li data-update="2026-12-20">
            Storage controls are still private. Availability depends on installation and
            verification on this computer.
          </li>
          <li data-update="2026-12-20">
            On this PC, start new runs under Desktop/Transfer One/bholeshubham92 in the matching
            project\u2019s Testing Environment. Use orca-dev/Testing Environment for orca-dev and
            orca-build/Testing Environment for orca-build. Keep the part of the path after
            AppData/Local beneath that destination. Do not reuse or recreate the old test roots.
          </li>
          <li data-update="2026-12-20">
            Identify the project from shallow directory names and existing records only. Home 2
            alone may move an owner-released test directory as a unit by renaming it on the same
            volume. Leave mixed, active or uncertain trees reserved. Only the exact child
            directory may move once the owner releases it and the jobs and references that use
            it point to the new location.
          </li>
          <li data-update="2026-12-20">
            The existing main and worktrees folders in orca-dev stay in place as Source Code.
            Keep unmerged work, including staged and untracked changes, outside the disposable
            area. Preserve the test source, pinned tool and dependency versions, fixtures, run
            instructions and evidence separately. Keep real data, secrets, live profiles,
            running software, deliverables and rollback assets out of Testing Environment. Save
            completed outputs in Final Files.
          </li>
          <li data-update="2026-12-20">
            Each project keeps its earlier completed batch receipts in Final Files/Move Records.
            See Final Files/Move Records/Layout and recovery.md for the historical moves and
            recovery instructions. The new routing covers test directories only.
          </li>
          <li data-update="2026-12-20">
            For each managed project, Orca would keep your existing Source Code in place,
            provide a disposable Testing Environment and keep Final Files separate. This would
            work even if you use only Windows Build. Orca would resolve your Windows profile on
            the computer running the agent. A project name or a path in a receipt can never
            authorize access to another user\u2019s storage. Sync and sharing each require an
            explicit choice.
          </li>
          <li data-update="2026-12-20">
            Use only replaceable run copies, isolated dependencies, synthetic databases, scratch
            builds, test profiles and test caches in Testing Environment. Never link back to
            durable files. Automated setup, clean recreation and cleanup across Windows Build
            remain Planned. Cleanup must skip active or uncertain work and never follow links.
            Verify that a later run can recreate a missing environment without old paths or
            caches, reproduce the same inputs and results in isolation and leave protected
            assets unchanged.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:windows-runtime-profile-156"
        data-status="planned"
        data-group="workspaces"
        data-added="2026-12-20"
      >
        <h2>Use main for the shared Windows runtime profile</h2>
        <p>
          Build and Dev share one Windows runtime profile on this PC. The proposed change would
          rename the default profile from dev to main. The project\u2019s main checkout and
          worktrees, Dev source, existing URLs, providers and WebView sessions must stay intact.
        </p>
        <ul>
          <li data-update="2026-12-20">
            Fresh Windows Build installs would default to main under the current Windows user\u2019s
            local profile. Resolve that profile at startup, including paths with spaces. Never
            use a developer\u2019s folder, another user\u2019s receipt or a project name to choose a
            store. Keep explicit profile selections and preserve christopher.
          </li>
          <li data-update="2026-12-20">
            On upgrade, the launcher, Build, Dev connector and updater must agree on one
            authoritative store. Keep a populated main store when it is the only one. If only
            dev contains data, preserve it even when an empty main folder exists. Stop before
            writing if both stores contain data or if the owner or location is unclear. Never
            merge silently, substitute an empty store, share across users or run two live
            copies.
          </li>
          <li data-update="2026-12-20">
            The retry used synthetic Windows profiles only. It checked user isolation, refusal
            of other users\u2019 paths and database restoration and reversal. It did not switch this
            PC\u2019s live profile.
          </li>
          <li data-update="2026-12-20">
            Only this PC is authorized for an eventual safe switch. Startup, consistent backup
            and restore, interruption recovery, rollback and reopening with both old and new
            versions still need verification. A coordinator outside the running profile must
            confirm an idle handoff, check processes and writers, and give a fresh three-minute
            warning before any restart. No active turn may be interrupted.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:crm-sign-in-orca-screen"
        data-status="planned"
        data-group="workspaces"
        data-added="2026-12-25"
      >
        <h2>Your other computers' chats after a CRM sign-in</h2>
        <p>
          Sign in with your CRM account on the Orca screen and see your other computers' chats in
          the sidebar, under Devices.
        </p>
        <ul>
          <li data-update="2026-12-25">
            Planned: built and checked with test computers and a stand-in CRM, waiting for a
            release. "Sign in to CRM" replaces the All chats page and its code step. A signed-in
            computer sends its own chat and Floor names to your account, never chat text. The
            password is not saved, and the computer stays connected until you sign out. A computer
            linked earlier with a code keeps sending. Not tried with your CRM, so not Executed.
          </li>
        </ul>
      </article>
      <article data-id="plan:split-any-chat" data-status="planned" data-group="workspaces" data-added="2026-12-22">
        <h2>Split screen can show any chat or agent from any workspace</h2>
        <p>
          Today a split screen pane can only hold chats and agents of its own workspace. The
          plan is a Layout page for the whole app: each pane shows any chat from any workspace
          on this computer and keeps it when you switch workspace.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Planned, not built. The plan, the files it touches and the risks are written. Four
            choices wait for the owner: the Layout as its own page or docked beside every
            workspace, other computers\u2019 chats now or later, saved in this browser or shared by all
            devices, and named saved views now or later. The phone app would need a separate
            native screen and a new Android package.
          </li>
          <li data-update="2026-12-22">
            The owner chose all the recommended answers: the Layout is its own page, other
            computers\u2019 chats come later, the layout is saved in this browser only, and named saved
            views come later. Step 1 is built, proven on a private copy and now in Dev (commit
            dc47fdd88). It is not yet in Build and not Executed. The Layout entry is in the sidebar and is hidden on
            phone-sized screens. A window holds any chat of any workspace on this computer, from
            1 to 6 windows, and the windows stay when you open another workspace. A closed chat
            shows \u201CChat not available\u201D and can be picked again; nothing is deleted and no
            workspace gets a second chat. Checked on a private server with two workspaces: the
            type check, 21 new tests, desktop width and a simulated open Fold. The cover Fold
            shows no Layout entry and loads none of its code, and start-up numbers matched
            Build\u2019s web. The Dev web build was also loaded on a private server: the entry and the
            page load and two chats show. Not checked: many live chats open at once, a real
            phone, and the Dev page through the sign-in. New chat from an empty window is not in
            step 1.
          </li>
          <li data-update="2026-12-22">
            Redone after the owner\u2019s first look at Dev: it is not a separate page and there is no
            Layout entry in the left sidebar any more. A Layout button sits in the bottom bar next
            to Search pages, only on the Orca screen and not on a phone-sized screen. It splits the
            chat you have open, in place, into 1 to 6 columns. The open chat stays in the first
            column exactly as it is. Each new column opens on a plain chooser on the same
            background, then shows any chat of any workspace. Only a thin line separates the
            columns: no cards, frames, title bars or black areas. The columns stay when you open
            another workspace, and one column is never the open chat itself. Back to 1 is the
            normal chat view. The choice is kept in this browser only. Checked on a private server
            with two workspaces, in light and dark: the new column has the same colour as the
            normal chat, 23 layout tests, the type check, and the Fold (no button on the cover
            screen). It is in Dev, not yet in Build, not Executed. Not checked: many live chats
            at once, a real phone, and the Dev page through the sign-in.
          </li>
        </ul>
      </article>
      <article data-id="floors" data-status="planned" data-group="workspaces" data-added="2026-12-18">
        <h2>Floors, the new name for Projects</h2>
        <p>
          A Floor groups several chats and the bots assigned to it. It is what older versions of
          Orca call a Project. The CRM Project in SamCRM is a different record and keeps its name.
        </p>
        <ul>
          <li data-update="2026-12-18">
            To be executed: the screens, help text and documents say Floor and Floors. A Floor keeps
            its old Project id, its access rules, its chats and its bots; nothing is copied or
            duplicated. Older Orca versions and phones still say Project, and both names are
            accepted where an old client may talk to a new server. Built and tested privately on
            synthetic profiles (legacy and Floor spelling, migrate twice, roll back, old and new
            clients). Nothing is live on Build or the phone yet.
          </li>
          <li data-update="2026-12-19">
            Delivered on local Dev only (web page generation 20261219004441 or later): the Floor and
            Floors words on screens, Search pages, the CLI help and the docs, with each language's own
            Floor word. Checked in the served page files and by tests, not yet in a signed-in browser. The
            Build and laptop screens, the Android app (source built, no APK) and the backend pieces
            (floor.* calls, reading a Floor-spelled profile) are not released yet; no profile was
            migrated.
          </li>
          <li data-update="2026-12-19">
            Checked on real test servers in a private copy (nothing live, no real data): a server built from the Floors work and the
            released server ran side by side on separate ports with synthetic records. Old and new command-line clients, with
            orca project and orca floor, listed, created, edited and assigned the same Floors and got the same answers and the same
            refusals. After a restart, a roll back to the released server and forward again, every Floor id, workspace, hidden flag and
            the CRM chat-name copy were unchanged. The web page shows Floors and the Floor menus. Planned, not on Dev: the deeper
            internal rename (locals, fields, helpers); its combination with the current Agents work, which has only been checked in a
            private copy; and a private Android test package signed with the Android debug certificate (not for the Update button,
            not installed).
          </li>
          <li data-update="2026-12-18">
            How a Floor and a CRM Project relate: they are two records with their own ids, and Orca
            never matches them by name. Today Orca copies only the Floor\u2019s name text into the CRM
            chat-name record. A real link would be a stored pair of ids, to be decided with the CRM
            work; the rename changes nothing in SamCRM.
          </li>
        </ul>
        <p data-limits>
          The words in the Android app and the Web view change together. The other ten languages
          keep their translations with their own word for Floor; those words await a native
          reviewer.
        </p>
      </article>
      <article
        data-id="bot-workspace"
        data-status="available"
        data-group="bots"
        data-done="2026-12-14"
      >
        <h2>Bot workspaces</h2>
        <p>
          Use Remove from bot to return an attached workspace to its floor with work and history
          intact.
        </p>
        <p data-implementation>
          The workspace context menu and attached cards offer the reverse of Hand to bot. Orca
          checks that the workspace still belongs to the expected bot before detaching it.
        </p>
        <ul>
          <li data-file>src/renderer/src/components/bots/hand-to-bot/RemoveFromBotAction.tsx</li>
          <li data-file>src/renderer/src/components/sidebar/AttachedWorktreeCards.tsx</li>
          <li data-file>src/main/runtime/workspaces/workspace-metadata.ts</li>
        </ul>
        <p data-verification>
          Eight existing-path and eight guarded-path checks passed. In a disposable Electron profile
          the removal survived reload, could be reversed and rejected a stale parent.
        </p>
        <p data-release>
          Shubham Dev generation 20261214015316 exposed the action. Live workspaces stayed attached.
        </p>
        <p data-limits>
          The installed desktop and stable Android builds were outside these checks.
        </p>
        <ul>
          <li data-commit="b83e6ac78ad29ad634edf078520cd476e27889ea">
            Add Remove from bot and check ownership
          </li>
        </ul>
      </article>
      <article
        data-id="bot-sharing"
        data-status="preview"
        data-group="bots"
        data-added="2026-12-14"
      >
        <h2>Bot sharing</h2>
        <p>Allow access to accepted bot shares through an optional Devices setting.</p>
        <blockquote>Build the trusted device grant</blockquote>
        <ul>
          <li data-update="2026-12-14">
            The trial limited access to accepted bot shares and defaulted to off. Later that day
            direct local entry removed the need for a share to open the Dev workspace.
          </li>
        </ul>
        <p data-implementation>
          The Dev sharing preview limits chat access to authorized bot shares. Revoking a grant
          closes the shared session.
        </p>
        <ul>
          <li data-file>config/scripts/browser-crm-gate/dev-share-routes.mjs</li>
          <li data-file>src/main/orcad/dev-share/dev-share-runtime.ts</li>
          <li data-file>src/renderer/src/web/routes/DevShareChats.tsx</li>
        </ul>
        <p data-verification>
          A 375 px disposable browser completed a chat round trip, reconnected and passed denial and
          revocation checks. There were 20 focused checks across runs.
        </p>
        <p data-release>
          Shubham Dev generation 20261214195234 had the option off with no accepted share.
        </p>
        <p data-limits>
          The live confirmation covered direct entry. A live shared-account trial is still
          unverified.
        </p>
        <ul>
          <li data-commit="c962d256b986489a16e8596285b2c043b9664ab9">
            Add the Dev access policy and grant controls
          </li>
          <li data-commit="7c0aeceddaf592e4b375794b211920eef82d37b8">
            Scope chat access to accepted shares
          </li>
        </ul>
      </article>
      <article data-id="chat-history" data-status="available" data-group="chat">
        <h2>Chat history</h2>
        <p>Resume existing chats on this PC using Orca\u2019s journal and native provider histories.</p>
        <ul>
          <li data-update="2026-12-15">
            A read-only study found a shared backend journal for Dev and Build on this PC. Three
            Codex thread IDs matched native history filenames.
          </li>
          <li data-update="2026-12-15">
            A separate private Christopher build tested a single local data folder on disposable
            profiles. No real profile was migrated.
          </li>
        </ul>
        <p data-implementation>
          The journal stores conversations, tool results, queued work and provider references. Exact
          resume can also require the original Claude or Codex history.
        </p>
        <ul>
          <li data-file>
            src/main/native-chat/agent-session-journal/database/journal-domain-database.ts
          </li>
          <li data-file>src/main/codex/structured/threads/codex-structured-thread-open.ts</li>
          <li data-file>
            src/main/claude/structured/launch/claude-structured-launch-resolution.ts
          </li>
        </ul>
        <p data-verification>
          The private test preserved documents, attachments, bot memory, settings and a simulated
          Codex thread across restart. Copy and rollback passed. Missing storage and a second writer
          were rejected. No outbound requests were observed.
        </p>
        <p data-limits>
          The private profile has not shipped to shared Dev or Build. Live sign-in, moved-folder
          resume, absolute paths, CRM documents and laptop acceptance remain open.
        </p>
        <ul>
          <li data-commit="5de37fda" data-unconfirmed>Private Christopher storage rehearsal</li>
        </ul>
      </article>
      <article data-id="rail:mobile" data-status="setup" data-group="pages">
        <h2>Orca Mobile</h2>
        <p>Open Orca Mobile from the rail. The Android Preview app has its own release history.</p>
        <ul>
          <li data-update="2026-12-14">
            Signed Android Preview 0.0.81-preview.3 included the web footer and updater.
          </li>
          <li data-update="2026-12-15">
            Preview 0.0.88 passed download, continuity and upgrade selection checks.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: in the phone app\u2019s Agents list, a Floors | Devices switch
            (Floors is the default and is remembered on the phone), with the device name below
            every thread. Floors shows one floor across your computers with each thread\u2019s
            device under it; Devices shows each computer, then its floors, then its threads.
            Computers the phone is paired with, including offline ones (greyed, \u201COffline, last
            active\u201D), are covered. Live as signed Android Preview 0.0.89-preview.11 on the private
            channel (full download checked, upgrade from 0.0.88 selected). Checked in a 390 px and
            320 px browser fixture with two computers; no handset was available, so your update
            (Settings \u2192 Orca Preview update \u2192 Check for updates) and phone check are still
            pending.
          </li>
          <li data-update="2026-12-17">
            To be executed: computers the phone is not paired with cannot be listed in the app. The
            app cannot read the CRM chat names through its paired computer because the server does
            not offer that read to a phone (chatNames.status). One small server change plus a Build
            release is needed; not started, your decision.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: a \u201CTest update\u201D screen in the main Android app (Orca Tailnet,
            the one you use every day, not Preview). It shows the version name and code, the
            build and build time, the update channel and a plain \u201CUpdate test OK\u201D line, and opens
            from Settings and from the bottom-bar search. It is the visible proof that an update
            arrived through the Update button. Live as signed Orca Tailnet 0.0.80 (version code
            44) on the private update channel (full download checked twice, same signer as
            0.0.78, the 0.0.78 updater selects it). No handset or emulator was available, so the
            update and the screen on your phone are still your check: Settings \u2192 Android app
            update \u2192 Check for updates, then Test update.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: in the main Android app, a \u201CSearch pages\u201D bar in the bottom
            bar, above the tabs, the same as the web\u2019s: tap it, a search field opens over every
            page and option under \u201CPages\u201D, typing filters and ranks them the way the web does,
            and tapping one opens it (Feed, Bots, Agents, Usage, Automations, Settings and each
            Settings screen, Android app update, Test update, Connection log). Live in the same
            0.0.80 (44) update. Checked in a 390 px and 320 px browser fixture; no handset was
            available, so your phone check is still pending. The web-only pages (CRM, Features,
            All chats) are not in the app yet, so they are not listed.
          </li>
          <li data-update="2026-12-18">
            Executed and checked (increment 1, app 0.0.81, version code 45): the main Android app has no bottom tab bar
            any more. It opens on a native Home page (the same words as the web\u2019s Home) and the
            Search pages bar is the only thing at the bottom. Search pages lists the web\u2019s pages in
            the web\u2019s order: Home, Orca web app, CRM, Features, All chats, plus Orca mobile (the
            existing home chat screens, only renamed) and the app\u2019s own pages (Bots, Agents, Usage,
            Automations, Settings, Android app update, Test update, Connection log). \u201COrca web
            app\u201D is a native copy of the web /orca page: your bots on top, then your floors, one
            floor holding the threads of every computer this phone is paired with, each thread
            with its own device name; no computer name as a header and no grouping by device. CRM,
            Features and All chats are listed and say \u201Cnot in the app yet\u201D. No web view is added.
            Live as signed Orca Tailnet 0.0.81 (45) on the private update channel (full download
            checked twice, same signer as 0.0.78 and 0.0.80, the updater of 0.0.78 selects it, only
            the app\u2019s JavaScript, its config and the version differ from 0.0.80). Checked in a
            390 px and 320 px browser run of the real Home screen. No handset or emulator was
            available, so installing it and the first start are not verified: your phone check
            is still pending (Settings \u2192 Android app update \u2192 Check for updates).
          </li>
          <li data-update="2026-12-18">
            Executed and checked: Search pages bar on every screen of the phone app, hidden only
            while typing (app 0.0.82, version code 46). The bar from 0.0.81 now shows at the
            bottom of every screen, including the chat screens, Settings, the terminals and the
            computer page, and steps out of the way only while the keyboard is open. It stays off
            Home (which has its own), the pairing screens and onboarding. A chat\u2019s message box
            sits just above it. Live as signed Orca Tailnet 0.0.82 (46) on the private update
            channel (full download checked twice, same signer, the updater selects it from
            0.0.78, 0.0.80 and 0.0.81; only the app\u2019s JavaScript, its config and the version
            differ from 0.0.81). Checked in a 390 px and 320 px browser run with the keyboard
            closed and open. No handset or emulator was available, so installing it, the first
            start, the real keyboard and hardware Back are not verified: your phone check is
            still pending (Settings \u2192 Android app update \u2192 Check for updates).
          </li>
          <li data-update="2026-12-18">
            To be executed: Terminal sandbox on the phone (feasibility plan written; not built)
          </li>
          <li data-update="2026-12-18">
            To be executed: the CRM served from this PC, not live (built and tested privately). The CRM
            button in the Android Web view and CRM in the Build web app would open the full SamCRM,
            compiled from your local sam-crm-fe folder (commit d457e24) and run on this PC beside Orca
            Build. It opens in place, so the open chat, its draft and Back stay as they are, and the
            installed Android app 0.0.94 needs no update for that button. The CRM runs on its own
            address (this PC\u2019s name on a second port), so it cannot read Orca\u2019s storage or page. It uses the established AWS
            CRM backend and your normal CRM sign-in; only the front end moves to this PC. Nothing is
            called on Vercel and Orca Dev is not used. When this PC or its CRM service is off, the page
            says so with Try again. Releasing it needs your approval: the public Build web release,
            installing the private CRM service, and one Tailscale path. The native Search pages entry
            \u201CCRM web (SamCRM)\u201D in app 0.0.94 still opens the old hosted address until a new app version
            ships.
          </li>
          <li data-update="2026-12-18">
            Executed and checked (app 0.0.83, version code 47): CRM web only in the phone app (the hosted
            SamCRM, no PC needed). The \u201CCRM web (SamCRM)\u201D entry in Search pages replaces the old
            \u201CCRM: not in the app yet\u201D entry and opens the real SamCRM web app from its own hosted
            address (https://sam-crm-fe.vercel.app, so it works with every PC off) inside the app, as
            the one web view you allowed; you sign in on the SamCRM page itself and the app stores no
            CRM password. If the page cannot load, or takes over 30 seconds, it says so with Retry
            and Back, and Search pages, Settings and the Android app update stay reachable; other
            links open in the phone browser. Live as signed Orca Tailnet 0.0.83 (47) on the private
            update channel (full download checked twice, same signer as 0.0.82, only +8 KB). Checked
            in a 390 px and 320 px browser run of the screen and its failure states. No handset or
            emulator was available, so installing it, the first start and whether the SamCRM sign-in
            cookie works inside the Android web view are not verified: your phone check is still
            pending (Settings \u2192 Android app update \u2192 Check for updates, then Search pages \u2192 CRM web).
            Update, 18 Dec night: the hosted address\u2019s sign-in page was found to use an old API whose
            database is disconnected, so this route is to be replaced by the PC-hosted CRM above.
          </li>
          <li data-update="2026-12-18">
            Dropped by you (18 Dec: \u201Ckeep the web route only\u201D): the CRM\u2019s own tools (sign-in,
            connections, models, usage, files) as native phone screens. Nothing was built.
          </li>
          <li data-update="2026-12-18">
            To be executed (later increment): Features and All chats natively in the phone app.
            Not started.
          </li>
          <li data-update="2026-12-17">
            To be executed: the main Android app opens on the Orca Dev web page
            (\u2026:16789/?page=home) inside the app. If that page cannot be opened (this PC off, Dev
            restarting, no Tailscale) the app says so with Retry and keeps Search pages,
            Settings and the Android app update reachable. Being built privately; not on the
            update channel yet.
          </li>
          <li data-update="2026-12-17">
            To be executed: two Orca entries in the phone app\u2019s Search pages: \u201COrca web app\u201D (the
            real web /orca page, with both computers\u2019 chats and each thread\u2019s device name) and
            \u201COrca mobile\u201D (the existing native home chat screens), so you can compare them side
            by side. Being built privately; not on the update channel yet.
          </li>
          <li data-update="2026-12-17">
            To be executed: CRM in the phone app: a CRM entry in Search pages opens the web CRM
            page inside the app, with the same CRM sign-in as the web (the username and password
            form; tick Remember me to stay signed in after the app closes). Being built
            privately; not on the update channel yet.
          </li>
          <li data-update="2026-12-18">
            To be executed: the phone app source lives in Orca Dev (its own folder, mobile/), and
            finished phone builds are published through Orca Build. Plan written; nothing moved yet.
          </li>
          <li data-update="2026-12-18">
            Executed and checked: \u201COrca mobile\u201D in the phone app\u2019s Search pages opens your chat,
            the chat and terminal screen with the sidebar that slides and the Items on the right,
            not the page of bots, agents and computers (app 0.0.84, version code 48). It opens the
            first reachable bot\u2019s Home Chat (else the first active agent\u2019s chat) and waits on a
            short page if no computer has answered yet. The page it opened before is called Feed
            again. Live as signed Orca Tailnet 0.0.84 (48) on the private update channel (full
            download checked twice, same signer, the updater selects it from 0.0.78 to 0.0.83).
            Checked in a 390 px and 320 px browser run of the real Home screen; no handset or
            emulator was available, so installing it, the first start and the real chat screen
            are not verified: your phone check is still pending (Settings \u2192 Android app update \u2192
            Check for updates).
          </li>
          <li data-update="2026-12-18">
            Executed (app 0.0.89, version code 53): in the phone\u2019s native chat, tap the model pill
            above the message box and the sheet now starts with an Agent row. Tap it, choose
            another agent (for example Codex instead of Claude), then choose one of that agent\u2019s
            models (for example GPT-6.3 Astra, whatever your computer lists). Nothing is sent when
            you pick: the pill shows the new agent and model with a clock, the sheet says the next
            message moves the chat there, and your next message does it, as in the web chat (the
            chat gains a \u201Cswitched\u201D line and the conversation so far goes with it). Tap the chat\u2019s
            own agent in the Agent list to cancel. Before, the sheet listed only the models of the
            agent the chat already ran and never sent a choice of another agent, so Astra and the
            provider could be changed only in the Web view. Live as signed Orca Tailnet 0.0.89 (53)
            on the private update channel (+17.9 KB over 0.0.88; same signer). Checked with unit
            tests and a signed-APK check only: no handset was available, so installing it, the
            sheet on a real phone, and the real computer switching a real chat are not verified:
            your phone check is still pending.
          </li>
          <li data-update="2026-12-20">
            Mobile source stays in Dev and APKs stay in local release folders. Publish the
            actual mobile Web build and verification results with each offer. The phone terminal
            trial remains parked.
          </li>
          <li data-update="2026-12-20">
            The existing signed 0.0.94 helper still needs separate clearance.
          </li>
        </ul>
        <p data-verification>
          The earlier Preview passed signature, 13 mobile tests, five JVM tests and layouts from 280
          to 480 px. Preview 0.0.88 passed 18 changed-file checks and 25 focused tests.
        </p>
        <p data-limits>
          These results apply to Android Preview only. Handset and connected Linear trials, Jira and
          Space dependencies and full web parity remain open.
        </p>
      </article>
      <article
        data-id="plan:provider-access"
        data-status="planned"
        data-group="crm"
        data-added="2026-12-14"
      >
        <h2>CRM-managed Claude and Codex subscriptions</h2>
        <p>
          Validate real provider sign-in and assigned subscriptions on the approved CRM backend.
        </p>
        <ul>
          <li data-update="2026-12-14">
            Private checks covered assignments by organization, project and device, quota cases and
            revocation.
          </li>
          <li data-update="2026-12-15">
            A Windows rehearsal used synthetic provider identities and local replies. Both providers
            resumed the same simulated conversations. Removing access on one device left the other
            intact.
          </li>
          <li data-update="2026-12-18">
            To be executed: an isolated AWS test environment (a separate test function, endpoint,
            test database and limited deployment role in Mumbai) for this work. The owner approved
            it. It has not been created: this computer has no AWS access yet, so the owner must
            first provide a limited deployer sign-in.
          </li>
          <li data-update="2026-12-20">
            The isolated AWS check still needs test credentials, a separate database and a cost
            review.
          </li>
        </ul>
        <p data-verification>
          The private migration and rollback rehearsal passed nine database checks, 103 CRM checks
          and six Dev checks. Step 3 documents the proposal on Dev.
        </p>
        <p data-limits>
          The AWS target, Linux runner, real provider sign-in, billing, quotas, automatic switching
          and a clean Windows package remain unverified.
        </p>
        <ul>
          <li data-commit="90886194674672007dadbc150deac8f7bfe662b2" data-unconfirmed>
            Private Windows subscription rehearsal
          </li>
          <li data-commit="3fb1071eb" data-unconfirmed>Reported staging patch</li>
        </ul>
      </article>
      <article
        data-id="plan:multiple-devices"
        data-status="planned"
        data-group="workspaces"
        data-added="2026-12-15"
      >
        <h2>Active Orca devices</h2>
        <p>Show which devices are running Orca for the same CRM user.</p>
        <blockquote>
          Now step 5 is detecting how many devices are currently on the application in Orca and how
          we do that, I leave it up to you.
        </blockquote>
        <ul>
          <li data-update="2026-12-15">
            On 15 Dec, Agentic started at Step 5. Count each running client once and distinguish
            installed devices from those ready to run a chat. The existing Tailscale list shows
            network visibility only.
          </li>
          <li data-update="2026-12-16">Device detection moved to Agentic Step 8.</li>
          <li data-update="2026-12-20">
            Keep existing Web view prewarming and reconnect behavior. A foreground service is
            deferred.
          </li>
        </ul>
        <ul>
          <li data-file>src/renderer/src/web/routes/moving-parts-network-topics.ts</li>
        </ul>
        <p data-limits>
          Only the comparison has been checked. Serverless versus Headscale remains open, along with
          real presence, reconnect, offline transitions and revocation.
        </p>
        <ul>
          <li data-commit="e876fb479d857d97b38719f9a3e6302275eaebad">
            Document the presence options
          </li>
          <li data-commit="a97e5e523405a7de86808d991e157e3fa6f87524">
            Record the plan in Features
          </li>
        </ul>
      </article>
      <article
        data-id="plan:cross-device-chat"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-15"
      >
        <h2>Cross-computer chat</h2>
        <p>Continue a conversation on its original computer from another authorized device.</p>
        <blockquote>we need to chat across computers.</blockquote>
        <ul>
          <li data-update="2026-12-15">
            After device discovery, show the same chats by floor or device. Keep the selected
            chat, draft, history and running work when switching views.
          </li>
          <li data-update="2026-12-16">This is now Agentic Step 9.</li>
          <li data-update="2026-12-20">
            Reopen the last authorized agent for this device and account. Fall back to Orca Bot
            only when access is confirmed.
          </li>
        </ul>
        <ul>
          <li data-file>src/renderer/src/web/routes/moving-parts-projects-topics.ts</li>
          <li data-file>src/renderer/src/web/routes/moving-parts-network-topics.ts</li>
        </ul>
        <p data-limits>
          The tables describe a design. Two-computer messaging, switching views and offline recovery
          still need implementation and acceptance checks.
        </p>
        <ul>
          <li data-commit="e876fb479d857d97b38719f9a3e6302275eaebad">
            Compare floor and device views
          </li>
          <li data-commit="a97e5e523405a7de86808d991e157e3fa6f87524">
            Record the cross-computer plan
          </li>
        </ul>
      </article>
      <article
        data-id="step:1"
        data-status="available"
        data-group="workspaces"
      >
        <h2>Step 1: Local PC</h2>
        <p>Orca Dev and Build on this PC, the Update button, and local Codex and Claude chats signed in with your email.</p>
        <ul>
          <li data-update="2026-12-16">Delivered. Build release c815ce82 is the current release on this PC and runs the local chats.</li>
        </ul>
        <p data-verification>The Update button moved a rehearsal laptop install to a published Build on 16 Dec.</p>
        <p data-limits>On this PC that release was installed by the release script, not by pressing Update. Signing out of a provider account was not tested.</p>
      </article>
      <article
        data-id="step:2"
        data-status="available"
        data-group="crm"
        data-done="2026-12-15"
      >
        <h2>Step 2: SamCRM inside Orca</h2>
        <p>The SamCRM frontend inside Orca, used with your CRM sign-in.</p>
        <ul>
          <li data-update="2026-12-16">Delivered on Dev. The Build on this PC does not have it yet.</li>
        </ul>
        <p data-verification>Of 113 SamCRM routes, 91 rendered, five redirected, 15 enforced admin restrictions and two required WhatsApp.</p>
        <p data-limits>Signed-in checks used disposable accounts. Some SamCRM tools still need other services.</p>
      </article>
      <article
        data-id="step:3"
        data-status="planned"
        data-group="crm"
      >
        <h2>Step 3: CRM-managed subscription access</h2>
        <p>Claude and Codex access assigned in CRM and picked by your CRM identity.</p>
        <ul>
          <li data-update="2026-12-16">Not delivered. Only private rehearsals with stand-in identities have run.</li>
          <li data-update="2026-12-18">
            Handing out a subscription token from CRM, by person or by computer, with the
            provider-terms risk shown: to be executed. Built privately; not on AWS or released.
          </li>
        </ul>
        <p data-limits>Real provider sign-in and assigned subscriptions on the CRM backend remain unverified.</p>
      </article>
      <article
        data-id="step:4"
        data-status="planned"
        data-group="crm"
      >
        <h2>Step 4: Install and test the Build on Shubham Alter</h2>
        <p>Install the Build on Shubham Alter, sign in to CRM and test chats with the assigned subscriptions.</p>
        <ul>
          <li data-update="2026-12-16">Not delivered. No test on that PC is confirmed.</li>
        </ul>
        <p data-limits>It needs the assigned subscriptions from Step 3.</p>
      </article>
      <article
        data-id="step:5"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-16"
      >
        <h2>Step 5: Chat and workspace names in the database</h2>
        <p>The chat name and workspace name are kept in the database.</p>
        <ul>
          <li data-update="2026-12-16">Decided and added to Moving Parts. Not built.</li>
          <li data-update="2026-12-16">
            Later the same day the backend part and the Orca part were built and tested on this PC
            with a local database, two test servers and made-up users.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: the two tables are in the live CRM database (Neon), and the
            backend part is live on AWS. The CRM answers \u201CNot authenticated\u201D (401) on the new
            routes, so it finds the tables, and its other routes answer as before.
          </li>
          <li data-update="2026-12-17">
            Released on Dev and Build: the All chats page, and each computer sending only its chat
            and workspace names. The page was opened in a private test; it needs a CRM sign-in on
            Dev. To be executed: connecting two computers with a real sign-in and seeing both lists
            (not checked yet).
          </li>
          <li data-update="2026-12-17">
            Executed and checked: the normal /orca list shows the chats of your other computers too,
            each with its computer\u2019s name, newest first, in one block above the floor list. A
            chat from another computer opens in that computer\u2019s own Orca (new tab) when it is
            reachable. When it is not, the chat stays in the list, greyed, with \u201Coffline, last
            active\u201D, and cannot be typed in. Live on Dev (page generation 20261217195346) and on
            Build (release af49905c, restarted once on 17 Dec 2026); the laptop files are rebuilt
            and need Update on the laptop. Checked in a private two-computer test (35 of 35, real
            Chrome at desktop and phone width) and on the live Build server; your real two-computer
            and phone check is still pending.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: the device name next to every thread (per thread, not per
            floor); one floor can hold threads from two computers and each shows its own
            device. Same release and same checks as the line above; your real two-computer and
            phone check is still pending.
          </li>
          <li data-update="2026-12-19">
            Built and checked in a private copy on 19 Dec 2026; not on Dev, Build, the laptop or a
            phone, and your own check is still pending. In the web app every thread, every row of
            the Bots list (Lead Bot and bot groups included) and each thread\u2019s header now names the
            computer it RUNS on, kept apart from the screen you are looking at: the Devices heading
            says \u201CRuns these threads\u201D and, when the page is opened from another device such as a
            phone, adds a separate \u201CViewing here\u201D mark. Two computers with the same name are told
            apart by the first four characters of their stable device id (for example \u201CStudio PC \u00B7
            78d8\u201D), and that suffix is never the part that gets cut off. A computer with no name
            says \u201CUnknown computer\u201D; an offline computer\u2019s threads stay listed, greyed, under the
            same id. It uses the chat names this computer already keeps: no new storage, request or
            timer (idle traffic and timers were identical to before), and a person\u2019s list holds
            only that person\u2019s computers (checked against the CRM with two people). Checked with
            two synthetic computers that share a name and a floor, in Floors and Devices, on
            desktop and in the Android Web view at the Fold cover (344 dp) and unfolded (690 dp)
            widths, Auto and Desktop layout. Also checked on private copies of the Floors rename
            and the Agents work (type check and focused tests pass on both). Not done: the main
            Android app already names the device under every thread in every grouping, but its bot
            rows on the paired computer do not, and two paired computers with one name read the
            same; a real phone and a real two-computer check.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: another computer\u2019s chats sit inside their own floors in the
            list. Each chat now carries its floor\u2019s name (a name only) in the CRM database, and it
            appears at the end of the floor with the same name on this computer, with its own
            device name and the same reachable / \u201Coffline, last active\u201D behaviour. A chat whose
            floor this computer does not have stays in the \u201COther computers\u201D block, grouped under
            that floor\u2019s name; a chat with no floor name stays in the block as before. They are
            not yet sorted in among this computer\u2019s own cards. Live: the column is in the CRM
            database and the backend runs on AWS (commit 9af8f4a2); Build release 0445c50d
            (restarted once on 17 Dec 2026, about 7 seconds); this PC\u2019s names reached the CRM with
            their floor names; Dev web generation carries the page. Checked in a private
            two-computer test (51 of 51, desktop and phone width). The laptop needs Update (it
            sends floor names only after it runs this version); your real two-computer and phone
            check is still pending.
          </li>
          <li data-update="2026-12-17">
            Executed and checked: a Floors / Devices switch at the top of the /orca chat list in the web
            app. Floors (the default, remembered in this browser) is the list you had, with each
            thread\u2019s device name under it and the other computers\u2019 chats inside their floors.
            Devices shows each computer (this one first, then the others, online or offline), then
            that computer\u2019s floors, then its threads; a thread with no floor name sits under
            \u201CNo floor name\u201D. The same chats either way; the selected chat, drafts and scroll
            position stay when you switch. Live on Dev (page generation 20261217205702). Checked in
            a private two-computer test (52 of 52, real Chrome at phone widths 360, 390, 430 and
            844 by 390 landscape, tablet and desktop) and again on the served Dev page files. This
            first version is live on this PC\u2019s Build in release 0a3af757 (18 Dec); not on the
            laptop. The 18 Dec rework below replaces its Other computers block. Your real
            two-computer and phone check is still pending.
          </li>
          <li data-update="2026-12-18">
            Executed and checked on Dev (page generation 20261218165602, 18 Dec): the sidebar
            rework. The Other computers block is gone. Floors shows only floors and their
            threads: another computer\u2019s threads sit inside the floor of the same name, or in a
            floor group of their own (one group per floor name and computer, one more per
            computer for threads with no floor name) that folds like a floor and is included in
            collapse all and expand all. Two different floors of this computer that share a name
            do not take another computer\u2019s threads silently (they get a group of their own), and
            the same name on two computers is never merged: only the name travels to the CRM, so
            there is no stable floor link yet. Devices shows each computer, then its floors,
            then its threads. Every thread shows the device it runs on in both views, and the
            switch is always at the top, also with no CRM connection. Phone: the fold buttons of
            Bots and Floors did nothing in the Android Web view, because the app\u2019s injected
            touch style sheet collapsed them to nothing; the page now protects its overlay
            buttons, so it works with the installed app 0.0.90 and 0.0.91 (no new app needed).
            Checked in a private two-computer test with touch emulation as the Web view shows the
            page (Auto at 360, 390, 430 and 844 by 390, Desktop layout at 360 and 412 wide, with
            the injected script of both app versions): repeated taps on both fold buttons, the
            collapse all and expand all control next to them, reload, a floor that only the
            other computer has, same-name floors, no CRM connection; and again on the served
            Dev page files. Not checked: a real phone. Limits: the Search pages list does not
            include other computers\u2019 threads, and a floor filter hides the groups of floors
            this computer does not have.
          </li>
          <li data-update="2026-12-18">
            Executed and checked on Dev (page generation 20261218180727, 18 Dec): the phone
            Bots and Floors folds, second round. With three test bots that have several worker
            workspaces each, repeated touch taps with the real app script (0.0.91, same as
            0.0.90) in Auto at 360, 390 and 430 wide and in the Desktop layout at 360 and 412 wide
            all work and show or hide the child rows: Bots and Floors heading chevrons, the
            Collapse all and Expand all control next to each, a bot\u2019s own chevron, and the Home
            Chat chevron that unfolds a bot\u2019s workers. A second fault was found and fixed: the
            app\u2019s script widened every row\u2019s tap area over the small chevrons inside it, so
            tapping a bot\u2019s Home Chat chevron opened the chat instead of unfolding it; the page
            now lifts those chevrons above it and gives the floor chevron a finger-sized area.
            Every other computer\u2019s thread appears once in each view with its device name and
            opens its own chat on that computer, also with a same-named floor on this PC.
            Checked on the served Dev page files as well. Not checked: a real phone. Limit: in
            landscape (844 by 390) the Bots list gets about 10 px of height, as in the published
            Build, so a bot\u2019s own chevron cannot be reached there; the other controls work.
          </li>
          <li data-update="2026-12-18">
            Executed and checked on this PC. Build 6986f92b serves the combined Floors and
            Devices list and Android Web view controls. The stable channel offers Orca Tailnet
            0.0.92 (56). Tests on isolated copies kept a floor called no-project-name and
            threads without a floor separate in both views. Each link targeted the right
            computer and chat. Phone and laptop checks are still pending.
          </li>
          <li data-update="2026-12-18">
            Executed and checked on local Dev only. In a narrow chat list, tap Floors or Devices
            in the heading to choose either grouping. The check marks the current choice. The
            leading arrow folds the section. A wide desktop sidebar keeps both buttons.
            In touch simulations with the 0.0.92 (56) Web view script, Auto saved about 85 to
            124 dp above the list on the cover and 115 dp in the unfolded quarter pane.
            Desktop mode saves little on the cover because the menu keeps a 44 dp touch target.
            The separate scroll fix stopped a sideways shift during reversing swipes. The
            divider leaves room for the Bots controls as they load. These changes are outside
            Build 6986f92b and the stable phone release. A physical Fold check is still pending.
          </li>
          <li data-update="2026-12-18">
            Executed and checked on local Dev only. Bots and Floors each use one heading row,
            including when folded. The plus buttons line up. More holds options and collapse all,
            plus Add floor or Search bots when space is tight. The folded heading stays above
            the Search bar. In touch simulation at a 34% Fold pane with Android 0.0.93 (57) in
            Desktop mode, the two headings together saved 88 dp versus Build f2febce8. Reversing
            swipes left the grouping control steady. The live Build and phone release do not
            include these header changes. A physical Fold check is pending.
          </li>
          <li data-update="2026-12-17">
            To be executed: pressing a chat from your other computer in the /orca list opens it in
            the same tab (no new tab), on that computer\u2019s own Orca, where you can read and type in
            it. Built and tested privately with two test computers; not on Dev or Build yet. Each
            browser must be connected to that computer once; making that step automatic from your
            phone needs one more decision (not built).
          </li>
          <li data-update="2026-12-18">
            Dropped on 18 Dec 2026 (replaced by the device list below, no polling): open the other
            computer\u2019s chat in the same page through your CRM login. You press the laptop\u2019s chat on
            your signed-in /orca page; the page asks the CRM, the
            laptop answers with a one-time way in that only your browser can open, and the same tab
            moves to the laptop on that chat: no pairing link and no saved address. Needs one new
            CRM table and five new CRM routes, an update of the Dev sign-in front, a Build release
            and an Update on the laptop. It was built and tested privately (30 of 30 in a two-computer
            browser test), but the laptop asked the CRM every 10 seconds; you decided on 18 Dec that
            nothing may poll. Nothing was made live and nothing was changed in the live CRM, its
            database or the laptop. Opening the other computer\u2019s chat in the same page will be
            planned again on top of the device list.
          </li>
          <li data-update="2026-12-17">
            To be executed: one /orca page holding both computers at once (no page change when you
            press the other computer\u2019s chat). This is a large change to the web app; not started.
          </li>
          <li data-update="2026-12-18">
            Plan change: the device list comes first. Each person gets a list of their devices in
            the CRM (a name and an id; no online or offline, no last-seen time, nothing that
            checks in on a timer). Forking from the JSONL file comes later (Step 7); online or
            offline comes later (Step 8, find your computers). Details in the entry \u201CDevices under
            your name\u201D below.
          </li>
          <li data-update="2026-12-20">
            The PC-hosted CRM rollout is on hold for authentication and embedded browser checks.
            Scoped CRM sign-in remains planned.
          </li>
        </ul>
        <p data-limits>Chat messages do not go in the database.</p>
      </article>
      <article
        data-id="plan:user-wise-devices"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-18"
      >
        <h2>Devices under your name</h2>
        <p>
          Devices under your name: a list of each person\u2019s devices in the CRM, an \u201CAdd this device\u201D
          prompt in Orca web and a User-wise devices page in Orca\u2019s own CRM tab.
        </p>
        <blockquote>
          I don\u2019t want polling to happen at all. When I create a chat, the name of the device should
          be registered. The device will be auto-registered as soon as someone signs in with their
          account on CRM. In the Orca web they will be prompted with \u201CAdd this device\u201D if they open
          it on any computer. There will be no polling of whether the device is online or offline.
          There will be user-wise devices, a new sidebar option.
        </blockquote>
        <ul>
          <li data-update="2026-12-18">
            To be executed: in the Orca web app, when you are signed in with your CRM login and the
            computer that runs this Orca is not on your list, a prompt \u201CAdd this device\u201D shows the
            computer\u2019s name (you can change it) with Add and Not now. Add puts it on your list. It
            looks once when the page opens; Not now hides it for that browser tab; it never asks
            again once the device is on your list. The device is the computer that runs Orca, not
            each browser. Built and tested privately (unit tests and real Chrome with made-up
            people on a local database); nothing is live yet.
          </li>
          <li data-update="2026-12-18">
            To be executed: creating a chat registers its computer by name. Each computer that is
            linked to the CRM already sends its device id and name with its chat names; the CRM
            backend now lists that computer by itself the first time it does, and never changes a
            name you set or brings back a device you removed. Nothing new was needed in Orca for
            this.
          </li>
          <li data-update="2026-12-18">
            To be executed: a User-wise devices page in Orca\u2019s own CRM tab in the web app (the page
            with Connections, Models, Usage and Files), also listed in Search pages. It is part of
            the Orca web build, so it ships with Dev and Build; the SamCRM front end is not
            changed or deployed, and the page does not use the SamCRM frame. Devices are grouped
            by person: an organisation admin sees every person\u2019s devices, everyone else sees only
            their own; each shows its name, platform and date added, and you can rename or remove
            your own. Built and tested privately; not live. It needs the CRM backend (a new table
            and five routes) released first, and one restart of the Dev sign-in front so that it
            passes the new routes.
          </li>
          <li data-update="2026-12-18">
            To be executed (asked 18 Dec): the same User-wise devices page directly in SamCRM
            itself, as its own option in the SamCRM left sidebar (found by Search, with its own
            address), outside Orca Web view. A signed-in CRM person sees their own computers; an
            organisation admin sees everyone\u2019s in the organisation, grouped by person, with each
            device\u2019s name, platform, date added and chat count, and can rename or remove (with a
            confirmation that says what happens). It reads the CRM only, so no Orca computer has
            to be running, and it never checks whether a device is online. Built and tested
            privately as a patch on the SamCRM front end (desktop 1280, phone 390 and Z Fold
            widths, made-up people in two organisations); nothing is pushed or live. It uses the
            same new table and routes as the Orca page. The Orca CRM-tab page stays as it is.
            Open: GitHub shows the SamCRM Vercel account as blocked since 5 Oct, so a front-end
            push may not go live until that is fixed, and it would also publish the six SamCRM
            changes made since the last deployed one.
          </li>
          <li data-update="2026-12-18">
            To be executed: the laptop. It joins the list when you link it with a code made on this
            PC (All chats, Make a code for another computer) and its first chat names reach the CRM;
            it is then listed under its own name, which you can change on the User-wise devices
            page. After a Build release and an Update, its own Orca also shows the \u201CAdd this
            device\u201D prompt with a code field. Steps are written for you; nothing was changed on the
            laptop.
          </li>
          <li data-update="2026-12-18">
            Not part of this step: forking chats from JSONL files (Step 7), online or offline status
            and last seen (Step 8), continuing a chat on another computer (Step 9). No Android work
            for devices.
          </li>
          <li data-update="2026-12-20">
            Use the CRM device name as a fallback. Native labels on paired devices still need
            verification.
          </li>
        </ul>
        <p data-limits>
          Not live and not checked on your real two computers. The device\u2019s platform (for example
          Windows) is shown only when the CRM has one; Orca on the computer does not report it yet. Nothing here
          polls, checks in or shows online or offline.
        </p>
      </article>
      <article
        data-id="step:6"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-16"
      >
        <h2>Step 6: Add object storage and show what is synced</h2>
        <p>Object storage on Google Drive, with each chat shown as local and synced, or local only.</p>
        <ul>
          <li data-update="2026-12-16">Planned and added to Moving Parts. Not built.</li>
        </ul>
        <p data-limits>Which chats sync, and when, is still to decide.</p>
      </article>
      <article
        data-id="step:7"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-16"
      >
        <h2>Step 7: Fork anyone\u2019s chat from its synced copy</h2>
        <p>Fork anyone\u2019s chat from its synced JSONL file on Drive into your own copy.</p>
        <ul>
          <li data-update="2026-12-16">Planned and added to Moving Parts. Not built.</li>
        </ul>
        <p data-limits>Who may see or fork another person\u2019s synced chat is not decided.</p>
      </article>
      <article
        data-id="plan:christopher-mode-removal"
        data-status="available"
        data-group="pages"
        data-added="2026-12-16"
        data-done="2026-12-16"
      >
        <h2>Remove the Christopher mode switch</h2>
        <p>Take the Christopher mode switch out of Dev and the laptop Build.</p>
        <blockquote>Remove from both</blockquote>
        <ul>
          <li data-update="2026-12-16">
            Removed from Dev and published out of the laptop Build in orca-build e82c580b. To go back,
            a new commit would restore 60b70916.
          </li>
        </ul>
        <p data-verification>
          The laptop Update was rehearsed on a throwaway Windows home: the button goes and the data
          stays.
        </p>
        <p data-limits>
          Your laptop has not been confirmed to have pulled this: press Update there. Data folders
          stay on disk. The Christopher steps in Moving Parts stay as the plan.
        </p>
        <ul>
          <li data-commit="bf757e08">Remove Christopher mode</li>
        </ul>
      </article>
      <article
        data-id="chat:new-chat-workspace"
        data-status="available"
        data-group="chat"
        data-added="2026-12-16"
        data-done="2026-12-16"
      >
        <h2>New chat opens its own workspace</h2>
        <p>
          On Dev, asking for a second chat from the web new-chat button opens a new workspace called
          New chat.
        </p>
        <p data-verification>
          Tested by clicking on a private copy. On Dev itself only the published files were checked,
          because a click there creates real chats.
        </p>
        <p data-limits>
          Bot home workspaces refuse it. This covers the web button; the server rule is a separate
          entry.
        </p>
        <ul>
          <li data-commit="22b8a5b9">Open a second chat in its own workspace from the web</li>
        </ul>
      </article>
      <article
        data-id="plan:one-chat-per-workspace"
        data-status="available"
        data-group="workspaces"
        data-added="2026-12-16"
        data-done="2026-12-16"
      >
        <h2>One chat in each workspace</h2>
        <p>Block a second chat in a workspace and give each extra chat a workspace of its own.</p>
        <ul>
          <li data-update="2026-12-16">
            All 15 extra chats have their own workspace with their history. The last 10 moved in one
            restart of about 15 seconds.
          </li>
          <li data-update="2026-12-16">
            The server rule is live on this PC for Dev and Build. A second chat tab or agent terminal
            in a busy workspace is refused; agent launch and worker-start open a new workspace.
          </li>
          <li data-update="2026-12-16">Published to orca-build e82c580b, for the laptop too.</li>
        </ul>
        <p data-verification>
          The refusal was checked on the running server, and each moved chat has as much history as
          before.
        </p>
        <p data-limits>
          A bot Home keeps one chat; a bot\u2019s hidden background runs still start. Your laptop has not
          been confirmed to have pulled this. The Update button on this PC had failed because the launcher
          did not trust the tailnet front and the server was not launcher-started; both are fixed
          (18 Dec); the release is on GitHub since 18 Dec and this PC's check says it is up to date, but
          a real install press has not been checked.
        </p>
        <ul>
          <li data-commit="dedc6f15">Keep one chat in each workspace (server)</li>
          <li data-commit="22b8a5b9">Open a second chat in its own workspace from the web</li>
        </ul>
      </article>
      <article
        data-id="plan:subscription-usage-page"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-16"
      >
        <h2>Usage page for giving subscriptions</h2>
        <p>
          A new usage page where you pick a username and give the subscription either on any device
          where that person signs in to Orca, or only on chosen devices.
        </p>
        <ul>
          <li data-update="2026-12-16">Added to the plan and to Step 3 in Moving Parts.</li>
          <li data-update="2026-12-16">
            Access and usage page: pick a person and choose where they may use Claude or Codex. To be
            executed.
          </li>
          <li data-update="2026-12-16">
            Computer rules: any computer where the person signs in, or only ticked computers; others
            are refused. To be executed.
          </li>
          <li data-update="2026-12-16">
            Usage per person, computer, subscription and project. To be executed.
          </li>
          <li data-update="2026-12-18">
            Handing out a Claude or Codex sign-in token from CRM to each person\u2019s computers, by
            person or by computer, with no own sign-in: to be executed. Built and tested privately.
            It is off until you switch it on for each subscription, and the page shows the
            provider-terms risk next to the switch. Tokens stay in the AWS secret store.
          </li>
          <li data-update="2026-12-18">
            Automatic switching to the next subscription when the weekly limit runs out: to be
            executed. Built and tested privately.
          </li>
        </ul>
        <p data-limits>
          The page, computer rules, usage and hand-out are built and tested privately with
          stand-in people and fake tokens. Nothing is on AWS or released. Anthropic\u2019s and OpenAI\u2019s
          terms do not allow handing out sign-in tokens; the account behind a token can be
          suspended, and a token copied earlier keeps working until it is revoked at the provider.
          Codex works only for Business or Enterprise access tokens, not a personal login file.
        </p>
      </article>
      <article
        data-id="plan:originals-136"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Recall decisions and search messages across chats</h2>
        <p>
          Your Home chats with one agent can recall relevant decisions, corrections and open
          questions automatically. Leads share context within their Floor. Each conversation
          keeps its own draft and history.
        </p>
        <ul>
          <li data-update="2026-12-19">
            In the private preview, Search messages finds earlier messages and replies.
            Read original shows the source and nearby messages without interrupting another
            chat. Desktop and simulated Android Web view checks used sample data.
          </li>
          <li data-update="2026-12-20">
            Windows Build ba64b555 is installed and healthy. Shared recall and access to original
            messages passed isolated tests. Live checks are pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:home-actions-134"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Add a Home chat from the sidebar</h2>
        <p>
          Open the menu beside Home Chat or an individual Home conversation and choose Add Home
          Chat. The new conversation belongs to the same agent and has no Floor.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Build 6d8ecdea separates the three-dot button from the chat and drag handle on touch
            screens. Existing conversations and drafts stay in place. The Fold check is pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:bot-transfer-152"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Preserve both bots\u2019 work during a transfer</h2>
        <p>
          Review both bot IDs and move only the selected ordinary conversation and its linked
          work. Keep both bots, providers, Homes, folders, template versions and permissions.
          Preserve the chat ID, history, drafts, files, questions, open and closed items,
          dispatches, schedules, Floors and incoming links. Stop if a worker is active or
          paused, a retry is unresolved, or a record has changed.
        </p>
        <ul>
          <li data-update="2026-12-20">
            Two paired devices acknowledged the draft handoff in private testing. The
            destination Home stays separate. Live retry is on hold. Any later template name
            change requires a separate review.
          </li>
          <li data-update="2026-12-21">
            The planned visibility change would hide the Architecture quotations conversation
            from the active list without deleting it. A background reply should survive a
            reload. Reopening should show the same conversation beside Home, with separate
            drafts, attachments and all nine Pascal items intact. No live Home was created. No
            conversation was closed or moved on this PC.
          </li>
          <li data-update="2026-12-21">
            Corrected v2 at 71bc0f7e passed 45 of 46 checks. Six Windows cleanup failures
            blocked a full pass. The focused rerun at 56ccbd15 passed all 15 tests, but one
            suite reported EBUSY during cleanup and the run exited with code 1.
          </li>
          <li data-update="2026-12-21">
            The paired fixture dea1890f reopened the original conversation after a synthetic
            background reply. Guarded rollback passed. The later private test 33719dea included
            the missing linked-worker reader. All nine Pascal items survived. Eight worker
            references matched while visible, in the background and after reopening. All nine
            matched after synthetic transfer and restore, including the test successor. All
            three backups reopened independently (e2921). Drafts and six protected links stayed
            intact.
          </li>
          <li data-update="2026-12-21">
            The separate 094e9eb1 witness passed once without reproducing EBUSY. A checkpoint
            worker exited late and a mail import outlasted teardown. The original lock holder is
            unknown. Test-only cleanup and stock startup checks remain pending. No live
            conversation was closed or moved.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:windows-native-mcp-3"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Run native MCP commands on Windows</h2>
        <p>
          Match the Windows CLI commands and options. Keep native MCP calls connected, retain
          manual use, verify discovery in Codex and Claude, and report cold and warm median and
          p95 times. The canceled macOS, Linux, WSL and private CI scope stays closed.
        </p>
        <ul>
          <li data-update="2026-12-21">
            Private speed test on this PC. An MCP call took 3 to 4 ms at the median. The same read
            through the Orca command took 490 to 530 ms in Claude PowerShell, 360 to 410 ms in
            Codex PowerShell and 260 to 295 ms in Claude Git Bash. Starting MCP took 189 ms once per
            chat. It used a separate private runtime with synthetic data. Command conversion
            continues. Nothing is live yet.
          </li>
          <li data-update="2026-12-21">
            Added private MCP tools for agent installed, agent models and worktree ps, fixed four
            faults in the kept-open connection, and merged current Dev privately. Still pending:
            fresh and resumed Codex and Claude chats on this build, write and failure timings, a
            Windows package and release. These commands are not live.
          </li>
          <li data-update="2026-12-21">
            Built privately on the live Build code. Agents have typed MCP tools for 295 of 461 Orca
            commands and can reach 107 more through two tools that find and run a command. 59 are
            kept out, including sign-in, pairing and starting or stopping Orca. A write took 37 ms
            through MCP against 330 to 580 ms through the command line. Claude chats passed fresh
            and resumed. Still pending: a full server type check, a packaged build and your release
            click. Nothing is live.
          </li>
          <li data-update="2026-12-22">
            Installed in Build 757f61ea by the owner\u2019s Update at about 15:34 IST: the release
            carries the MCP folder (server, tool list and notes). Not Executed until a real MCP
            call has been made against Build.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:owner-home-155"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Add another Home after verified owner sign-in</h2>
        <p>
          Verify the exact CRM owner and organization on the paired connection before adding a
          Home. Keep Quick scoped to the current agent and account. Refuse missing, stale or
          revoked access without registering agents or indexing other work.
        </p>
        <ul>
          <li data-update="2026-12-21">
            Public Windows Build 8a3779e7 includes Add Home and host identity checks. Private
            sign-in tests used a simulated CRM account. The actual CRM connector, Windows
            startup and local owner binding still require their own approval and rehearsal.
            Verify live Add Home and Quick after installation. Template setup is a separate
            operation.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:agent-pages-151"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Open an agent and see its instances together</h2>
        <p>
          Each agent will appear once in the sidebar. Open Overview to see the template and your
          available instances. Old Instances links will open Overview. There will be no separate
          Instances tab. Creating a template will include your first instance and support safe
          retries.
        </p>
        <ul>
          <li data-update="2026-12-20">
            1Cal, Content Creation and Lead Bot are linked in place. Architechture and Design
            Bot remain separate during transfer review. Until registration, Design Bot will
            appear as pending with its existing Home.
          </li>
          <li data-update="2026-12-20">
            Show a loading state during brief access refresh, restore authorized chats
            automatically, and keep real failures and revoked access visible. The first isolated
            check passed 26 targeted tests. With links already in place, all 18 paired views
            passed on isolated 1bc6a009.
          </li>
          <li data-update="2026-12-20">
            The owner approved an ongoing privacy rule for Orca Bot alone in e2726 and e2727.
            Only items 151 through 154 may be indexed. Keep items 155, 156 and every later
            unlisted task private and unindexed. Preserve the original creator, chat, agent
            instance and template attribution, including when no template was linked at
            creation.
          </li>
          <li data-update="2026-12-20">
            The original setup refused to proceed when an extra item was already present. The
            protected setup passed in isolation with both versions.
          </li>
          <li data-update="2026-12-21">
            Public Build 8a3779e7 includes the Agents page and supports the protected
            setup. All six links were verified only with synthetic data. Publishing the update
            did not change the three existing links on this PC.
          </li>
          <li data-update="2026-12-21">
            Live template setup is separate from updater recovery. After a verified
            installation, check the profile, backup, existing IDs and scoped dry run. Register
            the existing Design Bot only if its registry entry is missing. Verify six in-place
            links and unchanged permissions. Index only Orca Bot items 151 through 154. Keep
            155, 156 and every later unlisted task private and unindexed.
          </li>
          <li data-update="2026-12-21">
            Memory is Planned. Each instance would keep Memory/Raw and Memory/Consolidated on
            its user\u2019s Windows PC. A template would have Memory/Consolidated only. Raw records
            would include only authorized conversations and observable events. Private reasoning
            would be excluded.
          </li>
          <li data-update="2026-12-21">
            The proposal would record events locally as they occur, consolidate changes every 30
            minutes and refresh the template daily at 03:00 IST or on manual request. Process
            only changed material, remove duplicates, catch up after time offline and keep
            earlier versions available to restore.
          </li>
          <li data-update="2026-12-21">
            Trusted owner instances could contribute directly within their authorized scope
            without a prompt for each memory or a separate privacy filter. Unfiltered summaries
            can contain personal data. A disclosed one-time opt-in for other users remains
            undecided. Existing access and sharing limits would still apply. This plan
            authorizes no collection, transfer or schedule.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:owner-templates-141"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Browse Agent Templates and Agent Instances in separate tabs</h2>
        <p>
          Open Templates to see each version and how many instances you can see. Switch to
          Instances to find the agent you already use and its linked version. Unused built-in
          suggestions stay out of both lists.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Private tests linked five existing instances to five private templates and created
            an independent sixth instance. Release, owner setup and a physical Fold check were pending.
          </li>
          <li data-update="2026-12-20">
            Windows Build ba64b555 is installed and healthy. At installation, the five existing
            instances still needed owner-approved template setup and live verification.
          </li>
          <li data-update="2026-12-20">
            On this PC, 1Cal, Content Creation and Lead Bot now link to private templates. Their
            original IDs, settings, chats, access and Floor links stayed the same. The full
            roster is still pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:first-home-138"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Open Home Chat without replacing an existing conversation</h2>
        <p>
          Choose Home Chat to open your main Home or create it the first time. Your original
          conversation keeps its messages, draft and pending work. Use Add Home Chat only when
          you want another Home.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Private tests on desktop and simulated Fold screens kept both drafts separate after
            switching chats and reloading. Release and physical phone checks were pending.
          </li>
          <li data-update="2026-12-20">
            After 1e1b308e failed to prepare, this PC updated from 6d8ecdea to ba64b555 at 1:19 PM
            IST on 20 December. The Web health check passed. First Home has only been tested in
            isolation.
          </li>
          <li data-update="2026-12-20">
            On installed Build ba64b555, the owner reports that tapping the Architecture name
            still opens the ordinary conversation. A read-only check found no registered Home.
            The separate Home Chat action and a potential fix are under private investigation.
          </li>
          <li data-update="2026-12-20">
            In private tests, tapping an agent name opened its main Home on paired desktop and
            simulated Fold screens at 344 and 882 dp. The original conversation kept its
            history, draft and pending work. The private Web build passed rapid switching
            between chat rows at 344 and 882 dp and keyboard selection on desktop. Checks on
            the installed Build and a physical phone remain pending.
          </li>
          <li data-update="2026-12-21">
            Architecture should show its main Home and the existing quotations conversation
            separately. The agent name and Home Chat should both open that Home. Switching back
            should preserve the original chat ID, history, drafts, attachments and pending work.
            No live Home was created. No conversation was closed or moved on this PC.
          </li>
          <li data-update="2026-12-21">
            Corrected v2 passed 45 of 46 checks. Six cleanup failures kept the unit test group
            from passing. In the modified paired test at dea1890f, closing the quotations
            conversation kept its background route. After a synthetic reply, reopening restored
            the same conversation ID beside Home with drafts intact. The stock host and live
            navigation still need verification. The live conversations remain unchanged.
          </li>
          <li data-update="2026-12-21">
            In the modified private test 33719dea, the original bot reopened the same ordinary
            chat beside its independent Home. A different bot was refused. Two simulated clients
            retained all six drafts across four browser restarts, and linked work stayed
            readable in the background (e2922). Stock startup, real provider continuity and
            physical phone use remain unverified. No live chat changed.
          </li>
          <li data-update="2026-12-21">
            This PC installed 8a3779e7 on 21 December. In it, the agent name and Home
            Chat both open the main Home. Architecture had no Home in a read-only check
            that evening, and creating one there has not been tested.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:home-prefix-140"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Rename a Home chat for yourself</h2>
        <p>
          Choose Rename Home Chat from the row menu, including on the main Home. Add a prefix
          such as CRM planning to see CRM planning \u00B7 Home 2. Save an empty field to return to
          the original name. The number stays visible even when the prefix is long.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Planned for item 140. Only you see your prefix on your signed-in devices. The chat,
            its draft, history, workers and Quick destination stay the same.
          </li>
          <li data-update="2026-12-20">
            Build ba64b555 has no Rename Home Chat command. In a private update, Home 1 and the
            other Homes kept their numbers after renaming and clearing on desktop and simulated
            Fold screens.
          </li>
          <li data-update="2026-12-21">
            Public Windows Build 8a3779e7 includes Rename Home Chat. At the offer check,
            this PC still ran ba64b555. Verification after installation and on a physical phone
            remains pending.
          </li>
          <li data-update="2026-12-21">
            This PC installed 8a3779e7 at 5:10 PM IST on 21 December, and it includes
            Rename Home Chat. Expand an agent, open the menu on a Home row and choose
            Rename Home Chat. The command shows only on a browser set up as the owner in
            Agents, which is one browser on this PC so far. Live renaming and a physical
            phone check remain pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:floor-workers-133"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Organize workers under the ORCA Floor lead</h2>
        <p>
          Keep general conversations in Home. Send project work to the linked Floor lead and
          open Floor workers to find active work or expand a group\u2019s history.
        </p>
        <ul>
          <li data-update="2026-12-19">
            This PC has one ORCA lead. The 50 existing workspaces are grouped under Android (17),
            CRM (15) and Orca (18). Build 9d7e4f6d includes the menu and automatic grouping.
          </li>
          <li data-update="2026-12-19">
            In Build 9d7e4f6d, Check access replaces the Quick setup message and device
            ID. It checks permission without sending a question or changing device access.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:web-view-keyboard-147"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Review a suggested message with the keyboard closed</h2>
        <p>
          In the Android Web view, tap the suggestion control to put the words in your draft.
          Review them, then tap Send once. Tab and Send will leave the keyboard as you had it.
          Tap the message field or keyboard icon when you want to type.
        </p>
        <ul>
          <li data-update="2026-12-20">
            The Tab and Send fix passed private browser tests. It is not in the installed Web
            build and still needs a physical phone check.
          </li>
          <li data-update="2026-12-21">
            Installed Build 8a3779e7 does not include this fix, so Tab and Tap to accept
            can still open the keyboard. The private fix applies to that version without
            conflicts. It has not been rebuilt on it, released or checked on a phone.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:voice-145"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Try a voice call in a private test session</h2>
        <p>
          Choose a speech pipeline at /voice. Ask a sample question, interrupt the reply
          or ask a second question while Orca checks the first. Read the transcript,
          open the source note and compare how long each answer takes to hear.
        </p>
        <p data-limits>
          Planned for a local Windows preview with synthetic notes and a signed-in
          Claude Max subscription. It cannot read other chats or run actions.
        </p>
        <ul>
          <li data-update="2026-12-21">
            In the stock voice trial for item 149, both the default local CPU run and the
            documented CPU retry timed out during Qwen3.5-4B warmup. The first output in
            separate warmup diagnostics took 1.575 and 1.488 seconds, both longer than the stock
            one-second wait. A private rebuild of the Windows shared libraries at the same
            revision passed, and warning-level logging initialized without loading a model.
          </li>
          <li data-update="2026-12-21">
            The local WebSocket correctly transcribed both synthetic questions about rainbow
            colors. The first question cancelled the startup greeting (R1) before playback. Both
            later replies completed. One greeted the speaker and the other praised the question.
            Neither answered it.
          </li>
          <li data-update="2026-12-21">
            In that first trial, browser audio began 16.587 and 28.699 seconds after the
            questions ended. A separate local run with the startup greeting disabled gave
            correct, complete answers of Paris and Tokyo. Measured from the end of each
            question, the browser began rendering audio after 37.280 seconds for Paris and
            41.669 seconds for Tokyo.
          </li>
          <li data-update="2026-12-21">
            In the quiet-start test, interrupting cleared old playback. The arithmetic question
            was recognized correctly, but the new reply still described clouds. The later local
            acoustic test reconnected successfully. Echo and nearby speech triggered false
            turns. No reply audio was rendered in the five 55-second observations.
          </li>
          <li data-update="2026-12-21">
            Item 146 used a separate six-pipeline comparison. The authenticated Haiku request
            returned HTTP 403 after an acknowledgment and before a spoken answer (e2914). No
            Fold gateway opened for that test.
          </li>
          <li data-update="2026-12-21">
            The owner selected the Galaxy Z Fold7 for item 149. The temporary challenge expired
            without admitting a phone page or verifying a secure WebSocket. At 15:06 IST only
            the dedicated mapping and gateway were removed (e2923). The old link expired.
            Physical verification needs a fresh coordinated window.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:hands-free-desktop-158"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-21"
      >
        <h2>Keep a hands-free voice conversation going on desktop</h2>
        <p>
          Start voice once on desktop. Orca would detect when you finish speaking and return to
          listening after each reply. You could interrupt, mute or explicitly end the session.
          Keep the model replaceable and measure how long replies take to start and playback
          takes to stop after an interruption.
        </p>
        <ul>
          <li data-update="2026-12-21">
            Save each completed turn in order, labeled as yours or the assistant\u2019s. Keep the
            conversation in the same authorized chat, agent and Floor. Keep context through
            follow-ups, interruptions, reconnects and reopening without repeating a turn.
            Respect speaker and cue settings. Never guess who spoke or act on partial speech.
          </li>
          <li data-update="2026-12-21">
            After the desktop conversation can resume reliably, add API support for authorized
            read-only lookups. For a question that needs several lookups, give one brief
            acknowledgment and one combined spoken answer. Keep results with the right turn even
            if they arrive out of order. A correction, cancellation or retry must never replay
            an outdated reply or repeat work.
          </li>
          <li data-update="2026-12-21">
            Hands-free desktop voice comes first. Implementation and private preview
            verification remain pending. The Fold7 selection for item 149 is separate. The
            Android APK or WebView decision comes later. Windows updater approval is
            independent.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:t3-voice-layer-180"
        data-status="planned"
        data-group="voice"
        data-added="2026-12-22"
      >
        <h2>T3 Code with a voice layer</h2>
        <p>
          Talk to a chat in T3 Code. A Claude Haiku voice on top listens and speaks, and the
          Claude or Codex chat below does the work with its own model and access. A separate app,
          not part of Orca.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Planned, with a private trial on this PC behind an owner-only link, not Executed.
            Made-up speech passed. A real microphone, a locked phone and speakers are not yet
            tested.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:lead-bot-all-issues-196"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>The Lead Bot shows every bot\u2019s issues in one list</h2>
        <p>
          Talk to the Lead Bot alone: its list holds the issues of all your bots, Home chats and
          Floors, each named with its bot. Each issue stays its own bot\u2019s.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Built (item 196), not working yet. It needs a Build release and an Update to work, on Orca
            Dev too, because Dev runs on the Build server. Until then the Lead Bot lists only its own
            issues. Executed only when live and checked.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:issues-panel-210"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Issues panel beside the chat</h2>
        <p>
          Ctrl+L opens the right sidebar on this bot\u2019s or Floor\u2019s issues (all of them in the Lead
          Bot) and Alt+G opens all of them from any chat. Three views, each issue\u2019s own progress, and
          a diagram of the steps so far and what is next. Alt+T opens and closes the right sidebar.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Built (items 210 and 211), not live yet. The panel is screen code; the desktop app\u2019s own
            shortcut handling needs a release. Not there yet: \u201CCreated by me\u201D (Orca does not record
            it), CRM goals, written step plans, \u201CPlan this now\u201D and the overnight planner. Executed
            only when live and checked.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:issue-owner-labels-212"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Each issue says whose bot made it</h2>
        <p>
          Every issue a bot made carries a label with your first name and the bot\u2019s name, and says
          whose decision it waits on where Orca records that.
        </p>
        <ul>
          <li data-update="2026-12-22">
            On Orca Dev (item 212), not yet checked on your screen with your own issues. A screen
            change, so Orca Dev needs no release; Build gets it at its next release, and the Android
            app needs its own change. Orca does not yet record that you typed an issue yourself.
            Executed only when live and checked.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:shubham-bot-191"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Shubham Bot, an assistant on top of the whole app</h2>
        <p>
          An assistant of its own, separate from the voice in each chat. It knows every chat and
          every bot's issues, has its own voice, speaks up when something needs you, and opens things
          for you. It stays on across pages and ports, and can use the Orca page on the device you
          pick. Today's Lead Bot gets this name.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Planned for item 191. The second plan is written; nothing is built. Executed only when
            live and checked.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:wacrm-186"
        data-status="planned"
        data-group="crm"
        data-added="2026-12-22"
      >
        <h2>wacrm in Orca, its own backend, separate from the AWS backend</h2>
        <p>
          A WhatsApp CRM opened from Orca. It keeps its own server, database and sign-in, and never
          uses the SamCRM AWS backend.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Planned for item 186. The plan is written; nothing is installed. Executed only when live
            and checked.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:voice-pipeline-170"
        data-status="planned"
        data-group="voice"
        data-added="2026-12-22"
      >
        <h2>Talk to Orca with the voice setup that works best on your PC</h2>
        <p>
          Orca would hear you, turn your words into text and speak the reply with models running
          on your PC. Claude Haiku or Codex would write the reply through your signed-in
          subscription, with no API key or paid credits.
        </p>
        <ul>
          <li data-update="2026-12-22">
            A private trial of Hugging Face speech-to-speech with Claude Haiku is being compared
            outside Orca. Its first setup, Parakeet and Kokoro, answered all 10 synthetic test
            questions, hearing every word correctly, and typically began speaking 1.96 seconds
            after speech ended.
          </li>
          <li data-update="2026-12-22">
            Next, try other transcription and voice models one at a time, then the best pairs, and
            recommend one. Building it into Orca comes later and has not started.
          </li>
          <li data-update="2026-12-22">
            Private test, not executed: the one-page try-out was removed. Each voice setup is now
            an isolated stack on its own private port, behind a minimal owner-only access proxy
            that admits only devices signed in with the owner's own Tailscale login. One setup
            runs at a time and each is started by one command and stopped by one command; the
            table of setups, links and commands is in the README in the voice-trials folder.
            Replies use Claude Haiku only. Real spoken turns on the Fold are not yet tested;
            synthetic audio passed.
          </li>
          <li data-update="2026-12-22">
            Launcher for the voice setups (private test, not Executed): one small page on its own
            private port lists each setup with its state, a Start engine button, a Go to page
            button and a Stop button, and shows the link. It only runs the existing one-command
            switch and opens each setup's own screen unchanged.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:windows-update-148"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Check Windows updates before publication and explain failed steps</h2>
        <p>
          The private preview shows which step stopped, the attempted revision and the Build
          still installed. Refresh status would check progress after a disconnect without
          sending another install request.
        </p>
        <p data-limits>
          Build 8a3779e7 is installed on this PC. The repair for failed preparations is private
          and is not installed. The Android app is separate.
        </p>
        <ul>
          <li data-update="2026-12-20">
            Private revision 2294166 blocks stale checkouts. Tests verified the checkout
            identity even when the directory stayed the same and withdrew outdated update
            offers. Adopting the helper is a separate step.
          </li>
          <li data-update="2026-12-20">
            The private 43247c6 rehearsal verified the real daemon under copied adapters. A cold
            switch from the installed Windows predecessor still needs an idle window.
          </li>
          <li data-update="2026-12-21">
            Windows Build 8a3779e7 was published at 01:21:31 IST on 21 December 2026. At
            01:23:37 IST the same-origin Chrome status check returned HTTP 200. The updater was
            idle. This PC still had ba64b555 installed and was offered 8a3779e7.
          </li>
          <li data-update="2026-12-21">
            Clean staging and a repeat stage passed. The owner approved an exception for this
            release alone. The upgrade from ba64b555, activation retry and rollback were
            untested. Installation or recovery may fail. Only the owner may authorize the
            installation. No automatic installation or restart.
          </li>
          <li data-update="2026-12-21">
            Windows servicing interrupted staging on 21 December. This PC still runs ba64b555,
            an ancestor of public Build 8a3779e7. The running revision was already in the public
            history, so no new push occurred. The incomplete 8a3779e7 stage remains protected.
          </li>
          <li data-update="2026-12-21">
            Item 142 e2845 approved guarded recovery on this PC only. The specialist put
            recovery on hold after a read-only review (e2852). No live attempt was made. The
            stock updater has no read-only Check mode. Starting it writes a process record and
            logs, fetches updates and enables Apply.
          </li>
          <li data-update="2026-12-21">
            At 14:02 IST a synthetic controller test used real Windows process handles. The test
            processes exited voluntarily. The controller refused identity mismatches, an active
            turn, a held writer and a competing successor. It completed a graceful fallback and
            restored and reopened eight synthetic files. Actual process ID reuse and packaged
            startup remain untested.
          </li>
          <li data-update="2026-12-21">
            Item 142 e2878 authorized private work only. Standalone Check and intercepted tests
            of the unchanged widget passed on desktop and both simulated Fold sizes. A separate
            isolated Check using public GitHub data reported 8a3779e7 at 14:52:39 IST with
            installation disabled. The private contract passed 38 denial cases, one-use owner
            admission and checks before and after delivery. The widget retains historical
            wording until the next status response.
          </li>
          <li data-update="2026-12-21">
            Live authenticated Check has not run. Install and Apply remain held. The incomplete
            stage is protected. A supported independent controller, graceful startup and
            recovery without forced termination, tested restore, a fresh warning and an idle
            window remain required. The earlier offer is historical.
          </li>
          <li data-update="2026-12-21">
            For item 148 the private guard rechecked state after taking the lock. It passed 57
            refusal cases, committed one synthetic preparation claim and independently reopened
            the interrupted and preparing states. No retry ran. Permanent integration, the
            actual first cold transition, startup and rollback remain unverified.
          </li>
          <li data-update="2026-12-21">
            Installed: the owner pressed Update and this PC moved to Build 8a3779e7 at 17:10 IST
            on 21 December, with 14 recorded steps and no warnings. The served page was checked at
            17:14 IST. An earlier attempt at 16:42 IST stopped at step 13 because the Windows file
            watcher download could not be verified. This replaces the earlier holds for this
            release. Retry after a failed switch and rollback remain untested.
          </li>
          <li data-update="2026-12-21">
            Planned: a private repair of the Windows updater checks the file watcher package
            against the release lock before anything changes, keeps an unfinished stage and keeps
            the failed step visible in the Build menu after a new check or restart. Small offline
            tests passed at 18:47 IST. The stage script has had a syntax check only and the new
            menu text has not been rendered. It is not installed.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:android-ports-143"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Open a computer's web previews from Android Ports</h2>
        <p>
          Planned for the main Android app. Use the right edge to check Ports on the selected
          computer. Open a supported workspace app full screen, change its scale or switch
          computers. Return to Orca keeps the original chat, draft and scroll position.
        </p>
        <p data-limits>
          Requires a paired Web session with full Orca access and an isolated browser stream.
          This PC's current Build server cannot stream previews. A localhost address stays on
          the computer running the app.
        </p>
        <ul>
          <li data-update="2026-12-20">
            Windows Build ba64b555 is installed and healthy. The optional Electron streaming host
            is inactive. Android 58 is still offered. Android 59 is private and native streaming
            remains unverified.
          </li>
          <li data-update="2026-12-21">
            This PC now runs 8a3779e7, which includes the Ports web page. You cannot
            open Ports yet: Android 58 has no Ports menu, Android 59 is private, and
            this PC\u2019s server cannot stream previews.
          </li>
          <li data-update="2026-12-22">
            Android 0.0.95 (59) is offered with the Ports menu. Opening an app full screen still
            needs a computer that can stream previews. Not checked on the phone.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:android-socket-164"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Keep the Android Web view connected with the screen off</h2>
        <p>
          In the main Android app, open the right edge, then Ports, and turn Socket on. The Web view
          stays connected while the screen is off, and reopening shows the same chat.
        </p>
        <p data-limits>
          Uses more battery while on. Samsung battery limits, a network change or a sleeping PC can
          still drop the connection. Not installed or checked on the phone yet.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Item 164. Offered as Android 0.0.95 (59) at 12:43 AM IST: Settings, Android app update.
            Ports also lists the ports in use. Checked in an emulator: update over 0.0.94, Socket on
            and off, and screen off. Waiting for your check on the Fold.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:web-view-fit-132"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Keep Web view on screen while scrolling</h2>
        <p>
          Scroll Agents, Floors and chat independently. The app should stay in place when you
          swipe sideways, reach either end of a list, drag the divider or dismiss the keyboard.
        </p>
        <ul>
          <li data-update="2026-12-19">
            This PC serves Build 42b36f54 with both fixes. All 14 simulated
            layouts stayed in place. A check on the Fold is pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:phone-divider-131"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Steady divider between Agents and Floors on a phone</h2>
        <p>
          Drag the horizontal bar to resize the two lists. The divider should stay still when you
          hold it and return to its saved position when you dismiss the keyboard.
        </p>
        <ul>
          <li data-update="2026-12-19">
            The divider stayed steady in 160 simulated layouts on historical Build 42b36f54. A
            physical Fold check is pending.
          </li>
          <li data-update="2026-12-20">
            On 20 December, ba64b555 was public and installed. Keep search above the Agents and Floors
            tabs. Search agents and Search floors should each keep their own query, clear action
            and scroll position. Filtering out the active conversation must preserve it and its
            draft. Search pages stays separate.
          </li>
          <li data-update="2026-12-21">
            Private revision c1adf784 adapts the Agents and Floors tabs to public Build
            8a3779e7. The source preserves Quick, Devices, Search pages and both search drafts.
            It is ready for private testing. Checks for visible jumps during rendering are
            pending.
          </li>
          <li data-update="2026-12-22">
            Orca Dev has Agents and Floors tabs since 22 December, one list at a time, each with its
            own search and scroll position. It is not in Build. Screen checks on desktop and Fold
            widths are pending, so this stays Planned.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:create-floor-129"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Create New Floor from a bot and drag rows on a phone</h2>
        <p>
          Expand a bot to see Quick, Home Chat, its linked Floors and Create New Floor. Enter a
          name and a parent folder on the computer running the bot. Creating a Floor links it and
          opens one lead chat. Retry an interrupted link using the same folder.
        </p>
        <ul>
          <li data-update="2026-12-19">
            On a touch phone, hold the six dots and drag, or tap to move up or down. Workspace
            chats stay in their group. A bot name moves within its host in Manual order. Home
            chats and Floor leads keep a separate order on this device. Clear a Notes search to
            reorder individual CRM notes. Public Build 31901f21 retains the existing headers.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:quick-conversation-150"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-20"
      >
        <h2>Open Quick in the main chat area</h2>
        <p>
          On desktop and in the Android WebView, Quick above Home will open a dedicated
          conversation in the main chat area. Back will return you to the chat you left, with
          your draft intact.
          Quick will keep its history, draft and routing. It will recheck access when you
          reconnect. Opening Quick or reconnecting will not focus the message field or send a
          message.
        </p>
        <ul>
          <li data-update="2026-12-21">
            The dedicated Quick page is in public Windows Build 8a3779e7. Earlier private
            desktop and simulated Fold checks preserved the draft and delivered once to the
            original Home using a simulated provider. Installation and live verification remain
            pending.
          </li>
          <li data-update="2026-12-21">
            This PC installed 8a3779e7 at 5:10 PM IST on 21 December. Expand an agent
            and tap Quick to open the page. A browser that is not set up in Agents shows
            Access required. Two Quick questions were saved at 6:23 PM IST, but the
            screen used and its layout have not been checked.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:persistent-quick-137"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Keep a conversation in Quick</h2>
        <p>
          Ask several questions above Home Chat. Each answer stays with its question and names
          the chat that answered. Choose Follow up or select a topic to return to that conversation.
          Choose Home or a linked Floor to change destinations. View conversation checks access again.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Planned for a private trial. Quick can recall a saved answer locally. Busy chats keep
            questions for retry. When delivery is uncertain, Quick checks the original request
            without sending another copy.
          </li>
          <li data-update="2026-12-20">
            Windows Build ba64b555 is installed and healthy. Quick history, routing and retries
            passed isolated tests. Live checks are pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:quick-126"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Quick above Home Chat</h2>
        <p>
          Open Quick under the agent name. Home Chat follows, then each linked Floor. Send a
          question to an available Home chat or Floor lead and read its reply in Quick.
          Choose the Floor if the request could mean more than one.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Private trial with simulated replies. If everyone is busy, keep the question for retry.
            The reviewed release also includes shared context, merge controls and the fixes for the
            Windows checks. This PC served Build 31901f21 on 19 December.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:merge-139"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Review a merge and keep working</h2>
        <p>
          Choose Merge context &amp; quit on an extra chat or type \u201CMerge and Quit\u201D.
          Check the source and destination. The main Home or the main lead on this Floor
          is selected first. Choose another chat in this group if needed, then select
          Cancel or Merge. The main chat always stays open.
        </p>
        <ul>
          <li data-update="2026-12-19">
            The review closes when you choose Merge. While the source shows Merging, you can
            answer approvals and use other chats. New messages in the source pause until work
            finishes. Drafts stay separate and original messages remain in Merged history.
            Merging context alone keeps both conversations open.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:merge-124"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Merge Home chats and Floor leads</h2>
        <p>
          Expand Home or a Floor under an agent. Choose a conversation to merge its context with
          another chat, or merge and quit. Choose how many chats to keep in that group, with one
          main chat as the minimum. Review the destination before continuing.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Private Windows trial. Original messages remain searchable in Merged history. Merging
            keeps drafts separate and holds busy chats open until their work can finish. Worker
            chats stay on their Floor. Desktop and Android Web view layouts are under test.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:parallel-leads"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-19"
      >
        <h2>Parallel Home and Floor lead chats with shared context</h2>
        <p>
          Keep talking to one agent while another chat is busy. Open an extra Home chat for
          unassigned work or another lead on an assigned Floor. Only Home and lead chats appear
          under the agent. Open the Floor to see its workers and which lead sent them.
        </p>
        <ul>
          <li data-update="2026-12-19">
            Private trial on desktop and Android Web view layouts. Each chat keeps its own draft
            and history. Save a decision in Shared context to make it available to the other Home
            chats or to the leads and workers of that Floor. In Home, type @floor(Billing) to
            include the Billing decisions. Access is checked on the host.
          </li>
          <li data-update="2026-12-19">
            Engram keeps saved decisions locally, outside disposable caches. The trial uses
            synthetic accounts. Release and physical phone checks are still pending.
          </li>
        </ul>
      </article>
      <article
        data-id="plan:agents-page"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-18"
      >
        <h2>Agents: templates, instances, shared Floors and issues</h2>
        <p>
          An Agents page for several people in one organization. A versioned Agent Template
          (instructions, context, skills, memory and tools) makes many Agent Instances, each owned by
          one person and run on Claude or Codex. An instance can work on many Floors; each pair keeps
          one main chat named after the Floor. Issues keep their creator and origin when they move
          between instances.
        </p>
        <ul>
          <li data-update="2026-12-18">
            Built and tested privately on a separate Orca server with made-up people and Floors. Not
            on Dev, Build or the laptop. To be executed.
          </li>
          <li data-update="2026-12-18">
            Same bots, chats and issues as today, so the current commands still show them. Nothing
            is renamed in storage, APIs, scripts or commands.
          </li>
          <li data-update="2026-12-18">
            Content lives in the local folder store (the OVH folder layout); only names, ids and
            version numbers go in the existing database. No cloud storage and no production data
            moved.
          </li>
          <li data-update="2026-12-19">
            A new instance now runs with its template version: the instructions and context are put in
            its own instructions file, the permitted skills and tools are applied, and memory can be turned
            off. What a person may use is the overlap of the template, what you approved and what that
            person is allowed; anything else is refused and shown on the instance, never replaced by your own
            tools. Built and tested privately. To be executed.
          </li>
          <li data-update="2026-12-19">
            Once you set up Agents on a host, it is remembered in the database: losing or damaging the
            settings file no longer makes a restricted or removed device a full-access device again.
            To be executed.
          </li>
          <li data-update="2026-12-19">
            The Agents page now shows what each Agent Instance runs with (template version, instructions,
            skills, tools, memory, and anything refused) and can move it to a newer Agent Template version.
            Search pages also finds Agents by "bot". Going to the Agents page and pressing Back returns to the
            same conversation and unsent text, and a list cut by a connection change retries by itself. English
            wording: Agents, Agent Templates, Agent Instances, Provider engines. Tested privately on a stripped
            build with a stand-in provider; not on a handset, not live. To be executed.
          </li>
          <li data-update="2026-12-19">
            Each Floor chat now has its own workspace, separate from the agent's Home, made only the first time the chat
            is opened or written in (assigning a Floor makes none, so a thousand Floors stay a thousand rows). Home keeps its
            one chat; the Floor chats are listed under their agent below Home. Open chat no longer fails when the Home
            chat is open. Tested privately on a combined Floors build on 1280, 390 touch and 390 Android Web view (fresh
            servers, 20 of 20 clean on the routing checks and 20 of 20 on the connection lifecycle checks, the ordinary
            composer Send included); not on a handset, not live. To be executed.
          </li>
          <li data-update="2026-12-19">
            Still open: one Home draft was empty after reopening in two earlier runs (not reproduced in 29 later runs), the
            browser-versus-host socket count mismatch of two earlier trials did not recur with the server trace on, and
            the offline Issues sync (item 118) is a separate patch, not part of this.
          </li>
          <li data-update="2026-12-19">
            Not built yet: tool sign-ins for members, shared Floor memory, signing in as a CRM user from the
            page (a paired device is tied to a person by the owner for now), and a command-line group for
            Agents.
          </li>
        </ul>
        <p data-verification>
          Checked privately: two people sharing one template, 1,000 Floors listed 50 at a time,
          repeated simultaneous assignment ending in one chat, unlink and relink keeping the chat,
          reassigned issues keeping their creator, a restart and a deleted cache changing nothing.
        </p>
        <p data-limits>
          Release needs your yes. The Build server must be restarted once, and the laptop needs
          Update for the page to work there.
        </p>
      </article>
      <article
        data-id="plan:bot-skill-storage"
        data-status="planned"
        data-group="bots"
        data-added="2026-12-16"
      >
        <h2>Skill injection and bot storage</h2>
        <p>Step 10: use different bots from a chat and add their skills into it.</p>
        <blockquote>
          more steps are skill injection into chats, and the different bots and their things will be
          stored in the database or file storage; we have to decide where.
        </blockquote>
        <ul>
          <li data-update="2026-12-16">
            Decided, not built. The database holds bot names, owners, which skills each bot has,
            versions and who may use them. Drive holds skill files, bot memory notes and
            attachments. Each record points to its file, and a local copy keeps a chat working when
            Drive is down.
          </li>
        </ul>
        <p data-limits>Nothing in this step is built.</p>
      </article>
      <article
        data-id="channel:release-to-prod"
        data-status="available"
        data-group="pages"
        data-added="2026-12-21"
        data-done="2026-12-22"
      >
        <h2>Release to Prod</h2>
        <p>
          One button in Dev compiles once, publishes the build and lets Build download it under
          Update.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Item 163. The owner said yes: Release to Prod publishes all Dev-only features, including
            the CRM pages, this Features page and Moving Parts, but never private data. Tried end to
            end on a private copy of Build against a local stand-in for orca-build, using the same
            request the button sends. The check of the source (1,080 changed files) took 47 seconds
            and found nothing after two fixes: the Dev connector for this computer stays out of the
            public copy, and this computer\u2019s name is gone from this page and one document. The
            compile took 6 minutes 36 seconds (9 minutes 10 seconds in an earlier run), checking and
            packing the result 6 seconds, publishing 2 seconds. The public side received one new
            commit on top of GitHub main and no Dev history. Build\u2019s Update switched to it in 17
            seconds, rollback took 33 seconds, a damaged download was refused in 2 seconds, a release
            that cannot start was put back by itself, and a computer without the compiled folder
            downloaded and installed it in 20 seconds without compiling. A later compile on top of
            that download passed with npm blocked (3 minutes 26 seconds).
          </li>
        </ul>
        <p data-limits>
          Published once and installed in Build 757f61ea by the owner\u2019s Update. The sidebar and
          reopen fixes and the MCP server are installed but not Executed until checked on a phone or
          by a real call; the update-script fixes were not exercised by that switch and stay not
          Executed. Not checked: the screen click itself (the release was started by the same
          request, with the owner\u2019s permission). It is a desktop screen; Dev crashes on the
          owner\u2019s phone.
        </p>
      </article>
      <article
        data-id="channel:fast-check"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-21"
      >
        <h2>Faster checks before a release</h2>
        <p>
          One command checks a change in a kept checkout with the same checks as before, and does
          not repeat a run that already passed on identical inputs.
        </p>
        <ul>
          <li data-update="2026-12-21">
            Item 163. Built privately. Preparing the checkout took 8.5 seconds, against about 9
            minutes of dependency copying in the item 143 release. On the item 131 sidebar change,
            unit tests took 96 seconds with an empty test cache and 26 seconds with a warm one.
            Repeating an identical documentation check took about 1 second. No check was removed.
          </li>
        </ul>
        <p data-limits>
          Not in use yet. It is on a private branch, and a full run with the type check has not
          been timed.
        </p>
      </article>
      <article
        data-id="channel:update-proof"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Test an update before you press it</h2>
        <p>
          One command tries the Windows update and rollback on a throwaway copy of Build, leaving
          the live one alone.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Item 163. Built privately. The installed updater took a private copy from 8a3779e7 to
            f8a4e0a0, fetched from GitHub, in 4 minutes 7 seconds with 6 seconds unreachable.
          <li data-update="2026-12-22">
            Turned on at 14:56 IST. Checked live: the release service answers on its own port and
            shows the Dev revision and the GitHub main it would build on; it refuses a request with no
            owner (401), another person (403), an old revision (409) or a bad action (400); the check
            for secrets and private names blocked a made-up token and this computer\u2019s name in a
            private copy; Build kept running (same process); Dev was off for about one second while
            its connector was replaced. Dev, Build and the update service all answer.
          </li>
          <li data-update="2026-12-22">
            Executed once, at 15:19 IST on 22 December, on the owner\u2019s word (\u201Cyou release to prod
            now please\u201D): Dev revision 1b0bad08 was released to GitHub as one commit, 757f61ea, on
            top of f8a4e0a0, with no Dev history and 48,945 files, including this Features page,
            Moving Parts and the CRM pages. The check of the source took 50 seconds and found
            nothing, the compile 3 minutes 22 seconds, checking and packing the result 10 seconds,
            publishing 28 seconds; 4 minutes 51 seconds in all. The download (114 MB) is attached to
            the release build-757f61ea. Checked on GitHub, read only. Build was not restarted.
          </li>
          <li data-update="2026-12-22">
            Installed in Build by the owner\u2019s Update at about 15:34 IST. Checked in the state file
            (current 757f61ea, previous 8a3779e7, updated 15:33:59 IST) and the update log: a plain
            switch to the compiled folder, nothing downloaded or compiled, and the server answered
            with the page of that release.
          </li>
            Rollback, a release that cannot start and a release that fails to build all left a
            working version. Both fixes, reusing the file watcher package and reading a downloaded
            release\u2019s base commit with a lock file section move, are now in the live update script.
          </li>
        </ul>
        <p data-limits>
          Not Executed. The script is in the Dev source. Both fixes are in the live update script but
          the Update at 15:34 IST only switched to a compiled folder, so it did not exercise them. It does not test a clean PC, a click on the screen or running
          chats.
        </p>
      </article>
      <article
        data-id="channel:update-watcher-reuse"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Update reuses the file watcher already on this PC</h2>
        <p>An update no longer needs the npm registry to get the file watcher package again.</p>
        <ul>
          <li data-update="2026-12-22">
            Item 163. The owner said yes on 22 December. The change is in the Dev source and in the
            live update script. It passed on a private copy with npm blocked: update 202 seconds,
            rollback 29 seconds, and a release that fails to start or to build is handled. Without
            it, the same script fails at the watcher download.
          </li>
        </ul>
        <p data-limits>
          Not Executed: the Update at 15:34 IST on 22 December only switched to an already compiled
          folder (no compile, no watcher download), so it did not exercise this. It has been in the
          live script since the morning of 22 December.
        </p>
      </article>
      <article
        data-id="channel:update-lock-baseline"
        data-status="planned"
        data-group="pages"
        data-added="2026-12-22"
      >
        <h2>Update keeps the compiled native parts when the lock file only moves a line</h2>
        <p>
          Dev\u2019s first release no longer tries to compile node-pty, and a compile on top of a
          downloaded release finds its starting point.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Item 163. The owner said yes on 22 December. The update script now compares the lock
            file by the packages it installs, not by the section that lists a dependency, and reads a
            downloaded release\u2019s base commit from its release file. Applied to the live script at
            14:52 IST after a backup; it parses without errors. In a private copy the Dev tree
            compiled in 6 to 9 minutes and a compile on top of a download took 3 minutes 26 seconds
            with npm blocked. Without it the first compile fails.
          </li>
        </ul>
        <p data-limits>
          Not Executed: the Update at 15:34 IST on 22 December only switched to an already compiled
          folder (no compile), so it did not exercise this. It stays not Executed until a compile
          uses it.
        </p>
      </article>
      <article
        data-id="channel:dev-level"
        data-status="available"
        data-group="pages"
        data-added="2026-12-22"
        data-done="2026-12-22"
      >
        <h2>Dev holds everything Build has</h2>
        <p>Every Build feature now shows in Dev, beside the features only Dev has.</p>
        <ul>
          <li data-update="2026-12-22">
            Item 163. Merged Build f8a4e0a08, the MCP work and the release tools into Dev. Two
            crashes the merge would have caused, one in the sidebar at Fold widths, were fixed first.
            Agents and Floors wording now matches Build. A private copy and the published Dev web
            passed a simulated Fold check at cover and unfolded widths.
          </li>
        </ul>
        <p data-limits>
          Not checked on a physical phone. The cause of the crash seen on a phone before this change
          is unknown. Server changes are not running on Dev until Build is released. Release to Prod
          shows as not available.
        </p>
      </article>
      <article
        data-id="channel:call-helper-chat"
        data-status="planned"
        data-group="voice"
        data-added="2026-12-22"
      >
        <h2>Call connects again</h2>
        <p>Start a Claude or Codex voice call from the message box.</p>
        <ul>
          <li data-update="2026-12-22">
            Item 163. The server refuses the hidden helper chat that a call opens, because the
            workspace already has a chat. The button, start and stop work with a stand-in reply.
          </li>
        </ul>
        <p data-limits>Not fixed. The fix changes the one chat rule and waits for the owner.</p>
      </article>
      <article
        data-id="channel:reopen-chat"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-21"
      >
        <h2>Reopen on the same chat</h2>
        <p>After a long idle the app stays on the chat that was open, with no Try again screen.</p>
        <ul>
          <li data-update="2026-12-21">
            Item 162. A connection that is not back yet no longer replaces the screen, and a rebuilt
            page reopens the last chat. Offered in Build as f8a4e0a08 at 23:30 IST. Installed in
            Build 757f61ea by the owner\u2019s Update at 15:34 IST on 22 December.
          </li>
          <li data-update="2026-12-22">
            Android 0.0.95 (59) also waits for the connection before the page checks access. Offered,
            not checked on the Fold.
          </li>
        </ul>
        <p data-limits>Installed in Build 757f61ea at 15:34 IST on 22 December. Not Executed until checked on a phone.</p>
      </article>
      <article
        data-id="channel:sidebar-lists"
        data-status="planned"
        data-group="chat"
        data-added="2026-12-21"
      >
        <h2>Agents in the phone sidebar stay as you left them</h2>
        <p>
          Each agent's chat list stays open or folded until you tap it, even when the connection
          drops for a moment.
        </p>
        <ul>
          <li data-update="2026-12-22">
            Item 165. Installed in Build 757f61ea, fix proven on a private copy, not Executed until checked on a phone. A short
            disconnect or a failed status check removed every open list and then rebuilt it. On a
            private copy of Dev with a private server, a simulated Fold at 344 and 884 wide passed 11
            of 11 checks at each width: three forced disconnects, a disconnect after a live update
            and one after unfolding changed no row. The same script on the unfixed code failed 5 of
            11. The web type check, web build and 50 sidebar and web tests passed. Merged into
            desktop-dev as 2e701bcf7; released in 757f61ea and installed in Build at 15:34 IST.
          </li>
        </ul>
        <p data-limits>
          Installed in Build 757f61ea by the owner\u2019s Update at 15:34 IST on 22 December; not
          Executed until checked on a phone. If your PC is really off, lists already open keep
          showing what was last loaded.
        </p>
      </article>
      <article data-id="sam-crm:contacts" data-status="catalog">
        <p data-implementation>The SamCRM integration added /contacts to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-verification>Disposable contact creation passed in the integrated workspace.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:projects" data-status="catalog">
        <p data-implementation>The SamCRM integration added /projects to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-verification>
          Project access denial and downloads passed. The preview fix covered stored project files.
        </p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
          <li data-commit="4a7d973e3f436a9a4d4d7913f53db0e73f0a9234">
            Read saved previews through CRM
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:goals" data-status="catalog">
        <p data-implementation>The SamCRM integration added /goals to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>The workspace route checks did not verify every report.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:services" data-status="catalog">
        <p data-implementation>The SamCRM integration added /services to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>The route checks did not cover individual service changes.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:finance-dashboard" data-status="catalog">
        <p data-implementation>
          The SamCRM integration added /finance-dashboard to Orca on 15 Dec 2026.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>The route checks did not include a live financial transaction.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:invoice-builder" data-status="catalog">
        <p data-implementation>
          The SamCRM integration added /invoice-builder to Orca on 15 Dec 2026.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>Separate PDF export acceptance is still unverified.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:sops" data-status="catalog">
        <p data-implementation>The SamCRM integration added /sops to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>The document editor requires Christopher services.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:knowledge-bank" data-status="catalog">
        <p data-implementation>
          The SamCRM integration added /knowledge-bank to Orca on 15 Dec 2026.
        </p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-verification>
          The workspace test loaded an authenticated preview of a stored drawing.
        </p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
          <li data-commit="4a7d973e3f436a9a4d4d7913f53db0e73f0a9234">
            Read saved previews through CRM
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:org-members" data-status="catalog">
        <p data-implementation>The SamCRM integration added /org-members to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-verification>
          The route suite verified that restricted pages enforced admin access.
        </p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:discussions" data-status="catalog">
        <p data-implementation>The SamCRM integration added /discussions to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>The workspace route checks did not cover each discussion workflow.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:mcp-handled" data-status="catalog">
        <p data-implementation>The SamCRM integration added /mcp-handled to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>Running tools locally requires Christopher services.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
      <article data-id="sam-crm:attendance" data-status="catalog">
        <p data-implementation>The SamCRM integration added /attendance to Orca on 15 Dec 2026.</p>
        <ul>
          <li data-file>src/renderer/src/web/routes/sam-crm-features.ts</li>
        </ul>
        <p data-limits>Attendance regularization returned an upstream database type error.</p>
        <ul>
          <li data-commit="1b6cba4fcfc89cea3501fd24a1d0163d2e0f681d">
            Register the SamCRM destination
          </li>
        </ul>
      </article>
    </main>
  </body>
</html>
`;function Ye(e,t){return t.unconfirmed?e(`web.features.unconfirmedCommit`,`Unconfirmed private commit`):t.href?e(`web.features.githubCommit`,`GitHub`):e(`web.features.localCommit`,`Local commit`)}function Xe(e,t,n){let{added:r,done:i}=n;return{asked:r&&e(`web.features.askedOn`,`Asked {{date}}`,{date:t.format(new Date(r))}),built:i&&e(`web.features.builtOn`,`Built {{date}}`,{date:t.format(new Date(i))}),request:n.request&&e(`web.features.youSaid`,`You said`),updates:n.updates.length?e(`web.features.addedLater`,`Added later`):``,implementation:n.implementation&&e(`web.features.implementation`,`Implementation`),files:n.files.length?e(`web.features.sourceFiles`,`Source files`):``,verification:n.verification&&e(`web.features.verification`,`Verification`),release:n.release&&e(`web.features.release`,`Release`),limits:n.limits&&e(`web.features.limits`,`Limits`),commits:n.commits.length?e(`web.features.commits`,`Commits`):``}}function Ze(e){return e.status===`available`||!!e.history?.done}function Qe(e){return{available:e(`web.features.statuses.available`,`Available`),setup:e(`web.features.statuses.setup`,`Setup required`),preview:e(`web.features.statuses.preview`,`Preview`),planned:e(`web.features.statuses.planned`,`Planned`)}}function $e(e){let t=new Date(e);if(!Number.isFinite(t.getTime())||t.toISOString().slice(0,10)!==e)throw Error(`Invalid feature date ${e}`);return e}function et(e){return e?.textContent?.replace(/\s+/g,` `).trim()??``}function tt(e){let{added:t,done:n}=e.dataset;return{request:et(e.querySelector(`blockquote`)),added:t&&$e(t),done:n&&$e(n),updates:Array.from(e.querySelectorAll(`[data-update]`),e=>({date:$e(e.getAttribute(`data-update`)??``),note:et(e)})),implementation:et(e.querySelector(`[data-implementation]`)),files:Array.from(e.querySelectorAll(`[data-file]`),et),verification:et(e.querySelector(`[data-verification]`)),release:et(e.querySelector(`[data-release]`)),limits:et(e.querySelector(`[data-limits]`)),commits:Array.from(e.querySelectorAll(`[data-commit]`),e=>{let{commit:t=``,github:n}=e.dataset;if(!/^[0-9a-f]{7,40}$/.test(t))throw Error(`Invalid feature commit ${t}`);let r=e.hasAttribute(`data-unconfirmed`),i=!r&&n===`confirmed`&&t.length===40?`https://github.com/SCYRAMP-CRM/orca-dev/commit/${t}`:void 0;return{sha:t,summary:et(e),href:i,unconfirmed:r}})}}function nt(e){let t=new DOMParser().parseFromString(e,`text/html`),n=new Set,r=new Map,i=new Map;for(let e of t.querySelectorAll(`article[data-id]`)){let{id:t,status:a,group:o=`pages`}=e.dataset;if(!t||r.has(t)||n.has(t)||i.has(t))throw Error(`Missing or duplicate feature log ID`);if(a===`excluded`){n.add(t);continue}if(a===`catalog`){i.set(t,tt(e));continue}let s=Ke.find(e=>e===a),c=Ge.find(e=>e===o),l=et(e.querySelector(`h2`));if(!s||!l||!c)throw Error(`Invalid feature log entry ${t}`);r.set(t,{id:t,title:l,description:et(e.querySelector(`p`)),source:`declared`,status:s,group:c,history:tt(e)})}return{entries:r,excluded:n,catalogHistory:i}}var rt={shubham:nt(l(Je)),company:nt(qe)};function it(e){let t=(0,Q.c)(13),n=s(),r;t[0]===Symbol.for(`react.memo_cache_sentinel`)?(r=x(),t[0]=r):r=t[0];let i=r,a;t[1]===Symbol.for(`react.memo_cache_sentinel`)?(a=F(),t[1]=a):a=t[1];let o=a,c=rt[e],l,u;if(t[2]!==e||t[3]!==c.catalogHistory||t[4]!==c.entries||t[5]!==c.excluded||t[6]!==n){let r=new Map(c.entries);if(e===`shubham`)for(let e of We(n,i,o)){if(c.excluded.has(e.id))continue;let t=r.get(e.id);r.set(e.id,{...e,history:t?.history??c.catalogHistory.get(e.id),keywords:t?[...e.keywords??[],e.description]:e.keywords,description:t?.description??e.description})}l=r,u=Array.from(r.values()),t[2]=e,t[3]=c.catalogHistory,t[4]=c.entries,t[5]=c.excluded,t[6]=n,t[7]=l,t[8]=u}else l=t[7],u=t[8];let d;return t[9]!==c.excluded||t[10]!==l||t[11]!==u?(d={entries:l,catalog:u,excluded:c.excluded},t[9]=c.excluded,t[10]=l,t[11]=u,t[12]=d):d=t[12],d}function at(){let e=(0,Q.c)(54),t=s(),{entries:n}=it(`company`),r;e[0]===n?r=e[1]:(r=n.get(`channel:dev`),e[0]=n,e[1]=r);let i=r,a;e[2]===n?a=e[3]:(a=n.get(`channel:build`),e[2]=n,e[3]=a);let o=a,c;e[4]===n?c=e[5]:(c=n.get(`channel:connection`),e[4]=n,e[5]=c);let l=c,u;e[6]===t?u=e[7]:(u=t(`web.movingParts.main`,`Main`),e[6]=t,e[7]=u);let d;e[8]===u?d=e[9]:(d=(0,$.jsx)(`p`,{className:`text-2xs font-semibold tracking-wider text-muted-foreground uppercase`,children:u}),e[8]=u,e[9]=d);let f;e[10]===t?f=e[11]:(f=t(`web.features.companyParts`,`Company moving parts`),e[10]=t,e[11]=f);let p;e[12]===f?p=e[13]:(p=(0,$.jsx)(`h1`,{id:`company-parts`,className:`text-xl font-semibold`,children:f}),e[12]=f,e[13]=p);let m;e[14]===t?m=e[15]:(m=t(`web.features.companyPlan`,`This is the plan for a separate Company environment. Switching tabs leaves the active connection unchanged.`),e[14]=t,e[15]=m);let h;e[16]===m?h=e[17]:(h=(0,$.jsx)(`p`,{className:`text-sm text-muted-foreground`,children:m}),e[16]=m,e[17]=h);let _;e[18]!==d||e[19]!==p||e[20]!==h?(_=(0,$.jsxs)(`header`,{className:`space-y-1`,children:[d,p,h]}),e[18]=d,e[19]=p,e[20]=h,e[21]=_):_=e[21];let v;e[22]===Symbol.for(`react.memo_cache_sentinel`)?(v=(0,$.jsx)(ie,{className:`size-5 text-muted-foreground`,"aria-hidden":!0}),e[22]=v):v=e[22];let y=i?.title,b;e[23]===y?b=e[24]:(b=(0,$.jsx)(`h2`,{className:`font-medium`,children:y}),e[23]=y,e[24]=b);let x=i?.description,S;e[25]===x?S=e[26]:(S=(0,$.jsx)(`p`,{className:`text-sm text-muted-foreground`,children:x}),e[25]=x,e[26]=S);let C;e[27]!==b||e[28]!==S?(C=(0,$.jsxs)(`article`,{className:`flex-1 space-y-2 rounded-xl border border-border bg-card p-4`,children:[v,b,S]}),e[27]=b,e[28]=S,e[29]=C):C=e[29];let w;e[30]===Symbol.for(`react.memo_cache_sentinel`)?(w=(0,$.jsx)(re,{className:`size-4 rotate-90 self-center text-muted-foreground sm:rotate-0`,"aria-hidden":!0}),e[30]=w):w=e[30];let T;e[31]===Symbol.for(`react.memo_cache_sentinel`)?(T=(0,$.jsx)(G,{className:`size-5 text-muted-foreground`,"aria-hidden":!0}),e[31]=T):T=e[31];let E=o?.title,D;e[32]===E?D=e[33]:(D=(0,$.jsx)(`h2`,{className:`font-medium`,children:E}),e[32]=E,e[33]=D);let O=o?.description,k;e[34]===O?k=e[35]:(k=(0,$.jsx)(`p`,{className:`text-sm text-muted-foreground`,children:O}),e[34]=O,e[35]=k);let A;e[36]!==D||e[37]!==k?(A=(0,$.jsxs)(`article`,{className:`flex-1 space-y-2 rounded-xl border border-border bg-card p-4`,children:[T,D,k]}),e[36]=D,e[37]=k,e[38]=A):A=e[38];let j;e[39]!==C||e[40]!==A?(j=(0,$.jsxs)(`div`,{className:`flex flex-col items-stretch gap-3 sm:flex-row`,children:[C,w,A]}),e[39]=C,e[40]=A,e[41]=j):j=e[41];let M;e[42]===Symbol.for(`react.memo_cache_sentinel`)?(M=(0,$.jsx)(g,{className:`mt-0.5 size-4 shrink-0 text-muted-foreground`,"aria-hidden":!0}),e[42]=M):M=e[42];let N=l?.title,P;e[43]===N?P=e[44]:(P=(0,$.jsx)(`h2`,{className:`text-sm font-medium`,children:N}),e[43]=N,e[44]=P);let F=l?.description,I;e[45]===F?I=e[46]:(I=(0,$.jsx)(`p`,{className:`mt-1 text-sm text-muted-foreground`,children:F}),e[45]=F,e[46]=I);let L;e[47]!==P||e[48]!==I?(L=(0,$.jsxs)(`article`,{className:`flex gap-3 rounded-xl border border-dashed border-border p-4`,children:[M,(0,$.jsxs)(`div`,{children:[P,I]})]}),e[47]=P,e[48]=I,e[49]=L):L=e[49];let R;return e[50]!==j||e[51]!==L||e[52]!==_?(R=(0,$.jsx)(`section`,{className:`h-full overflow-y-auto scrollbar-sleek`,"aria-labelledby":`company-parts`,children:(0,$.jsxs)(`div`,{className:`mx-auto max-w-3xl space-y-5 px-4 py-5 sm:px-8 sm:py-8`,children:[_,j,L]})}),e[50]=j,e[51]=L,e[52]=_,e[53]=R):R=e[53],R}function ot(){let e=(0,Q.c)(17),t=s(),n;e[0]===t?n=e[1]:(n=t(`web.features.compareModes`,`Christopher vs Agentic`),e[0]=t,e[1]=n);let r;e[2]===n?r=e[3]:(r=(0,$.jsx)(`h1`,{className:`text-xl font-semibold`,id:`mode-differences`,children:n}),e[2]=n,e[3]=r);let i;e[4]===t?i=e[5]:(i=t(`web.features.modeDifference`,`Christopher keeps chats and floors on one PC. Agentic would let you see your other devices and use a chat on its original PC. Content sync would remain optional.`),e[4]=t,e[5]=i);let a;e[6]===i?a=e[7]:(a=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed`,children:i}),e[6]=i,e[7]=a);let o;e[8]===t?o=e[9]:(o=t(`web.features.networkComparison`,`Compare Serverless and Headscale`),e[8]=t,e[9]=o);let c;e[10]===Symbol.for(`react.memo_cache_sentinel`)?(c=(0,$.jsx)(re,{"aria-hidden":!0,className:`size-4`}),e[10]=c):c=e[10];let l;e[11]===o?l=e[12]:(l=(0,$.jsx)(Me,{headingId:`mode-differences`,showIntro:!1,children:(0,$.jsxs)(`a`,{href:`?page=features&tab=moving-parts&compare=network`,className:`inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4`,children:[o,c]})}),e[11]=o,e[12]=l);let u;return e[13]!==r||e[14]!==a||e[15]!==l?(u=(0,$.jsx)(`section`,{className:`h-full overflow-y-auto scrollbar-sleek`,"aria-labelledby":`mode-differences`,children:(0,$.jsxs)(`div`,{className:`mx-auto max-w-3xl space-y-4 px-4 py-5 sm:px-8 sm:py-7`,children:[r,a,l]})}),e[13]=r,e[14]=a,e[15]=l,e[16]=u):u=e[16],u}function st(){let e=(0,Q.c)(60),t=s(),n=d(),r;e[0]===n?r=e[1]:(r=new Intl.DateTimeFormat(n,{day:`numeric`,month:`short`,year:`numeric`,timeZone:`UTC`}),e[0]=n,e[1]=r);let i=r,a;e[2]===t?a=e[3]:(a=t(`web.features.groups.pages`,`Pages`),e[2]=t,e[3]=a);let o;e[4]===t?o=e[5]:(o=t(`web.features.groups.workspaces`,`Floors & workspaces`),e[4]=t,e[5]=o);let c;e[6]===t?c=e[7]:(c=t(`web.features.groups.workbench`,`Workbench`),e[6]=t,e[7]=c);let l;e[8]===t?l=e[9]:(l=t(`web.features.groups.chat`,`Agent chat`),e[8]=t,e[9]=l);let u;e[10]===t?u=e[11]:(u=t(`web.features.groups.voice`,`Voice`),e[10]=t,e[11]=u);let f;e[12]===t?f=e[13]:(f=t(`web.features.groups.bots`,`Bots & items`),e[12]=t,e[13]=f);let p;e[14]===t?p=e[15]:(p=t(`web.features.groups.automations`,`Automations`),e[14]=t,e[15]=p);let m;e[16]===t?m=e[17]:(m=t(`web.features.groups.integrations`,`Integrations`),e[16]=t,e[17]=m);let h;e[18]===t?h=e[19]:(h=t(`web.features.groups.crm`,`CRM & Drive`),e[18]=t,e[19]=h);let g;e[20]===t?g=e[21]:(g=t(`web.features.groups.commands`,`Commands`),e[20]=t,e[21]=g);let _;e[22]===t?_=e[23]:(_=t(`web.features.groups.settings`,`Settings`),e[22]=t,e[23]=_);let v;e[24]!==h||e[25]!==g||e[26]!==_||e[27]!==a||e[28]!==o||e[29]!==c||e[30]!==l||e[31]!==u||e[32]!==f||e[33]!==p||e[34]!==m?(v={pages:a,workspaces:o,workbench:c,chat:l,voice:u,bots:f,automations:p,integrations:m,crm:h,commands:g,settings:_},e[24]=h,e[25]=g,e[26]=_,e[27]=a,e[28]=o,e[29]=c,e[30]=l,e[31]=u,e[32]=f,e[33]=p,e[34]=m,e[35]=v):v=e[35];let y=v,b;e[36]===t?b=e[37]:(b=Qe(t),e[36]=t,e[37]=b);let x=b,S;e[38]===t?S=e[39]:(S=t(`web.features.all`,`All`),e[38]=t,e[39]=S);let C;e[40]===t?C=e[41]:(C=t(`web.features.executed`,`Executed`),e[40]=t,e[41]=C);let w;e[42]===t?w=e[43]:(w=t(`web.features.toBeExecuted`,`To be executed`),e[42]=t,e[43]=w);let T;e[44]!==S||e[45]!==C||e[46]!==w?(T={all:S,executed:C,todo:w},e[44]=S,e[45]=C,e[46]=w,e[47]=T):T=e[47];let E=T,D;e[48]!==i||e[49]!==y||e[50]!==E||e[51]!==x||e[52]!==t?(D=function(e){let{history:n,destination:r}=e,a=[e.id,e.source,e.location??``,y[e.group],x[e.status],Ze(e)?E.executed:E.todo,...e.keywords??[]];if(r&&a.push(`route`in r?r.samCrm??r.route:r.devPage),n){a.push(...Object.values(Xe(t,i,n)).filter(ut),n.request,n.implementation,n.verification,n.release,n.limits,...n.files,...n.updates.map(lt));for(let e of[n.added,n.done,...n.updates.map(ct)])e&&a.push(e,i.format(new Date(e)));for(let e of n.commits)a.push(e.sha,e.summary,Ye(t,e),e.href??``)}return[{title:e.title,description:e.description,keywords:a},...e.searchEntries??[]]},e[48]=i,e[49]=y,e[50]=E,e[51]=x,e[52]=t,e[53]=D):D=e[53];let O=D,k;return e[54]!==i||e[55]!==y||e[56]!==E||e[57]!==O||e[58]!==x?(k={dates:i,groups:y,labels:E,statuses:x,searchEntries:O},e[54]=i,e[55]=y,e[56]=E,e[57]=O,e[58]=x,e[59]=k):k=e[59],k}function ct(e){return e.date}function lt(e){return e.note}function ut(e){return!!e}function dt(e){let t=(0,Q.c)(25),{entry:n,excluded:r,name:i}=e,a=s();if(!n){let e;t[0]!==r||t[1]!==a?(e=r?a(`web.features.excluded`,`Excluded`):a(`web.features.undecided`,`Undecided`),t[0]=r,t[1]=a,t[2]=e):e=t[2];let n;return t[3]===e?n=t[4]:(n=(0,$.jsx)(`span`,{className:`text-muted-foreground`,children:e}),t[3]=e,t[4]=n),n}let o;t[5]===n?o=t[6]:(o=Ze(n),t[5]=n,t[6]=o);let c=o,l;t[7]===c?l=t[8]:(l=c?(0,$.jsx)(y,{"aria-hidden":!0,className:`mt-0.5 hidden size-4 shrink-0 sm:block`}):(0,$.jsx)(W,{"aria-hidden":!0,className:`mt-0.5 hidden size-4 shrink-0 text-muted-foreground sm:block`}),t[7]=c,t[8]=l);let u;t[9]!==c||t[10]!==a?(u=c?a(`web.features.executed`,`Executed`):a(`web.features.toBeExecuted`,`To be executed`),t[9]=c,t[10]=a,t[11]=u):u=t[11];let d;t[12]!==l||t[13]!==u?(d=(0,$.jsxs)(`div`,{className:`flex items-start gap-1.5 font-medium`,children:[l,u]}),t[12]=l,t[13]=u,t[14]=d):d=t[14];let f;t[15]!==n.title||t[16]!==i?(f=n.title!==i&&(0,$.jsx)(`p`,{className:`mt-1 text-xs text-muted-foreground`,children:n.title}),t[15]=n.title,t[16]=i,t[17]=f):f=t[17];let p;t[18]!==n.status||t[19]!==a?(p=(n.status===`setup`||n.status===`preview`)&&(0,$.jsx)(`p`,{className:`mt-1 text-xs text-muted-foreground`,children:Qe(a)[n.status]}),t[18]=n.status,t[19]=a,t[20]=p):p=t[20];let m;return t[21]!==d||t[22]!==f||t[23]!==p?(m=(0,$.jsxs)($.Fragment,{children:[d,f,p]}),t[21]=d,t[22]=f,t[23]=p,t[24]=m):m=t[24],m}function ft(){let e=(0,Q.c)(101),n=s(),r=it(`shubham`),i=it(`company`),{searchEntries:a}=st(),[o,l]=(0,Z.useState)(``),[u,d]=(0,Z.useState)(!1),f,p,m,h,g,v,y,b,x,S,C,w,T;if(e[0]!==i.entries||e[1]!==i.excluded||e[2]!==u||e[3]!==r.entries||e[4]!==r.excluded||e[5]!==o||e[6]!==a||e[7]!==n){let s=new Set([...r.entries.keys(),...i.entries.keys()]),E=o.toLowerCase().split(/\s+/).filter(Boolean);f=[...s].flatMap(e=>{let t=r.entries.get(e),n=i.entries.get(e);if(u&&!n&&!i.excluded.has(e))return[];if(E.length){let e=[t,n].flatMap(e=>e?a(e):[]).flatMap(pt).join(` `).toLowerCase();if(!E.every(t=>e.includes(t)))return[]}return[{id:e,left:t,right:n,name:t?.title??n?.title??e}]}),h=`feature-comparison`,g=`h-full overflow-y-auto scrollbar-sleek`,S=`mx-auto max-w-4xl space-y-4 px-4 py-5 sm:space-y-5 sm:px-8 sm:py-7`;let D;e[21]===n?D=e[22]:(D=n(`web.features.compareTeams`,`Shubham vs Company`),e[21]=n,e[22]=D);let O;e[23]===D?O=e[24]:(O=(0,$.jsx)(`h1`,{className:`text-xl font-semibold`,id:`feature-comparison`,children:D}),e[23]=D,e[24]=O);let k;e[25]===n?k=e[26]:(k=n(`web.features.compareTeamsHint`,`Shubham runs on the current Orca Dev. Company is planned. Undecided means the feature has no Company decision yet.`),e[25]=n,e[26]=k);let A;e[27]===k?A=e[28]:(A=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed text-muted-foreground`,children:k}),e[27]=k,e[28]=A),e[29]!==O||e[30]!==A?(C=(0,$.jsxs)(`header`,{className:`space-y-1`,children:[O,A]}),e[29]=O,e[30]=A,e[31]=C):C=e[31];let j;e[32]===Symbol.for(`react.memo_cache_sentinel`)?(j=(0,$.jsx)(_,{"aria-hidden":!0,className:`pointer-events-none absolute top-3 left-2.5 size-4 text-muted-foreground`}),e[32]=j):j=e[32];let M;e[33]===Symbol.for(`react.memo_cache_sentinel`)?(M=e=>l(e.target.value),e[33]=M):M=e[33];let N;e[34]===n?N=e[35]:(N=n(`web.features.searchLabel`,`Search features`),e[34]=n,e[35]=N);let P;e[36]===n?P=e[37]:(P=n(`web.features.searchPlaceholder`,`Search features\u2026`),e[36]=n,e[37]=P);let F;e[38]!==o||e[39]!==N||e[40]!==P?(F=(0,$.jsxs)(`div`,{className:`relative min-w-0 flex-1 basis-56`,children:[j,(0,$.jsx)(c,{type:`search`,inset:`leadingIcon`,className:`h-10`,value:o,onChange:M,"aria-label":N,placeholder:P})]}),e[38]=o,e[39]=N,e[40]=P,e[41]=F):F=e[41];let I=u?`secondary`:`outline`,L;e[42]===u?L=e[43]:(L=()=>d(!u),e[42]=u,e[43]=L);let R;e[44]===n?R=e[45]:(R=n(`web.features.hideUndecided`,`Hide undecided`),e[44]=n,e[45]=R);let z;e[46]!==u||e[47]!==I||e[48]!==L||e[49]!==R?(z=(0,$.jsx)(t,{variant:I,"aria-pressed":u,onClick:L,children:R}),e[46]=u,e[47]=I,e[48]=L,e[49]=R,e[50]=z):z=e[50],e[51]!==F||e[52]!==z?(w=(0,$.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[F,z]}),e[51]=F,e[52]=z,e[53]=w):w=e[53];let B;e[54]!==s||e[55]!==f.length||e[56]!==n?(B=n(`web.features.resultCount`,`{{shown}} of {{total}} features`,{shown:f.length,total:s.size}),e[54]=s,e[55]=f.length,e[56]=n,e[57]=B):B=e[57],e[58]===B?T=e[59]:(T=(0,$.jsx)(`p`,{role:`status`,className:`text-sm text-muted-foreground tabular-nums`,children:B}),e[58]=B,e[59]=T),x=`rounded-xl border border-border bg-card`,v=`feature-comparison`,y=`w-full table-fixed text-left text-xs leading-snug wrap-anywhere sm:text-sm`;let V;e[60]===n?V=e[61]:(V=n(`web.movingParts.overviewFeature`,`Feature`),e[60]=n,e[61]=V);let H;e[62]===V?H=e[63]:(H=(0,$.jsx)(`th`,{scope:`col`,className:`w-[38%] rounded-tl-xl p-2 font-semibold sm:px-4 sm:py-3`,children:V}),e[62]=V,e[63]=H);let U;e[64]===n?U=e[65]:(U=n(`web.features.shubham`,`Shubham`),e[64]=n,e[65]=U);let W;e[66]===U?W=e[67]:(W=(0,$.jsx)(`th`,{scope:`col`,className:`p-2 font-semibold sm:px-4 sm:py-3`,children:U}),e[66]=U,e[67]=W);let G;e[68]===n?G=e[69]:(G=n(`web.features.company`,`Company`),e[68]=n,e[69]=G);let K;e[70]===G?K=e[71]:(K=(0,$.jsx)(`th`,{scope:`col`,className:`rounded-tr-xl p-2 font-semibold sm:px-4 sm:py-3`,children:G}),e[70]=G,e[71]=K),e[72]!==H||e[73]!==W||e[74]!==K?(b=(0,$.jsx)(`thead`,{className:`sticky top-0 z-10 bg-muted`,children:(0,$.jsxs)(`tr`,{children:[H,W,K]})}),e[72]=H,e[73]=W,e[74]=K,e[75]=b):b=e[75],p=`divide-y divide-border`,m=f.map(e=>{let{name:t,id:n,left:a,right:o}=e;return(0,$.jsxs)(`tr`,{"data-comparison-id":n,className:`align-top`,children:[(0,$.jsx)(`th`,{scope:`row`,className:`p-2 font-medium sm:px-4 sm:py-3`,children:t}),(0,$.jsx)(`td`,{className:`p-2 sm:px-4 sm:py-3`,children:(0,$.jsx)(dt,{entry:a,excluded:r.excluded.has(n),name:t})}),(0,$.jsx)(`td`,{className:`p-2 sm:px-4 sm:py-3`,children:(0,$.jsx)(dt,{entry:o,excluded:i.excluded.has(n),name:t})})]},n)}),e[0]=i.entries,e[1]=i.excluded,e[2]=u,e[3]=r.entries,e[4]=r.excluded,e[5]=o,e[6]=a,e[7]=n,e[8]=f,e[9]=p,e[10]=m,e[11]=h,e[12]=g,e[13]=v,e[14]=y,e[15]=b,e[16]=x,e[17]=S,e[18]=C,e[19]=w,e[20]=T}else f=e[8],p=e[9],m=e[10],h=e[11],g=e[12],v=e[13],y=e[14],b=e[15],x=e[16],S=e[17],C=e[18],w=e[19],T=e[20];let E;e[76]!==f.length||e[77]!==n?(E=!f.length&&(0,$.jsx)(`tr`,{children:(0,$.jsx)(`td`,{colSpan:3,className:`p-5 text-center text-muted-foreground`,children:n(`web.features.noResults`,`No features match your search and filters.`)})}),e[76]=f.length,e[77]=n,e[78]=E):E=e[78];let D;e[79]!==p||e[80]!==m||e[81]!==E?(D=(0,$.jsxs)(`tbody`,{className:p,children:[m,E]}),e[79]=p,e[80]=m,e[81]=E,e[82]=D):D=e[82];let O;e[83]!==D||e[84]!==v||e[85]!==y||e[86]!==b?(O=(0,$.jsxs)(`table`,{"aria-labelledby":v,className:y,children:[b,D]}),e[83]=D,e[84]=v,e[85]=y,e[86]=b,e[87]=O):O=e[87];let k;e[88]!==O||e[89]!==x?(k=(0,$.jsx)(`div`,{className:x,children:O}),e[88]=O,e[89]=x,e[90]=k):k=e[90];let A;e[91]!==k||e[92]!==S||e[93]!==C||e[94]!==w||e[95]!==T?(A=(0,$.jsxs)(`div`,{className:S,children:[C,w,T,k]}),e[91]=k,e[92]=S,e[93]=C,e[94]=w,e[95]=T,e[96]=A):A=e[96];let j;return e[97]!==h||e[98]!==g||e[99]!==A?(j=(0,$.jsx)(`section`,{"aria-labelledby":h,className:g,children:A}),e[97]=h,e[98]=g,e[99]=A,e[100]=j):j=e[100],j}function pt(e){return[e.title,e.description,...e.keywords??[]]}var mt=[{id:`transfers`,title:e=>e(`web.movingParts.compare.transfers.title`,`File transfers`),content:e=>({note:e(`web.movingParts.compare.transfers.note`,`A one-time transfer copies the chosen file. Continuous folder sync stays off. Only temporary storage supports delivery after the sender disconnects.`),columns:[e(`web.movingParts.compare.columns.requirement`,`Requirement`),e(`web.movingParts.compare.columns.headscale`,`Headscale`),e(`web.movingParts.compare.columns.webrtc`,`WebRTC`),e(`web.movingParts.compare.columns.amazonS3`,`Amazon S3`)],rows:[[e(`web.movingParts.compare.transfers.transferMethod.name`,`Transfer method`),e(`web.movingParts.compare.transfers.transferMethod.headscale`,`Private network tools`),e(`web.movingParts.compare.transfers.transferMethod.webrtc`,`Orca data channel`),e(`web.movingParts.compare.transfers.transferMethod.amazonS3`,`Upload and download`)],[e(`web.movingParts.compare.transfers.directPcToPc.name`,`Direct PC to PC`),e(`web.movingParts.compare.transfers.directPcToPc.headscale`,`When reachable`),e(`web.movingParts.compare.transfers.directPcToPc.webrtc`,`When reachable`),e(`web.movingParts.compare.transfers.directPcToPc.amazonS3`,`Via S3`)],[e(`web.movingParts.compare.transfers.cloudFileStorage.name`,`Cloud file storage`),e(`web.movingParts.compare.transfers.cloudFileStorage.headscale`,`Unnecessary`),e(`web.movingParts.compare.transfers.cloudFileStorage.webrtc`,`Unnecessary`),e(`web.movingParts.compare.transfers.cloudFileStorage.amazonS3`,`Temporary object`)],[e(`web.movingParts.compare.transfers.bothPcsOnlineTogether.name`,`Both PCs online together`),e(`web.movingParts.compare.transfers.bothPcsOnlineTogether.headscale`,`Required for a live transfer`),e(`web.movingParts.compare.transfers.bothPcsOnlineTogether.webrtc`,`Required`),e(`web.movingParts.compare.transfers.bothPcsOnlineTogether.amazonS3`,`Optional`)],[e(`web.movingParts.compare.transfers.fallback.name`,`Fallback`),e(`web.movingParts.compare.transfers.fallback.headscale`,`DERP relay`),e(`web.movingParts.compare.transfers.fallback.webrtc`,`TURN relay`),e(`web.movingParts.compare.transfers.fallback.amazonS3`,`Retry download`)],[e(`web.movingParts.compare.transfers.hosting.name`,`Hosting`),e(`web.movingParts.compare.transfers.hosting.headscale`,`Self-hosted controller`),e(`web.movingParts.compare.transfers.hosting.webrtc`,`Managed signaling and relay`),e(`web.movingParts.compare.transfers.hosting.amazonS3`,`Managed AWS storage`)],[e(`web.movingParts.compare.transfers.privateNetwork.name`,`Private network`),e(`web.movingParts.compare.transfers.privateNetwork.headscale`,`Included`),e(`web.movingParts.compare.transfers.privateNetwork.webrtc`,`Optional`),e(`web.movingParts.compare.transfers.privateNetwork.amazonS3`,`Optional`)],[e(`web.movingParts.compare.transfers.bestFit.name`,`Best fit`),e(`web.movingParts.compare.transfers.bestFit.headscale`,`Existing tools on enrolled PCs`),e(`web.movingParts.compare.transfers.bestFit.webrtc`,`Live transfer inside Orca`),e(`web.movingParts.compare.transfers.bestFit.amazonS3`,`Recipient is offline`)]]})},{id:`desktop`,title:e=>e(`web.movingParts.compare.desktop.title`,`Remote desktop`),content:e=>({note:e(`web.movingParts.compare.desktop.note`,`Native RDP uses Windows Remote Desktop. A WebRTC viewer would require screen capture and authorized input handling in Orca.`),columns:[e(`web.movingParts.compare.columns.capability`,`Capability`),e(`web.movingParts.compare.columns.nativeRdpOverHeadscale`,`Native RDP over Headscale`),e(`web.movingParts.compare.columns.serverlessWithWebrtc`,`Serverless with WebRTC`)],rows:[[e(`web.movingParts.compare.desktop.viewTheDesktop.name`,`View the desktop`),e(`web.movingParts.compare.desktop.viewTheDesktop.nativeRdpOverHeadscale`,`Use an RDP client`),e(`web.movingParts.compare.desktop.viewTheDesktop.serverlessWithWebrtc`,`Stream the screen`)],[e(`web.movingParts.compare.desktop.keyboardAndMouse.name`,`Keyboard and mouse`),e(`web.movingParts.compare.desktop.keyboardAndMouse.nativeRdpOverHeadscale`,`Handled by RDP`),e(`web.movingParts.compare.desktop.keyboardAndMouse.serverlessWithWebrtc`,`Build native input controls`)],[e(`web.movingParts.compare.desktop.fileTransfer.name`,`File transfer`),e(`web.movingParts.compare.desktop.fileTransfer.nativeRdpOverHeadscale`,`Client and policy dependent`),e(`web.movingParts.compare.desktop.fileTransfer.serverlessWithWebrtc`,`Build a data channel transfer`)],[e(`web.movingParts.compare.desktop.windowsHomeAsHost.name`,`Windows Home as host`),e(`web.movingParts.compare.desktop.windowsHomeAsHost.nativeRdpOverHeadscale`,`Unsupported by Windows RDP`),e(`web.movingParts.compare.desktop.windowsHomeAsHost.serverlessWithWebrtc`,`Possible with a native host`)],[e(`web.movingParts.compare.desktop.otherPlatforms.name`,`Other platforms`),e(`web.movingParts.compare.desktop.otherPlatforms.nativeRdpOverHeadscale`,`Depends on host and client`),e(`web.movingParts.compare.desktop.otherPlatforms.serverlessWithWebrtc`,`Implement each host platform`)],[e(`web.movingParts.compare.desktop.serverOperations.name`,`Server operations`),e(`web.movingParts.compare.desktop.serverOperations.nativeRdpOverHeadscale`,`Run a network controller`),e(`web.movingParts.compare.desktop.serverOperations.serverlessWithWebrtc`,`Use managed signaling and relay`)],[e(`web.movingParts.compare.desktop.embedInOrca.name`,`Embed in Orca`),e(`web.movingParts.compare.desktop.embedInOrca.nativeRdpOverHeadscale`,`Separate integration`),e(`web.movingParts.compare.desktop.embedInOrca.serverlessWithWebrtc`,`Custom viewer`)],[e(`web.movingParts.compare.desktop.effortForWindowsPcs.name`,`Effort for Windows PCs`),e(`web.movingParts.compare.desktop.effortForWindowsPcs.nativeRdpOverHeadscale`,`Lower with an existing client`),e(`web.movingParts.compare.desktop.effortForWindowsPcs.serverlessWithWebrtc`,`Higher for a complete viewer`)]]})},{id:`services`,title:e=>e(`web.movingParts.compare.services.title`,`Remote tools and services`),content:e=>({note:e(`web.movingParts.compare.services.note`,`A network connection lets clients reach a service. The service must be running, and the user still needs permission.`),columns:[e(`web.movingParts.compare.columns.task`,`Task`),e(`web.movingParts.compare.columns.serverless`,`Serverless`),e(`web.movingParts.compare.columns.headscale`,`Headscale`)],rows:[[e(`web.movingParts.compare.services.terminal.name`,`Terminal`),e(`web.movingParts.compare.services.terminal.serverless`,`Integrate a remote terminal`),e(`web.movingParts.compare.services.terminal.headscale`,`Use an existing SSH service`)],[e(`web.movingParts.compare.services.developmentServer.name`,`Development server`),e(`web.movingParts.compare.services.developmentServer.serverless`,`Build an app preview or proxy`),e(`web.movingParts.compare.services.developmentServer.headscale`,`Open the permitted private address`)],[e(`web.movingParts.compare.services.sharedFolder.name`,`Shared folder`),e(`web.movingParts.compare.services.sharedFolder.serverless`,`Add file browsing and transfers`),e(`web.movingParts.compare.services.sharedFolder.headscale`,`Use an existing network share`)],[e(`web.movingParts.compare.services.remoteGpuOrModel.name`,`Remote GPU or model`),e(`web.movingParts.compare.services.remoteGpuOrModel.serverless`,`Integrate an authorized job runner`),e(`web.movingParts.compare.services.remoteGpuOrModel.headscale`,`Reach a permitted model endpoint`)],[e(`web.movingParts.compare.services.remoteAgent.name`,`Remote agent`),e(`web.movingParts.compare.services.remoteAgent.serverless`,`Build agent dispatch and results`),e(`web.movingParts.compare.services.remoteAgent.headscale`,`Use Orca dispatch over the private link`)],[e(`web.movingParts.compare.services.typicalUser.name`,`Typical user`),e(`web.movingParts.compare.services.typicalUser.serverless`,`CRM user with Orca only`),e(`web.movingParts.compare.services.typicalUser.headscale`,`Developer with several enrolled PCs`)]]})}],ht=[{id:`layers`,title:e=>e(`web.movingParts.compare.layers.title`,`Application layers`),content:e=>({note:e(`web.movingParts.compare.layers.note`,`The application and CRM can stay the same when the connection method changes.`),columns:[e(`web.movingParts.compare.columns.layer`,`Layer`),e(`web.movingParts.compare.columns.technology`,`Technology`),e(`web.movingParts.compare.columns.purpose`,`Purpose`)],rows:[[e(`web.movingParts.compare.layers.application.name`,`Application`),e(`web.movingParts.compare.layers.application.technology`,`Orca`),e(`web.movingParts.compare.layers.application.purpose`,`Chats, floors, bots and execution`)],[e(`web.movingParts.compare.layers.communication.name`,`Communication`),e(`web.movingParts.compare.layers.communication.technology`,`AWS messaging and WebRTC`),e(`web.movingParts.compare.layers.communication.purpose`,`Presence, messages and peer transfers for Serverless`)],[e(`web.movingParts.compare.layers.privateNetworking.name`,`Private networking`),e(`web.movingParts.compare.layers.privateNetworking.technology`,`Headscale and clients`),e(`web.movingParts.compare.layers.privateNetworking.purpose`,`Existing services and private connections for the Headscale option`)]]})},{id:`roles`,title:e=>e(`web.movingParts.compare.roles.title`,`Responsibilities`),content:e=>({note:e(`web.movingParts.compare.roles.note`,`This example shows how a Headscale deployment could divide the work. The network choice remains open.`),columns:[e(`web.movingParts.compare.columns.responsibility`,`Responsibility`),e(`web.movingParts.compare.columns.proposedOwner`,`Proposed owner`)],rows:[[e(`web.movingParts.compare.roles.authentication.name`,`Authentication`),e(`web.movingParts.compare.roles.authentication.proposedOwner`,`Existing AWS CRM`)],[e(`web.movingParts.compare.roles.aiSubscriptions.name`,`AI subscriptions`),e(`web.movingParts.compare.roles.aiSubscriptions.proposedOwner`,`CRM assignments and provider sign-in`)],[e(`web.movingParts.compare.roles.deviceOwnership.name`,`Device ownership`),e(`web.movingParts.compare.roles.deviceOwnership.proposedOwner`,`CRM user and device registry`)],[e(`web.movingParts.compare.roles.privateNetworking.name`,`Private networking`),e(`web.movingParts.compare.roles.privateNetworking.proposedOwner`,`Headscale and enrolled clients`)],[e(`web.movingParts.compare.roles.applicationPresence.name`,`Application presence`),e(`web.movingParts.compare.roles.applicationPresence.proposedOwner`,`Orca heartbeat`)],[e(`web.movingParts.compare.roles.chatsAndAgents.name`,`Chats and agents`),e(`web.movingParts.compare.roles.chatsAndAgents.proposedOwner`,`Orca on the selected computer`)],[e(`web.movingParts.compare.roles.remoteDesktop.name`,`Remote desktop`),e(`web.movingParts.compare.roles.remoteDesktop.proposedOwner`,`Native RDP on supported hosts`)],[e(`web.movingParts.compare.roles.fileTransfers.name`,`File transfers`),e(`web.movingParts.compare.roles.fileTransfers.proposedOwner`,`Permitted network tools`)],[e(`web.movingParts.compare.roles.storage.name`,`Storage`),e(`web.movingParts.compare.roles.storage.proposedOwner`,`Local on the execution PC initially`)],[e(`web.movingParts.compare.roles.synchronization.name`,`Synchronization`),e(`web.movingParts.compare.roles.synchronization.proposedOwner`,`Chat sync in Christopher Step 6; other sync optional later, with consent`)]]})}],gt=[{id:`serverless`,title:e=>e(`web.movingParts.compare.serverless.title`,`Without Headscale`),content:e=>({note:e(`web.movingParts.compare.serverless.note`,`This Agentic option would use managed AWS services. Cross-device features still need work in Orca.`),columns:[e(`web.movingParts.compare.columns.capability`,`Capability`),e(`web.movingParts.compare.columns.howItWouldWork`,`How it would work`)],rows:[[e(`web.movingParts.compare.serverless.multipleDevices.name`,`Multiple devices`),e(`web.movingParts.compare.serverless.multipleDevices.howItWouldWork`,`Register each installation for the signed-in CRM user.`)],[e(`web.movingParts.compare.serverless.onlineAndOfflineStatus.name`,`Online and offline status`),e(`web.movingParts.compare.serverless.onlineAndOfflineStatus.howItWouldWork`,`Update the last active time and push status changes to authorized devices.`)],[e(`web.movingParts.compare.serverless.chatAcrossComputers.name`,`Chat across computers`),e(`web.movingParts.compare.serverless.chatAcrossComputers.howItWouldWork`,`Use API Gateway WebSockets and Lambda to route messages.`)],[e(`web.movingParts.compare.serverless.runChatOnAnotherPc.name`,`Run chat on another PC`),e(`web.movingParts.compare.serverless.runChatOnAnotherPc.howItWouldWork`,`An authorized Orca runtime on the selected PC runs the request.`)],[e(`web.movingParts.compare.serverless.keepHistoryLocal.name`,`Keep history local`),e(`web.movingParts.compare.serverless.keepHistoryLocal.howItWouldWork`,`Save chat history on the PC running the conversation.`)],[e(`web.movingParts.compare.serverless.keepProjectFilesLocal.name`,`Keep project files local`),e(`web.movingParts.compare.serverless.keepProjectFilesLocal.howItWouldWork`,`Share project references and transfer only chosen files.`)],[e(`web.movingParts.compare.serverless.dedicatedServer.name`,`Dedicated server`),e(`web.movingParts.compare.serverless.dedicatedServer.howItWouldWork`,`AWS manages the connections. A relay may carry peer traffic when needed.`)],[e(`web.movingParts.compare.serverless.continuousPolling.name`,`Continuous polling`),e(`web.movingParts.compare.serverless.continuousPolling.howItWouldWork`,`Clients receive events. Small heartbeats detect lost connections.`)]]})},{id:`moving-parts`,title:e=>e(`web.movingParts.compare.movingParts.title`,`Development and upkeep`),content:e=>({note:e(`web.movingParts.compare.movingParts.note`,`Serverless is a smaller first step for chat. Headscale can save integration work when several existing network tools must work together.`),columns:[e(`web.movingParts.compare.columns.movingPart`,`Moving part`),e(`web.movingParts.compare.columns.serverless`,`Serverless`),e(`web.movingParts.compare.columns.headscale`,`Headscale`)],rows:[[e(`web.movingParts.compare.movingParts.crmLogin.name`,`CRM login`),e(`web.movingParts.compare.movingParts.crmLogin.serverless`,`Reuse the CRM backend`),e(`web.movingParts.compare.movingParts.crmLogin.headscale`,`Reuse the CRM backend`)],[e(`web.movingParts.compare.movingParts.deviceIdentity.name`,`Device identity`),e(`web.movingParts.compare.movingParts.deviceIdentity.serverless`,`Register installations in Orca`),e(`web.movingParts.compare.movingParts.deviceIdentity.headscale`,`Enroll clients and match them to Orca`)],[e(`web.movingParts.compare.movingParts.appPresence.name`,`App presence`),e(`web.movingParts.compare.movingParts.appPresence.serverless`,`Build activity reporting`),e(`web.movingParts.compare.movingParts.appPresence.headscale`,`Build activity reporting`)],[e(`web.movingParts.compare.movingParts.chatRouting.name`,`Chat routing`),e(`web.movingParts.compare.movingParts.chatRouting.serverless`,`Build message delivery`),e(`web.movingParts.compare.movingParts.chatRouting.headscale`,`Build message delivery`)],[e(`web.movingParts.compare.movingParts.networkSetup.name`,`Network setup`),e(`web.movingParts.compare.movingParts.networkSetup.serverless`,`Connect through AWS`),e(`web.movingParts.compare.movingParts.networkSetup.headscale`,`Enroll each network client`)],[e(`web.movingParts.compare.movingParts.peerConnections.name`,`Peer connections`),e(`web.movingParts.compare.movingParts.peerConnections.serverless`,`Integrate WebRTC signaling`),e(`web.movingParts.compare.movingParts.peerConnections.headscale`,`Use the client connection`)],[e(`web.movingParts.compare.movingParts.relayFallback.name`,`Relay fallback`),e(`web.movingParts.compare.movingParts.relayFallback.serverless`,`Provision a managed TURN relay`),e(`web.movingParts.compare.movingParts.relayFallback.headscale`,`Use a DERP relay`)],[e(`web.movingParts.compare.movingParts.fileDelivery.name`,`File delivery`),e(`web.movingParts.compare.movingParts.fileDelivery.serverless`,`Build transfers or integrate S3`),e(`web.movingParts.compare.movingParts.fileDelivery.headscale`,`Reuse file tools where suitable`)],[e(`web.movingParts.compare.movingParts.remoteDesktop.name`,`Remote desktop`),e(`web.movingParts.compare.movingParts.remoteDesktop.serverless`,`Build screen and input support`),e(`web.movingParts.compare.movingParts.remoteDesktop.headscale`,`Launch a compatible RDP client`)],[e(`web.movingParts.compare.movingParts.maintenance.name`,`Maintenance`),e(`web.movingParts.compare.movingParts.maintenance.serverless`,`Manage AWS services and app logic`),e(`web.movingParts.compare.movingParts.maintenance.headscale`,`Maintain policies, upgrades and backups`)],[e(`web.movingParts.compare.movingParts.developmentEffort.name`,`Development effort`),e(`web.movingParts.compare.movingParts.developmentEffort.serverless`,`Higher for a full remote workspace`),e(`web.movingParts.compare.movingParts.developmentEffort.headscale`,`Lower when existing tools fit`)],[e(`web.movingParts.compare.movingParts.operatingEffort.name`,`Operating effort`),e(`web.movingParts.compare.movingParts.operatingEffort.serverless`,`Fewer servers to manage`),e(`web.movingParts.compare.movingParts.operatingEffort.headscale`,`Maintain a controller and device clients`)]]})}],_t=[{id:`network`,title:e=>e(`web.movingParts.compare.network.title`,`Serverless vs Headscale`),content:e=>({note:e(`web.movingParts.compare.network.note`,`Both options can use the same AWS CRM backend. The main difference is how Orca reaches another computer.`),columns:[e(`web.movingParts.compare.columns.capability`,`Capability`),e(`web.movingParts.compare.columns.serverless`,`Serverless`),e(`web.movingParts.compare.columns.headscale`,`Headscale`)],rows:[[e(`web.movingParts.compare.network.privateNetwork.name`,`Private network`),e(`web.movingParts.compare.network.privateNetwork.serverless`,`Orca connects its own apps`),e(`web.movingParts.compare.network.privateNetwork.headscale`,`Enrolled devices share a private network`)],[e(`web.movingParts.compare.network.softwareOnEachPc.name`,`Software on each PC`),e(`web.movingParts.compare.network.softwareOnEachPc.serverless`,`Orca only`),e(`web.movingParts.compare.network.softwareOnEachPc.headscale`,`Orca and a Tailscale client`)],[e(`web.movingParts.compare.network.serverToOperate.name`,`Server to operate`),e(`web.movingParts.compare.network.serverToOperate.serverless`,`AWS manages messaging`),e(`web.movingParts.compare.network.serverToOperate.headscale`,`Host the Headscale controller`)],[e(`web.movingParts.compare.network.deviceDiscovery.name`,`Device discovery`),e(`web.movingParts.compare.network.deviceDiscovery.serverless`,`Orca registers each installation`),e(`web.movingParts.compare.network.deviceDiscovery.headscale`,`Match enrolled devices to CRM users`)],[e(`web.movingParts.compare.network.orcaOnlineStatus.name`,`Orca online status`),e(`web.movingParts.compare.network.orcaOnlineStatus.serverless`,`Orca reports activity`),e(`web.movingParts.compare.network.orcaOnlineStatus.headscale`,`Orca reports activity even on a connected PC`)],[e(`web.movingParts.compare.network.crossComputerChat.name`,`Cross-computer chat`),e(`web.movingParts.compare.network.crossComputerChat.serverless`,`Route messages through AWS`),e(`web.movingParts.compare.network.crossComputerChat.headscale`,`Route messages over the private network`)],[e(`web.movingParts.compare.network.fileTransfers.name`,`File transfers`),e(`web.movingParts.compare.network.fileTransfers.serverless`,`WebRTC or temporary S3 storage`),e(`web.movingParts.compare.network.fileTransfers.headscale`,`Compatible file tools or an Orca transfer`)],[e(`web.movingParts.compare.network.directConnection.name`,`Direct connection`),e(`web.movingParts.compare.network.directConnection.serverless`,`Possible with WebRTC`),e(`web.movingParts.compare.network.directConnection.headscale`,`Possible between peers`)],[e(`web.movingParts.compare.network.privateAddresses.name`,`Private addresses`),e(`web.movingParts.compare.network.privateAddresses.serverless`,`No VPN address required`),e(`web.movingParts.compare.network.privateAddresses.headscale`,`Private address per device`)],[e(`web.movingParts.compare.network.accessRules.name`,`Access rules`),e(`web.movingParts.compare.network.accessRules.serverless`,`Orca and CRM permissions`),e(`web.movingParts.compare.network.accessRules.headscale`,`Network policy plus Orca and CRM permissions`)],[e(`web.movingParts.compare.network.bestFit.name`,`Best fit`),e(`web.movingParts.compare.network.bestFit.serverless`,`Users who only need Orca`),e(`web.movingParts.compare.network.bestFit.headscale`,`PCs that also share other services`)]]})},{id:`presence`,title:e=>e(`web.movingParts.compare.presence.title`,`Device detection`),content:e=>({note:e(`web.movingParts.compare.presence.note`,`A PC may be online while Orca is closed. Count each installation once, even with several windows open.`),columns:[e(`web.movingParts.compare.columns.signal`,`Signal`),e(`web.movingParts.compare.columns.serverless`,`Serverless`),e(`web.movingParts.compare.columns.headscale`,`Headscale`)],rows:[[e(`web.movingParts.compare.presence.registration.name`,`Registration`),e(`web.movingParts.compare.presence.registration.serverless`,`CRM user and installation ID`),e(`web.movingParts.compare.presence.registration.headscale`,`CRM user, installation and network device`)],[e(`web.movingParts.compare.presence.orcaRunning.name`,`Orca running`),e(`web.movingParts.compare.presence.orcaRunning.serverless`,`App heartbeat via AWS`),e(`web.movingParts.compare.presence.orcaRunning.headscale`,`App heartbeat over a private connection`)],[e(`web.movingParts.compare.presence.statusUpdates.name`,`Status updates`),e(`web.movingParts.compare.presence.statusUpdates.serverless`,`Push changes over WebSockets`),e(`web.movingParts.compare.presence.statusUpdates.headscale`,`Send app events over the private link`)],[e(`web.movingParts.compare.presence.readyForChat.name`,`Ready for chat`),e(`web.movingParts.compare.presence.readyForChat.serverless`,`Check access and runtime availability`),e(`web.movingParts.compare.presence.readyForChat.headscale`,`Check access and runtime availability`)],[e(`web.movingParts.compare.presence.unexpectedDisconnect.name`,`Unexpected disconnect`),e(`web.movingParts.compare.presence.unexpectedDisconnect.serverless`,`Expire stale heartbeats`),e(`web.movingParts.compare.presence.unexpectedDisconnect.headscale`,`Expire stale heartbeats even if the VPN stays up`)],[e(`web.movingParts.compare.presence.firstPilot.name`,`First pilot`),e(`web.movingParts.compare.presence.firstPilot.serverless`,`Test status and reconnection`),e(`web.movingParts.compare.presence.firstPilot.headscale`,`Test reachability and Orca activity separately`)]]})}],vt=[{id:`sync`,title:e=>e(`web.storage.syncTitle`,`Google Drive and sync`),content:e=>({note:e(`web.storage.syncNote`,`Both modes include Google Drive. Christopher plans chat sync to Drive in Steps 6 and 7. Agentic would add device status and floor references. Other file sync is optional and off by default.`),columns:[e(`web.movingParts.compare.columns.data`,`Data`),e(`web.movingParts.compare.columns.christopher`,`Christopher`),e(`web.movingParts.compare.columns.agentic`,`Agentic`)],rows:[[e(`web.movingParts.compare.sync.devicePresence.name`,`Device presence`),e(`web.movingParts.compare.sync.devicePresence.christopher`,`This PC only`),e(`web.movingParts.compare.sync.devicePresence.agentic`,`Status for permitted devices`)],[e(`web.movingParts.compare.sync.projectList.name`,`Floor list`),e(`web.movingParts.compare.sync.projectList.christopher`,`Local`),e(`web.movingParts.compare.sync.projectList.agentic`,`Shared directory of references`)],[e(`web.movingParts.compare.sync.chatHistory.name`,`Chat history`),e(`web.movingParts.compare.sync.chatHistory.christopher`,`Local, or local and synced`),e(`web.movingParts.compare.sync.chatHistory.agentic`,`Local, or local and synced`)],[e(`web.movingParts.compare.sync.botMemory.name`,`Bot memory`),e(`web.movingParts.compare.sync.botMemory.christopher`,`Local`),e(`web.movingParts.compare.sync.botMemory.agentic`,`On Drive, with a local copy`)],[e(`web.movingParts.compare.sync.documents.name`,`Documents`),e(`web.movingParts.compare.sync.documents.christopher`,`Local`),e(`web.movingParts.compare.sync.documents.agentic`,`Optional sync later`)],[e(`web.movingParts.compare.sync.attachments.name`,`Attachments`),e(`web.movingParts.compare.sync.attachments.christopher`,`Local`),e(`web.movingParts.compare.sync.attachments.agentic`,`Selected files only`)],[e(`web.movingParts.compare.sync.settings.name`,`Settings`),e(`web.movingParts.compare.sync.settings.christopher`,`Local`),e(`web.movingParts.compare.sync.settings.agentic`,`Optional sync later`)],[e(`web.movingParts.compare.sync.providerCredentials.name`,`Provider credentials`),e(`web.movingParts.compare.sync.providerCredentials.christopher`,`Never synced`),e(`web.movingParts.compare.sync.providerCredentials.agentic`,`Never synced`)]]})},{id:`projects`,title:e=>e(`web.movingParts.compare.projects.title`,`Floors and devices`),content:e=>({note:e(`web.movingParts.compare.projects.note`,`Both views open the same conversations. One floor can span devices and one device can run several floors.`),columns:[e(`web.movingParts.compare.columns.projectsView`,`Floors view`),e(`web.movingParts.compare.columns.devicesView`,`Devices view`)],rows:[[e(`web.movingParts.compare.projects.project1Chat1Device1.name`,`Floor 1 \u2192 Chat 1 \u00B7 Device 1`),e(`web.movingParts.compare.projects.project1Chat1Device1.devicesView`,`Device 1 \u2192 Floor 1 \u2192 Chat 1`)],[e(`web.movingParts.compare.projects.project1Chat2Device2.name`,`Floor 1 \u2192 Chat 2 \u00B7 Device 2`),e(`web.movingParts.compare.projects.project1Chat2Device2.devicesView`,`Device 2 \u2192 Floor 1 \u2192 Chat 2`)],[e(`web.movingParts.compare.projects.project2Chat3Device1.name`,`Floor 2 \u2192 Chat 3 \u00B7 Device 1`),e(`web.movingParts.compare.projects.project2Chat3Device1.devicesView`,`Device 1 \u2192 Floor 2 \u2192 Chat 3`)]]})},{id:`floors-crm`,title:e=>e(`web.movingParts.compare.floorsCrm.title`,`Floors and CRM Projects`),content:e=>({note:e(`web.movingParts.compare.floorsCrm.note`,`A Floor groups chats and the bots assigned to it in Orca. A CRM Project is a business record in SamCRM. They are two kinds of record with their own ids, and Orca never matches them by name.`),columns:[e(`web.movingParts.compare.floorsCrm.columns.question`,`Question`),e(`web.movingParts.compare.floorsCrm.columns.floor`,`Floor`),e(`web.movingParts.compare.floorsCrm.columns.crmProject`,`CRM Project`)],rows:[[e(`web.movingParts.compare.floorsCrm.what.name`,`What it is`),e(`web.movingParts.compare.floorsCrm.what.floor`,`Groups chats and assigned bots in Orca. Older versions call it a Project.`),e(`web.movingParts.compare.floorsCrm.what.crm`,`A business project in SamCRM, with tasks, files and members.`)],[e(`web.movingParts.compare.floorsCrm.stored.name`,`Where it is stored`),e(`web.movingParts.compare.floorsCrm.stored.floor`,`In the Orca profile on each computer, with its chats.`),e(`web.movingParts.compare.floorsCrm.stored.crm`,`In the CRM database, through the SamCRM backend.`)],[e(`web.movingParts.compare.floorsCrm.id.name`,`Id`),e(`web.movingParts.compare.floorsCrm.id.floor`,`Keeps its old Project id. Renaming creates no new id.`),e(`web.movingParts.compare.floorsCrm.id.crm`,`The CRM Project id, not changed.`)],[e(`web.movingParts.compare.floorsCrm.link.name`,`How they connect`),e(`web.movingParts.compare.floorsCrm.link.floor`,`Planned as a stored pair of ids. Today the CRM chat-name record carries only the Floor\u2019s name text.`),e(`web.movingParts.compare.floorsCrm.link.crm`,`The same pair, kept on the CRM side. No change to SamCRM is made by the rename.`)],[e(`web.movingParts.compare.floorsCrm.older.name`,`Older versions`),e(`web.movingParts.compare.floorsCrm.older.floor`,`Older Orca versions and phones still say Project. The Floor name is accepted next to it.`),e(`web.movingParts.compare.floorsCrm.older.crm`,`Not affected.`)]]})},{id:`bots`,title:e=>e(`web.movingParts.compare.bots.title`,`Bots across floors`),content:e=>({note:e(`web.movingParts.compare.bots.note`,`One template, two personal instances, three distinct floors and four links. Each person has their own conversation for Site B.`),columns:[e(`web.movingParts.compare.columns.template`,`Template`),e(`web.movingParts.compare.columns.crmUser`,`CRM user`),e(`web.movingParts.compare.columns.personalInstance`,`Personal instance`),e(`web.movingParts.compare.columns.linkedProjects`,`Linked floors`)],rows:[[e(`web.movingParts.compare.bots.asha.name`,`Feasibility Bot`),e(`web.movingParts.compare.bots.asha.crmUser`,`Asha`),e(`web.movingParts.compare.bots.asha.personalInstance`,`Asha\u2019s Feasibility Bot`),e(`web.movingParts.compare.bots.asha.linkedProjects`,`Site A, Site B`)],[e(`web.movingParts.compare.bots.ravi.name`,`Feasibility Bot`),e(`web.movingParts.compare.bots.ravi.crmUser`,`Ravi`),e(`web.movingParts.compare.bots.ravi.personalInstance`,`Ravi\u2019s Feasibility Bot`),e(`web.movingParts.compare.bots.ravi.linkedProjects`,`Site B, Site C`)]]})},{id:`bot-model`,title:e=>e(`web.movingParts.compare.botModel.title`,`Bot relationships`),content:e=>({note:e(`web.movingParts.compare.botModel.note`,`The proposed PostgreSQL model counts active instances, distinct projects and project links separately for each template.`),columns:[e(`web.movingParts.compare.columns.table`,`Table`),e(`web.movingParts.compare.columns.oneRecord`,`One record`),e(`web.movingParts.compare.columns.keyDetails`,`Key details`)],rows:[[`bot_templates`,e(`web.movingParts.compare.botModel.botTemplates.oneRecord`,`A reusable definition`),e(`web.movingParts.compare.botModel.botTemplates.keyDetails`,`Organization, creator, visibility and published version`)],[`bot_instances`,e(`web.movingParts.compare.botModel.botInstances.oneRecord`,`A personal installation`),e(`web.movingParts.compare.botModel.botInstances.keyDetails`,`CRM user, template and pinned version. Reopening reuses the active instance.`)],[`bot_projects`,e(`web.movingParts.compare.botModel.botProjects.oneRecord`,`A project link`),e(`web.movingParts.compare.botModel.botProjects.keyDetails`,`Instance, project, memory reference and creator of the link. One active link per pair.`)]]})},{id:`sessions`,title:e=>e(`web.movingParts.compare.sessions.title`,`Versions and sessions`),content:e=>({note:e(`web.movingParts.compare.sessions.note`,`The proposed records link a chat to its runs. Drive segments apply only to synced chats.`),columns:[e(`web.movingParts.compare.columns.table`,`Table`),e(`web.movingParts.compare.columns.purpose`,`Purpose`)],rows:[[`bot_template_versions`,e(`web.movingParts.compare.sessions.botTemplateVersions.purpose`,`Keep each published revision of instructions, capabilities and defaults.`)],[`agent_sessions`,e(`web.movingParts.compare.sessions.agentSessions.purpose`,`Identify one conversation and its owner, project and bot instance.`)],[`agent_runs`,e(`web.movingParts.compare.sessions.agentRuns.purpose`,`Link each Claude or Codex run and its native session to the conversation.`)],[`session_segments`,e(`web.movingParts.compare.sessions.sessionSegments.purpose`,`Track optional ordered JSONL batches, file references and checksums without duplicating history.`)]]})}],yt=[{label:e=>e(`web.movingParts.groupNetwork`,`Networking`),topics:[..._t,...gt]},{label:e=>e(`web.movingParts.groupAccess`,`Files and access`),topics:mt},{label:e=>e(`web.movingParts.groupArchitecture`,`Architecture`),topics:ht},{label:e=>e(`web.movingParts.groupProjects`,`Floors and data`),topics:vt}],bt=yt.flatMap(e=>e.topics),xt=[3,`storage`,4],St=[`main`,1,2,3,4,5,6,7,8,9,10],Ct=[`main`,...bt];function wt(e){let t=typeof e==`object`?Ct:e===`storage`?xt:St,n=t.indexOf(e);return{index:n,previous:t[n-1],next:t[n+1]}}function Tt(){let e=new URLSearchParams(window.location.search),t=e.get(`step`);if(t===`storage`)return`storage`;let n=e.get(`compare`);return St.find(e=>String(e)===t)??bt.find(e=>e.id===n)??`main`}function Et(e){let t=new URL(window.location.href);return typeof e==`number`||e===`storage`?(t.searchParams.delete(`compare`),t.searchParams.set(`step`,String(e))):typeof e==`object`?(t.searchParams.delete(`step`),t.searchParams.set(`compare`,e.id)):(t.searchParams.delete(`step`),t.searchParams.delete(`compare`)),`${t.pathname}${t.search}${t.hash}`}function Dt(e){let t=(0,Q.c)(54),{section:n,shortTitles:r,selectedLinkRef:i,selectSection:a,closeOnEscape:o,isDesktop:c}=e,l=s(),u;t[0]===l?u=t[1]:(u=l(`web.movingParts.agenticMode`,`Agentic mode`),t[0]=l,t[1]=u);let d=u,f;t[2]===l?f=t[3]:(f=l(`web.movingParts.steps`,`Steps`),t[2]=l,t[3]=f);let p;t[4]!==d||t[5]!==o||t[6]!==c||t[7]!==n||t[8]!==a||t[9]!==i||t[10]!==r||t[11]!==l?(p=St.map(e=>{let t=e===n;return(0,$.jsxs)(`li`,{children:[e===8&&(0,$.jsx)(`p`,{className:`mt-2 border-t border-border px-3 pt-3 pb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase`,children:d}),(0,$.jsxs)(`a`,{ref:t?i:void 0,href:Et(e),"aria-current":t?e===`main`?`page`:`step`:void 0,"data-current":t?`true`:void 0,onClick:t=>a(t,e,!c),onKeyDown:o,className:`flex flex-col gap-0.5 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2 data-[current=true]:bg-accent data-[current=true]:text-accent-foreground`,children:[e!==`main`&&(0,$.jsx)(`span`,{className:`text-xs text-muted-foreground`,children:l(`web.movingParts.walkthroughStep`,`Step {{number}}`,{number:e})}),r[e]]})]},e)}),t[4]=d,t[5]=o,t[6]=c,t[7]=n,t[8]=a,t[9]=i,t[10]=r,t[11]=l,t[12]=p):p=t[12];let m;t[13]===p?m=t[14]:(m=(0,$.jsx)(`ol`,{className:`space-y-1`,children:p}),t[13]=p,t[14]=m);let h;t[15]!==f||t[16]!==m?(h=(0,$.jsx)(`nav`,{"aria-label":f,children:m}),t[15]=f,t[16]=m,t[17]=h):h=t[17];let g;t[18]===l?g=t[19]:(g=l(`web.movingParts.christopherMode`,`Christopher mode`),t[18]=l,t[19]=g);let _;t[20]===l?_=t[21]:(_=l(`web.movingParts.christopherMode`,`Christopher mode`),t[20]=l,t[21]=_);let v;t[22]===_?v=t[23]:(v=(0,$.jsx)(`p`,{className:`px-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase`,children:_}),t[22]=_,t[23]=v);let y=n===`storage`?i:void 0,b;t[24]===Symbol.for(`react.memo_cache_sentinel`)?(b=Et(`storage`),t[24]=b):b=t[24];let x=n===`storage`?`page`:void 0,S=n===`storage`?`true`:void 0,C;t[25]!==c||t[26]!==a?(C=e=>a(e,`storage`,!c),t[25]=c,t[26]=a,t[27]=C):C=t[27];let w;t[28]===Symbol.for(`react.memo_cache_sentinel`)?(w=(0,$.jsx)(O,{className:`size-4`,"aria-hidden":!0}),t[28]=w):w=t[28];let T;t[29]===l?T=t[30]:(T=l(`web.storage.title`,`Storage`),t[29]=l,t[30]=T);let E;t[31]!==o||t[32]!==x||t[33]!==S||t[34]!==C||t[35]!==T||t[36]!==y?(E=(0,$.jsxs)(`a`,{ref:y,href:b,"aria-current":x,"data-current":S,onClick:C,onKeyDown:o,className:`flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring data-[current=true]:bg-accent data-[current=true]:font-medium`,children:[w,T]}),t[31]=o,t[32]=x,t[33]=S,t[34]=C,t[35]=T,t[36]=y,t[37]=E):E=t[37];let D;t[38]!==E||t[39]!==g||t[40]!==v?(D=(0,$.jsxs)(`nav`,{"aria-label":g,className:`mt-3 space-y-1 border-t border-border pt-3`,children:[v,E]}),t[38]=E,t[39]=g,t[40]=v,t[41]=D):D=t[41];let k;t[42]!==d||t[43]!==o||t[44]!==c||t[45]!==n||t[46]!==a||t[47]!==i||t[48]!==l?(k=(n===`main`||typeof n==`object`)&&(0,$.jsxs)(`nav`,{"aria-label":d,className:`mt-3 space-y-3 border-t border-border pt-3`,children:[(0,$.jsx)(`p`,{className:`px-3 text-sm font-semibold`,children:d}),yt.map(e=>(0,$.jsxs)(`div`,{className:`space-y-1`,children:[(0,$.jsx)(`h3`,{className:`px-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase`,children:e.label(l)}),(0,$.jsx)(`ul`,{className:`space-y-1`,children:e.topics.map(e=>(0,$.jsx)(`li`,{children:(0,$.jsx)(`a`,{ref:n===e?i:void 0,href:Et(e),"aria-current":n===e?`page`:void 0,"data-current":n===e?`true`:void 0,onClick:t=>a(t,e,!c),onKeyDown:o,className:`block rounded-md px-3 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2 data-[current=true]:bg-accent data-[current=true]:font-medium data-[current=true]:text-accent-foreground`,children:e.title(l)})},e.id))})]},e.topics[0].id))]}),t[42]=d,t[43]=o,t[44]=c,t[45]=n,t[46]=a,t[47]=i,t[48]=l,t[49]=k):k=t[49];let A;return t[50]!==D||t[51]!==k||t[52]!==h?(A=(0,$.jsxs)($.Fragment,{children:[h,D,k]}),t[50]=D,t[51]=k,t[52]=h,t[53]=A):A=t[53],A}function Ot(e){let t=(0,Q.c)(24),{topic:n,headingId:r}=e,i=s(),a,o,c,l,u,d,f;if(t[0]!==r||t[1]!==i||t[2]!==n){let{note:e,columns:s,rows:p}=n.content(i);f=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed text-muted-foreground`,children:e}),d=`@container overflow-hidden rounded-xl border border-border bg-card text-card-foreground`,c=r,l=`w-full table-fixed text-left text-sm leading-snug wrap-anywhere @max-[34rem]:block`,u=(0,$.jsx)(`thead`,{className:`border-b border-border bg-muted @max-[34rem]:sr-only`,children:(0,$.jsx)(`tr`,{children:s.map(kt)})}),a=`divide-y divide-border @max-[34rem]:block`,o=p.map(e=>{let[t,...n]=e;return(0,$.jsxs)(`tr`,{className:`@max-[34rem]:block @max-[34rem]:pb-2`,children:[(0,$.jsx)(`th`,{scope:`row`,className:`px-4 py-3 align-top font-medium @max-[34rem]:block @max-[34rem]:bg-muted @max-[34rem]:py-2`,children:t}),n.map((e,t)=>(0,$.jsxs)(`td`,{className:`px-4 py-3 align-top @max-[34rem]:grid @max-[34rem]:grid-cols-[34%_1fr] @max-[34rem]:gap-3 @max-[34rem]:pt-2 @max-[34rem]:pb-0`,children:[(0,$.jsx)(`span`,{"aria-hidden":!0,className:`hidden text-xs font-medium text-muted-foreground @max-[34rem]:block`,children:s[t+1]}),e]},s[t+1]))]},t+n[0])}),t[0]=r,t[1]=i,t[2]=n,t[3]=a,t[4]=o,t[5]=c,t[6]=l,t[7]=u,t[8]=d,t[9]=f}else a=t[3],o=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=t[9];let p;t[10]!==a||t[11]!==o?(p=(0,$.jsx)(`tbody`,{className:a,children:o}),t[10]=a,t[11]=o,t[12]=p):p=t[12];let m;t[13]!==c||t[14]!==l||t[15]!==u||t[16]!==p?(m=(0,$.jsxs)(`table`,{"aria-labelledby":c,className:l,children:[u,p]}),t[13]=c,t[14]=l,t[15]=u,t[16]=p,t[17]=m):m=t[17];let h;t[18]!==d||t[19]!==m?(h=(0,$.jsx)(`div`,{className:d,children:m}),t[18]=d,t[19]=m,t[20]=h):h=t[20];let g;return t[21]!==h||t[22]!==f?(g=(0,$.jsxs)($.Fragment,{children:[f,h]}),t[21]=h,t[22]=f,t[23]=g):g=t[23],g}function kt(e){return(0,$.jsx)(`th`,{scope:`col`,className:`px-4 py-3 font-semibold`,children:e},e)}function At(e){let t=(0,Q.c)(11),{icon:n,title:r,highlighted:i}=e,a=s(),o;t[0]===n?o=t[1]:(o=(0,$.jsx)(`span`,{"aria-hidden":!0,children:n}),t[0]=n,t[1]=o);let c;t[2]!==o||t[3]!==r?(c=(0,$.jsxs)(`h3`,{className:`flex min-w-0 items-center gap-2 text-left text-sm font-semibold`,children:[o,r]}),t[2]=o,t[3]=r,t[4]=c):c=t[4];let l;t[5]!==i||t[6]!==a?(l=i&&(0,$.jsx)(`p`,{className:`shrink-0 rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground`,children:a(`web.movingParts.addedLayer`,`Added`)}),t[5]=i,t[6]=a,t[7]=l):l=t[7];let u;return t[8]!==c||t[9]!==l?(u=(0,$.jsxs)(`header`,{className:`flex items-center justify-between gap-2`,children:[c,l]}),t[8]=c,t[9]=l,t[10]=u):u=t[10],u}function jt(e){let t=(0,Q.c)(6),{label:n}=e,r;t[0]===Symbol.for(`react.memo_cache_sentinel`)?(r=(0,$.jsx)(`div`,{"aria-hidden":!0,className:`h-3 w-0 border-l border-muted-foreground/60`}),t[0]=r):r=t[0];let i;t[1]===n?i=t[2]:(i=(0,$.jsx)(`p`,{className:`px-2 text-xs text-muted-foreground`,children:n}),t[1]=n,t[2]=i);let a;t[3]===Symbol.for(`react.memo_cache_sentinel`)?(a=(0,$.jsx)(`div`,{"aria-hidden":!0,className:`h-3 w-0 border-l border-muted-foreground/60`}),t[3]=a):a=t[3];let o;return t[4]===i?o=t[5]:(o=(0,$.jsxs)(`div`,{className:`flex flex-col items-center text-center`,children:[r,i,a]}),t[4]=i,t[5]=o),o}function Mt(e){let t=(0,Q.c)(18),{name:n,icon:i,title:a,status:o,highlighted:s,items:c}=e,l=s&&`border-muted-foreground/60`,u;t[0]===l?u=t[1]:(u=r(`rounded-xl border border-border bg-card px-3 py-3 text-card-foreground sm:px-6`,l),t[0]=l,t[1]=u);let d;t[2]!==s||t[3]!==i||t[4]!==a?(d=(0,$.jsx)(At,{icon:i,title:a,highlighted:s}),t[2]=s,t[3]=i,t[4]=a,t[5]=d):d=t[5];let f;t[6]===o?f=t[7]:(f=(0,$.jsx)(`p`,{className:`mt-1 text-left text-xs text-muted-foreground`,children:o}),t[6]=o,t[7]=f);let p;t[8]===c?p=t[9]:(p=c.map(Nt),t[8]=c,t[9]=p);let m;t[10]===p?m=t[11]:(m=(0,$.jsx)(`ul`,{className:`mt-3 grid grid-cols-2 gap-2`,children:p}),t[10]=p,t[11]=m);let h;return t[12]!==n||t[13]!==u||t[14]!==d||t[15]!==f||t[16]!==m?(h=(0,$.jsxs)(`div`,{"data-diagram-node":n,className:u,children:[d,f,m]}),t[12]=n,t[13]=u,t[14]=d,t[15]=f,t[16]=m,t[17]=h):h=t[17],h}function Nt(e){return(0,$.jsxs)(`li`,{className:`flex min-w-0 items-center gap-2 rounded-md bg-muted px-2 py-2 text-left text-xs`,children:[(0,$.jsx)(`span`,{"aria-hidden":!0,className:`shrink-0`,children:e.icon}),(0,$.jsxs)(`span`,{className:`min-w-0`,children:[(0,$.jsx)(`span`,{className:`block font-medium`,children:e.title}),e.detail&&(0,$.jsx)(`span`,{className:`block text-muted-foreground`,children:e.detail})]})]},e.title)}function Pt(e){let t=(0,Q.c)(68),{step:n}=e,r=s(),i;t[0]===r?i=t[1]:(i=r(`web.movingParts.plannedStatus`,`Planned`),t[0]=r,t[1]=i);let a=i,o;t[2]===r?o=t[3]:(o=r(`web.movingParts.compare.presence.orcaRunning.name`,`Orca running`),t[2]=r,t[3]=o);let c=o,l;t[4]===Symbol.for(`react.memo_cache_sentinel`)?(l=(0,$.jsx)(N,{className:`size-4`}),t[4]=l):l=t[4];let u=l,d;t[5]===r?d=t[6]:(d=r(`web.movingParts.chatNames`,`Chat and workspace names`),t[5]=r,t[6]=d);let f;t[7]===d?f=t[8]:(f=(0,$.jsx)(jt,{label:d}),t[7]=d,t[8]=f);let p;t[9]===Symbol.for(`react.memo_cache_sentinel`)?(p=(0,$.jsx)(w,{className:`size-4`}),t[9]=p):p=t[9];let h;t[10]===r?h=t[11]:(h=r(`web.movingParts.database`,`Database`),t[10]=r,t[11]=h);let g;t[12]===r?g=t[13]:(g=r(`web.movingParts.namesStatus`,`Names only. Backend live; two-computer check pending.`),t[12]=r,t[13]=g);let _=n===5,v;t[14]===Symbol.for(`react.memo_cache_sentinel`)?(v=(0,$.jsx)(E,{className:`size-4`}),t[14]=v):v=t[14];let y;t[15]===r?y=t[16]:(y=r(`web.movingParts.chatName`,`Chat name`),t[15]=r,t[16]=y);let b;t[17]===y?b=t[18]:(b={icon:v,title:y},t[17]=y,t[18]=b);let x;t[19]===Symbol.for(`react.memo_cache_sentinel`)?(x=(0,$.jsx)(m,{className:`size-4`}),t[19]=x):x=t[19];let S;t[20]===r?S=t[21]:(S=r(`web.movingParts.workspaceName`,`Workspace name`),t[20]=r,t[21]=S);let C;t[22]===S?C=t[23]:(C={icon:x,title:S},t[22]=S,t[23]=C);let T;t[24]===Symbol.for(`react.memo_cache_sentinel`)?(T=(0,$.jsx)(k,{className:`size-4`}),t[24]=T):T=t[24];let j;t[25]===r?j=t[26]:(j=r(`web.movingParts.devicesUnderName`,`Devices under your name`),t[25]=r,t[26]=j);let M;t[27]===r?M=t[28]:(M=r(`web.movingParts.devicesUnderNameDetail`,`To be executed. No online or offline.`),t[27]=r,t[28]=M);let P;t[29]!==j||t[30]!==M?(P={icon:T,title:j,detail:M},t[29]=j,t[30]=M,t[31]=P):P=t[31];let F;t[32]!==b||t[33]!==C||t[34]!==P?(F=[b,C,P],t[32]=b,t[33]=C,t[34]=P,t[35]=F):F=t[35];let I;t[36]!==F||t[37]!==h||t[38]!==g||t[39]!==_?(I=(0,$.jsx)(Mt,{name:`names-database`,icon:p,title:h,status:g,highlighted:_,items:F}),t[36]=F,t[37]=h,t[38]=g,t[39]=_,t[40]=I):I=t[40];let L;t[41]!==a||t[42]!==n||t[43]!==r?(L=n>=6&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:r(`web.movingParts.syncedChats`,`Synced chats`)}),(0,$.jsx)(Mt,{name:`object-storage`,icon:(0,$.jsx)(O,{className:`size-4`}),title:r(`web.movingParts.driveStorage`,`Object storage (Google Drive)`),status:a,highlighted:n===6,items:[{icon:(0,$.jsx)(O,{className:`size-4`}),title:r(`web.movingParts.localAndSynced`,`Local and synced`),detail:r(`web.movingParts.alsoOnDrive`,`Also on Drive`)},{icon:(0,$.jsx)(ye,{className:`size-4`}),title:r(`web.movingParts.localOnly`,`Local only`),detail:r(`web.movingParts.thisComputerOnly`,`This computer only`)}]})]}),t[41]=a,t[42]=n,t[43]=r,t[44]=L):L=t[44];let R;t[45]!==a||t[46]!==n||t[47]!==r?(R=n>=7&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:r(`web.movingParts.syncedJsonl`,`Synced JSONL file`)}),(0,$.jsx)(Mt,{name:`fork-chat`,icon:(0,$.jsx)(D,{className:`size-4`}),title:r(`web.movingParts.forkShort`,`Fork a chat`),status:a,highlighted:n===7,items:[{icon:(0,$.jsx)(E,{className:`size-4`}),title:r(`web.movingParts.anyonesChat`,`Anyone\u2019s chat`),detail:r(`web.movingParts.syncedOnDrive`,`Synced on Drive`)},{icon:(0,$.jsx)(D,{className:`size-4`}),title:r(`web.movingParts.yourFork`,`Your fork`),detail:r(`web.movingParts.separateCopy`,`A separate copy`)}]})]}),t[45]=a,t[46]=n,t[47]=r,t[48]=R):R=t[48];let z;t[49]!==c||t[50]!==n||t[51]!==r?(z=n>=8&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:r(`web.movingParts.agenticMode`,`Agentic mode`)}),(0,$.jsx)(Mt,{name:`signed-in-computers`,icon:(0,$.jsx)(k,{className:`size-4`}),title:r(`web.movingParts.yourComputers`,`Your computers`),status:r(`web.movingParts.sameUserPlanned`,`Same signed-in user. Planned.`),highlighted:n===8,items:[{icon:u,title:r(`web.movingParts.thisComputer`,`This computer`),detail:c},{icon:u,title:r(`web.movingParts.differentMachine`,`A different machine`),detail:c}]})]}),t[49]=c,t[50]=n,t[51]=r,t[52]=z):z=t[52];let B;t[53]!==a||t[54]!==n||t[55]!==r?(B=n>=9&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:r(`web.movingParts.continueShort`,`Continue a chat`)}),(0,$.jsx)(Mt,{name:`continue-chat`,icon:(0,$.jsx)(E,{className:`size-4`}),title:r(`web.movingParts.oneChat`,`One chat, two computers`),status:a,highlighted:n===9,items:[{icon:u,title:r(`web.movingParts.originalComputer`,`Original computer`),detail:r(`web.movingParts.chatRunsHere`,`The chat runs here`)},{icon:u,title:r(`web.movingParts.differentMachine`,`A different machine`),detail:r(`web.movingParts.continueHere`,`You continue it here`)}]})]}),t[53]=a,t[54]=n,t[55]=r,t[56]=B):B=t[56];let V;t[57]!==n||t[58]!==r?(V=n>=10&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:r(`web.movingParts.skillsIntoChats`,`Skills into chats`)}),(0,$.jsx)(Mt,{name:`bots`,icon:(0,$.jsx)(A,{className:`size-4`}),title:r(`web.movingParts.botsShort`,`Bots and skills`),status:r(`web.movingParts.botsStatus`,`Storage decided, not built.`),highlighted:n===10,items:[{icon:(0,$.jsx)(w,{className:`size-4`}),title:r(`web.movingParts.database`,`Database`),detail:r(`web.movingParts.botRecords`,`Bot records`)},{icon:(0,$.jsx)(O,{className:`size-4`}),title:r(`settings.drive.google`,`Google Drive`),detail:r(`web.movingParts.skillFiles`,`Skill, memory and attachment files`)},{icon:(0,$.jsx)(ye,{className:`size-4`}),title:r(`web.movingParts.botLocalFiles`,`Local copy`),detail:r(`web.movingParts.botLocalFilesDetail`,`Used if Drive is down`)}]})]}),t[57]=n,t[58]=r,t[59]=V):V=t[59];let H;return t[60]!==I||t[61]!==L||t[62]!==R||t[63]!==z||t[64]!==B||t[65]!==V||t[66]!==f?(H=(0,$.jsxs)($.Fragment,{children:[f,I,L,R,z,B,V]}),t[60]=I,t[61]=L,t[62]=R,t[63]=z,t[64]=B,t[65]=V,t[66]=f,t[67]=H):H=t[67],H}function Ft(e){let t=(0,Q.c)(25),{icon:n,client:r,clientRole:i,subscription:a,signIn:o}=e,s;t[0]===Symbol.for(`react.memo_cache_sentinel`)?(s=(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-3 border-l border-muted-foreground/60 sm:h-4`}),t[0]=s):s=t[0];let c;t[1]===n?c=t[2]:(c=(0,$.jsx)(`span`,{"aria-hidden":!0,children:n}),t[1]=n,t[2]=c);let l;t[3]===r?l=t[4]:(l=(0,$.jsx)(`h3`,{className:`text-sm font-semibold`,children:r}),t[3]=r,t[4]=l);let u;t[5]===i?u=t[6]:(u=(0,$.jsx)(`p`,{className:`text-xs text-muted-foreground`,children:i}),t[5]=i,t[6]=u);let d;t[7]!==l||t[8]!==u?(d=(0,$.jsxs)(`div`,{children:[l,u]}),t[7]=l,t[8]=u,t[9]=d):d=t[9];let f;t[10]!==c||t[11]!==d?(f=(0,$.jsxs)(`div`,{className:`flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-2 py-2.5 text-left text-card-foreground shadow-xs sm:gap-3 sm:py-4`,children:[c,d]}),t[10]=c,t[11]=d,t[12]=f):f=t[12];let p;t[13]===Symbol.for(`react.memo_cache_sentinel`)?(p=(0,$.jsx)(be,{"aria-hidden":!0,className:`mx-auto my-1 size-4 text-muted-foreground`}),t[13]=p):p=t[13];let m;t[14]===Symbol.for(`react.memo_cache_sentinel`)?(m=(0,$.jsx)(xe,{"aria-hidden":!0,className:`size-4 text-muted-foreground`}),t[14]=m):m=t[14];let h;t[15]===a?h=t[16]:(h=(0,$.jsx)(`p`,{className:`text-xs leading-tight font-medium sm:text-sm`,children:a}),t[15]=a,t[16]=h);let g;t[17]===o?g=t[18]:(g=(0,$.jsx)(`p`,{className:`text-xs leading-tight text-muted-foreground`,children:o}),t[17]=o,t[18]=g);let _;t[19]!==g||t[20]!==h?(_=(0,$.jsxs)(`div`,{className:`flex flex-col items-center justify-center gap-1 rounded-xl border border-border bg-muted px-2 py-2.5 sm:py-4`,children:[m,h,g]}),t[19]=g,t[20]=h,t[21]=_):_=t[21];let v;return t[22]!==_||t[23]!==f?(v=(0,$.jsxs)(`div`,{className:`row-span-4 grid min-w-0 grid-rows-subgrid px-1.5 sm:px-3`,children:[s,f,p,_]}),t[22]=_,t[23]=f,t[24]=v):v=t[24],v}function It(e){let t=(0,Q.c)(88),{children:n}=e,r=s(),a;t[0]===r?a=t[1]:(a=r(`web.movingParts.client`,`Client`),t[0]=r,t[1]=a);let o=a,c;t[2]===r?c=t[3]:(c=r(`web.movingParts.manualSignIn`,`Manual email sign-in`),t[2]=r,t[3]=c);let l=c,u;t[4]===r?u=t[5]:(u=r(`web.movingParts.localPcDiagram`,`Local PC diagram`),t[4]=r,t[5]=u);let d;t[6]===r?d=t[7]:(d=r(`web.movingParts.localPc`,`Local PC`),t[6]=r,t[7]=d);let f;t[8]===d?f=t[9]:(f=(0,$.jsx)(`h3`,{className:`border-b border-border px-3 py-2 text-left text-sm font-semibold sm:px-6`,children:d}),t[8]=d,t[9]=f);let p;t[10]===Symbol.for(`react.memo_cache_sentinel`)?(p=(0,$.jsx)(me,{className:`size-6 shrink-0`}),t[10]=p):p=t[10];let m;t[11]===r?m=t[12]:(m=r(`web.movingParts.orcaApp`,`Orca app`),t[11]=r,t[12]=m);let h;t[13]===m?h=t[14]:(h=(0,$.jsxs)(`p`,{className:`flex items-center gap-2 text-base font-semibold`,children:[p,m]}),t[13]=m,t[14]=h);let g;t[15]===r?g=t[16]:(g=r(`web.movingParts.dev`,`Dev`),t[15]=r,t[16]=g);let _;t[17]===g?_=t[18]:(_=(0,$.jsx)(`li`,{className:`pr-2 sm:pr-3`,children:g}),t[17]=g,t[18]=_);let v;t[19]===r?v=t[20]:(v=r(`web.movingParts.build`,`Build`),t[19]=r,t[20]=v);let y;t[21]===v?y=t[22]:(y=(0,$.jsx)(`li`,{className:`pl-2 sm:pl-3`,children:v}),t[21]=v,t[22]=y);let b;t[23]!==_||t[24]!==y?(b=(0,$.jsxs)(`ul`,{className:`flex divide-x divide-border text-sm font-medium`,children:[_,y]}),t[23]=_,t[24]=y,t[25]=b):b=t[25];let x;t[26]!==b||t[27]!==h?(x=(0,$.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4 sm:py-3`,children:[h,b]}),t[26]=b,t[27]=h,t[28]=x):x=t[28];let S;t[29]===Symbol.for(`react.memo_cache_sentinel`)?(S=(0,$.jsx)(i,{"aria-hidden":!0,className:`size-4 shrink-0 text-muted-foreground`}),t[29]=S):S=t[29];let C;t[30]===r?C=t[31]:(C=r(`web.movingParts.updateButton`,`Update button`),t[30]=r,t[31]=C);let w;t[32]===C?w=t[33]:(w=(0,$.jsx)(`p`,{className:`text-xs font-medium`,children:C}),t[32]=C,t[33]=w);let T;t[34]===r?T=t[35]:(T=r(`web.movingParts.updateEffect`,`Updates the installed Orca app`),t[34]=r,t[35]=T);let D;t[36]===T?D=t[37]:(D=(0,$.jsx)(`p`,{className:`text-xs text-muted-foreground`,children:T}),t[36]=T,t[37]=D);let O;t[38]!==w||t[39]!==D?(O=(0,$.jsxs)(`div`,{className:`flex items-center gap-2.5 border-t border-border px-3 py-2.5 text-left sm:px-4 sm:py-3`,children:[S,(0,$.jsxs)(`div`,{children:[w,D]})]}),t[38]=w,t[39]=D,t[40]=O):O=t[40];let k;t[41]!==x||t[42]!==O?(k=(0,$.jsxs)(`div`,{className:`mx-auto max-w-xs rounded-xl border border-border bg-muted`,children:[x,O]}),t[41]=x,t[42]=O,t[43]=k):k=t[43];let A;t[44]===n?A=t[45]:(A=n&&(0,$.jsx)(`div`,{"aria-hidden":!0,className:`absolute top-2 bottom-6 left-0 w-1/2 border-t border-l border-muted-foreground/60`}),t[44]=n,t[45]=A);let j;t[46]===Symbol.for(`react.memo_cache_sentinel`)?(j=(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-3 w-0 border-l border-muted-foreground/60 sm:h-4`}),t[46]=j):j=t[46];let M;t[47]===Symbol.for(`react.memo_cache_sentinel`)?(M=(0,$.jsx)(E,{"aria-hidden":!0,className:`size-4 text-muted-foreground`}),t[47]=M):M=t[47];let N;t[48]===r?N=t[49]:(N=r(`web.movingParts.localChats`,`Local chat sessions`),t[48]=r,t[49]=N);let P;t[50]===N?P=t[51]:(P=(0,$.jsxs)(`p`,{className:`flex items-center justify-center gap-2 text-sm font-medium`,children:[M,N]}),t[50]=N,t[51]=P);let F;t[52]===Symbol.for(`react.memo_cache_sentinel`)?(F=(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-3 w-1/2 border-b border-muted-foreground/60 before:mx-auto before:block before:h-full before:w-0 before:border-l before:border-muted-foreground/60 sm:h-4`}),t[52]=F):F=t[52];let I;t[53]===Symbol.for(`react.memo_cache_sentinel`)?(I=(0,$.jsx)(z,{size:20}),t[53]=I):I=t[53];let L;t[54]===r?L=t[55]:(L=r(`web.movingParts.codex`,`Codex`),t[54]=r,t[55]=L);let R;t[56]===r?R=t[57]:(R=r(`web.movingParts.codexSubscription`,`Codex subscription`),t[56]=r,t[57]=R);let B;t[58]!==o||t[59]!==l||t[60]!==L||t[61]!==R?(B=(0,$.jsx)(Ft,{icon:I,client:L,clientRole:o,subscription:R,signIn:l}),t[58]=o,t[59]=l,t[60]=L,t[61]=R,t[62]=B):B=t[62];let V;t[63]===Symbol.for(`react.memo_cache_sentinel`)?(V=(0,$.jsx)(K,{size:20}),t[63]=V):V=t[63];let H;t[64]===r?H=t[65]:(H=r(`web.movingParts.claude`,`Claude`),t[64]=r,t[65]=H);let U;t[66]===r?U=t[67]:(U=r(`web.movingParts.claudeSubscription`,`Claude subscription`),t[66]=r,t[67]=U);let W;t[68]!==o||t[69]!==l||t[70]!==H||t[71]!==U?(W=(0,$.jsx)(Ft,{icon:V,client:H,clientRole:o,subscription:U,signIn:l}),t[68]=o,t[69]=l,t[70]=H,t[71]=U,t[72]=W):W=t[72];let G;t[73]!==B||t[74]!==W?(G=(0,$.jsxs)(`div`,{className:`grid grid-cols-2`,children:[B,W]}),t[73]=B,t[74]=W,t[75]=G):G=t[75];let q;t[76]!==n||t[77]!==A||t[78]!==P||t[79]!==G?(q=(0,$.jsxs)(`div`,{className:`relative`,children:[A,j,P,F,G,n]}),t[76]=n,t[77]=A,t[78]=P,t[79]=G,t[80]=q):q=t[80];let J;t[81]!==k||t[82]!==q?(J=(0,$.jsxs)(`div`,{className:`mx-auto max-w-lg px-2 py-3 text-center sm:px-6 sm:py-6`,children:[k,q]}),t[81]=k,t[82]=q,t[83]=J):J=t[83];let ee;return t[84]!==u||t[85]!==J||t[86]!==f?(ee=(0,$.jsxs)(`section`,{"data-diagram-node":`local-pc`,"aria-label":u,className:`rounded-xl border border-border bg-card text-card-foreground`,children:[f,J]}),t[84]=u,t[85]=J,t[86]=f,t[87]=ee):ee=t[87],ee}function Lt(e){let t=(0,Q.c)(99),{highlighted:n}=e,i=s(),a=(0,Z.useId)(),o;t[0]===i?o=t[1]:(o=i(`web.movingParts.storageChats`,`Chats`),t[0]=i,t[1]=o);let c;t[2]===i?c=t[3]:(c=i(`web.movingParts.storageBots`,`Bots and memory`),t[2]=i,t[3]=c);let l;t[4]===i?l=t[5]:(l=i(`web.movingParts.storageAttachments`,`Attachments`),t[4]=i,t[5]=l);let u;t[6]===i?u=t[7]:(u=i(`web.movingParts.storageSettings`,`Settings`),t[6]=i,t[7]=u);let d;t[8]===i?d=t[9]:(d=i(`web.movingParts.storageTerminalHistory`,`Terminal history`),t[8]=i,t[9]=d);let f;t[10]!==o||t[11]!==c||t[12]!==l||t[13]!==u||t[14]!==d?(f=[o,c,l,u,d],t[10]=o,t[11]=c,t[12]=l,t[13]=u,t[14]=d,t[15]=f):f=t[15];let p=f,m=n&&`border-muted-foreground/60`,h;t[16]===m?h=t[17]:(h=r(`rounded-xl border border-border bg-card text-card-foreground`,m),t[16]=m,t[17]=h);let g;t[18]===i?g=t[19]:(g=i(`web.movingParts.storageTitle`,`Centralized Storage`),t[18]=i,t[19]=g);let _;t[20]!==a||t[21]!==g?(_=(0,$.jsx)(`h3`,{id:a,className:`text-base font-semibold`,children:g}),t[20]=a,t[21]=g,t[22]=_):_=t[22];let v;t[23]===i?v=t[24]:(v=i(`web.movingParts.storageProposed`,`Proposed`),t[23]=i,t[24]=v);let y;t[25]===v?y=t[26]:(y=(0,$.jsx)(`p`,{className:`text-muted-foreground`,children:v}),t[25]=v,t[26]=y);let b;t[27]!==n||t[28]!==i?(b=n&&(0,$.jsx)(`p`,{className:`rounded-md bg-accent px-2 py-1 font-medium text-accent-foreground`,children:i(`web.movingParts.addedLayer`,`Added`)}),t[27]=n,t[28]=i,t[29]=b):b=t[29];let x;t[30]!==y||t[31]!==b?(x=(0,$.jsxs)(`div`,{className:`flex items-center gap-2 text-xs`,children:[y,b]}),t[30]=y,t[31]=b,t[32]=x):x=t[32];let S;t[33]!==_||t[34]!==x?(S=(0,$.jsxs)(`figcaption`,{className:`flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border px-4 py-3 sm:px-6`,children:[_,x]}),t[33]=_,t[34]=x,t[35]=S):S=t[35];let C;t[36]===Symbol.for(`react.memo_cache_sentinel`)?(C=(0,$.jsx)(O,{"aria-hidden":!0,className:`size-4`}),t[36]=C):C=t[36];let w;t[37]===i?w=t[38]:(w=i(`settings.drive.google`,`Google Drive`),t[37]=i,t[38]=w);let T;t[39]===w?T=t[40]:(T=(0,$.jsxs)(`h4`,{className:`flex items-center gap-2 text-sm font-semibold`,children:[C,w]}),t[39]=w,t[40]=T);let E;t[41]===i?E=t[42]:(E=i(`web.storage.manualDiagram`,`Manual file access. Chat sync comes in Step 6.`),t[41]=i,t[42]=E);let D;t[43]===E?D=t[44]:(D=(0,$.jsx)(`p`,{className:`mt-1 text-xs text-muted-foreground`,children:E}),t[43]=E,t[44]=D);let k;t[45]!==T||t[46]!==D?(k=(0,$.jsxs)(`div`,{className:`mb-3 rounded-lg border border-border p-3 sm:p-4`,children:[T,D]}),t[45]=T,t[46]=D,t[47]=k):k=t[47];let A;t[48]===Symbol.for(`react.memo_cache_sentinel`)?(A=(0,$.jsx)(Se,{"aria-hidden":!0,className:`size-4 shrink-0`}),t[48]=A):A=t[48];let j;t[49]===i?j=t[50]:(j=i(`web.movingParts.storageFolder`,`Orca Data`),t[49]=i,t[50]=j);let N;t[51]===j?N=t[52]:(N=(0,$.jsxs)(`h4`,{className:`flex items-center gap-2 text-sm font-semibold`,children:[A,j]}),t[51]=j,t[52]=N);let P;t[53]===i?P=t[54]:(P=i(`web.movingParts.storageLocation`,`One local folder`),t[53]=i,t[54]=P);let F;t[55]===P?F=t[56]:(F=(0,$.jsx)(`p`,{className:`mt-1 text-xs text-muted-foreground`,children:P}),t[55]=P,t[56]=F);let I;t[57]===p?I=t[58]:(I=(0,$.jsx)(`ul`,{className:`mt-3 flex flex-wrap gap-2`,children:p.map(Rt)}),t[57]=p,t[58]=I);let L;t[59]!==N||t[60]!==F||t[61]!==I?(L=(0,$.jsxs)(`div`,{className:`rounded-lg border border-border bg-muted px-3 py-3 sm:px-4`,children:[N,F,I]}),t[59]=N,t[60]=F,t[61]=I,t[62]=L):L=t[62];let R;t[63]===Symbol.for(`react.memo_cache_sentinel`)?(R=(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-4 w-0 border-l border-dashed border-muted-foreground/60`}),t[63]=R):R=t[63];let B;t[64]===Symbol.for(`react.memo_cache_sentinel`)?(B=(0,$.jsx)(M,{"aria-hidden":!0,className:`size-4 shrink-0`}),t[64]=B):B=t[64];let V;t[65]===i?V=t[66]:(V=i(`web.movingParts.storageProviderHistories`,`Native provider histories`),t[65]=i,t[66]=V);let H;t[67]===V?H=t[68]:(H=(0,$.jsxs)(`h4`,{className:`flex items-center gap-2 text-sm font-semibold`,children:[B,V]}),t[67]=V,t[68]=H);let U;t[69]===Symbol.for(`react.memo_cache_sentinel`)?(U=(0,$.jsx)(`span`,{"aria-hidden":!0,children:(0,$.jsx)(K,{})}),t[69]=U):U=t[69];let W;t[70]===i?W=t[71]:(W=i(`web.movingParts.claude`,`Claude`),t[70]=i,t[71]=W);let G;t[72]===W?G=t[73]:(G=(0,$.jsxs)(`li`,{className:`flex items-center gap-1.5`,children:[U,W]}),t[72]=W,t[73]=G);let q;t[74]===Symbol.for(`react.memo_cache_sentinel`)?(q=(0,$.jsx)(`span`,{"aria-hidden":!0,children:(0,$.jsx)(z,{})}),t[74]=q):q=t[74];let J;t[75]===i?J=t[76]:(J=i(`web.movingParts.codex`,`Codex`),t[75]=i,t[76]=J);let ee;t[77]===J?ee=t[78]:(ee=(0,$.jsxs)(`li`,{className:`flex items-center gap-1.5`,children:[q,J]}),t[77]=J,t[78]=ee);let te;t[79]!==G||t[80]!==ee?(te=(0,$.jsxs)(`ul`,{className:`mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs`,children:[G,ee]}),t[79]=G,t[80]=ee,t[81]=te):te=t[81];let Y;t[82]===i?Y=t[83]:(Y=i(`web.movingParts.storageProviderPlan`,`Linked initially, with optional migration later.`),t[82]=i,t[83]=Y);let X;t[84]===Y?X=t[85]:(X=(0,$.jsx)(`p`,{className:`mt-2 text-xs leading-relaxed text-muted-foreground`,children:Y}),t[84]=Y,t[85]=X);let ne;t[86]!==H||t[87]!==te||t[88]!==X?(ne=(0,$.jsxs)(`div`,{className:`rounded-lg border border-dashed border-muted-foreground/60 px-3 py-3 sm:px-4`,children:[H,te,X]}),t[86]=H,t[87]=te,t[88]=X,t[89]=ne):ne=t[89];let re;t[90]!==k||t[91]!==L||t[92]!==ne?(re=(0,$.jsxs)(`div`,{className:`mx-auto max-w-lg px-3 py-4 sm:px-6 sm:py-5`,children:[k,L,R,ne]}),t[90]=k,t[91]=L,t[92]=ne,t[93]=re):re=t[93];let ie;return t[94]!==a||t[95]!==S||t[96]!==re||t[97]!==h?(ie=(0,$.jsxs)(`figure`,{"aria-labelledby":a,className:h,children:[S,re]}),t[94]=a,t[95]=S,t[96]=re,t[97]=h,t[98]=ie):ie=t[98],ie}function Rt(e){return(0,$.jsx)(`li`,{className:`rounded-md bg-card px-2 py-1 text-xs text-card-foreground`,children:e},e)}var zt=5,Bt={samCrm:2,assignments:3,storage:3,buildTest:4},Vt=`relative ml-4 mt-4 before:absolute before:top-5 before:-left-4 before:w-4 before:border-t before:border-muted-foreground/60 sm:ml-6 sm:before:-left-6 sm:before:w-6`;function Ht(e){let t=(0,Q.c)(26),{step:n}=e,i=s(),a=n>=Bt.samCrm,o=n>=Bt.assignments,c=n>=Bt.storage,l=n>=Bt.buildTest,u;t[0]!==n||t[1]!==i?(u=n<8?i(`web.movingParts.modeDiagram`,`Christopher mode diagram`):i(`web.movingParts.agenticDiagram`,`Agentic mode diagram`),t[0]=n,t[1]=i,t[2]=u):u=t[2];let d;t[3]!==a||t[4]!==c||t[5]!==n||t[6]!==i?(d=a&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsxs)(`div`,{"data-diagram-node":`samcrm-frontend`,className:r(Vt,`rounded-xl border border-border bg-card px-3 py-3 text-card-foreground`,n===Bt.samCrm&&`border-muted-foreground/60`),children:[(0,$.jsx)(At,{icon:(0,$.jsx)(ve,{className:`size-4`}),title:i(`web.movingParts.samCrmFrontend`,`SamCRM frontend`),highlighted:n===Bt.samCrm}),(0,$.jsxs)(`div`,{className:`mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs`,children:[(0,$.jsx)(`p`,{className:`text-muted-foreground`,children:i(`web.movingParts.integratedInOrca`,`Integrated in Orca`)}),(0,$.jsxs)(`p`,{className:`flex items-center gap-1.5 font-medium`,children:[(0,$.jsx)(V,{"aria-hidden":!0,className:`size-4`}),i(`web.movingParts.crmSignIn`,`CRM sign-in`)]})]})]}),c&&(0,$.jsxs)(`div`,{"data-diagram-node":`local-storage`,className:r(Vt,`text-left`),children:[(0,$.jsx)(Lt,{highlighted:n===Bt.storage}),(0,$.jsx)(`p`,{className:`mt-3 text-left text-sm leading-relaxed`,children:i(`web.movingParts.storageContext`,`Dev and Build share the host\u2019s Orca chat journal. Resuming a provider session uses its native history and launch context.`)})]})]}),t[3]=a,t[4]=c,t[5]=n,t[6]=i,t[7]=d):d=t[7];let f;t[8]===d?f=t[9]:(f=(0,$.jsx)(It,{children:d}),t[8]=d,t[9]=f);let p;t[10]!==o||t[11]!==n||t[12]!==i?(p=o&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:i(`web.movingParts.crmAccessRequests`,`SamCRM access requests`)}),(0,$.jsxs)(`div`,{"data-diagram-node":`crm-backend`,className:r(`rounded-xl border border-border bg-card px-3 py-3 text-card-foreground sm:px-6`,n===Bt.assignments&&`border-muted-foreground/60`),children:[(0,$.jsx)(At,{icon:(0,$.jsx)(S,{className:`size-4`}),title:i(`web.movingParts.crmBackend`,`CRM backend`),highlighted:n===Bt.assignments}),(0,$.jsx)(`p`,{className:`mt-1 text-xs text-muted-foreground`,children:i(`web.movingParts.assignedSubscriptions`,`Subscription assignments`)}),(0,$.jsxs)(`ul`,{className:`mt-3 grid grid-cols-2 gap-2`,children:[(0,$.jsxs)(`li`,{className:`flex min-w-0 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs`,children:[(0,$.jsx)(`span`,{"aria-hidden":!0,className:`shrink-0`,children:(0,$.jsx)(z,{})}),i(`web.movingParts.codexSubscription`,`Codex subscription`)]}),(0,$.jsxs)(`li`,{className:`flex min-w-0 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs`,children:[(0,$.jsx)(`span`,{"aria-hidden":!0,className:`shrink-0`,children:(0,$.jsx)(K,{})}),i(`web.movingParts.claudeSubscription`,`Claude subscription`)]})]})]})]}),t[10]=o,t[11]=n,t[12]=i,t[13]=p):p=t[13];let m;t[14]!==l||t[15]!==n||t[16]!==i?(m=l&&(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(jt,{label:i(`web.movingParts.authorizedCrmAccess`,`Authorized CRM access`)}),(0,$.jsxs)(`div`,{"data-diagram-node":`shubham-alter`,className:r(`rounded-xl border border-border bg-card px-3 py-3 text-card-foreground sm:px-6`,n===Bt.buildTest&&`border-muted-foreground/60`),children:[(0,$.jsx)(At,{icon:(0,$.jsx)(N,{className:`size-4`}),title:i(`web.movingParts.shubhamAlterPc`,`Shubham Alter`),highlighted:n===Bt.buildTest}),(0,$.jsxs)(`div`,{className:`mx-auto mt-3 w-fit rounded-md border border-border bg-muted px-3 py-2 text-center`,children:[(0,$.jsxs)(`p`,{className:`flex items-center justify-center gap-2 text-sm font-medium`,children:[(0,$.jsx)(me,{className:`size-5 shrink-0`}),i(`web.movingParts.orcaBuild`,`Orca Build`)]}),(0,$.jsx)(`p`,{className:`mt-1 text-xs text-muted-foreground`,children:i(`web.movingParts.plannedInstallTest`,`Planned installation and testing`)})]}),(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-3 w-1/2 border-b border-muted-foreground/60 before:mx-auto before:block before:h-full before:w-0 before:border-l before:border-muted-foreground/60`}),(0,$.jsxs)(`ul`,{className:`grid grid-cols-2 gap-2`,children:[(0,$.jsxs)(`li`,{className:`flex min-w-0 flex-col`,children:[(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-3 w-0 border-l border-muted-foreground/60`}),(0,$.jsxs)(`p`,{className:`flex flex-1 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs`,children:[(0,$.jsx)(E,{"aria-hidden":!0,className:`size-4 shrink-0`}),i(`web.movingParts.alterLocalChats`,`Local chats on this PC`)]})]}),(0,$.jsxs)(`li`,{className:`flex min-w-0 flex-col`,children:[(0,$.jsx)(`div`,{"aria-hidden":!0,className:`mx-auto h-3 w-0 border-l border-muted-foreground/60`}),(0,$.jsxs)(`p`,{className:`flex flex-1 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs`,children:[(0,$.jsx)(V,{"aria-hidden":!0,className:`size-4 shrink-0`}),i(`web.movingParts.crmSignIn`,`CRM sign-in`)]})]})]})]})]}),t[14]=l,t[15]=n,t[16]=i,t[17]=m):m=t[17];let h;t[18]===n?h=t[19]:(h=n>=zt&&(0,$.jsx)(Pt,{step:n}),t[18]=n,t[19]=h);let g;return t[20]!==u||t[21]!==f||t[22]!==p||t[23]!==m||t[24]!==h?(g=(0,$.jsxs)(`div`,{"data-moving-parts-diagram":``,role:`group`,"aria-label":u,children:[f,p,m,h]}),t[20]=u,t[21]=f,t[22]=p,t[23]=m,t[24]=h,t[25]=g):g=t[25],g}function Ut(e,t){switch(e){case 1:return[{title:t(`web.movingParts.build`,`Build`),description:t(`web.movingParts.buildDescription`,`A new Orca build is published to the GitHub repository SCYRAMP-CRM/orca-build. Press Update in Orca to install it on this PC.`)},{title:t(`web.movingParts.subscription`,`Subscription`),description:t(`web.movingParts.subscriptionDescription`,`If you sign out of the account you use for Claude or Codex, that provider loses access to its subscription on this PC until you sign back in with your email.`)}];case 2:return[{title:t(`web.movingParts.samCrmFrontend`,`SamCRM frontend`),description:t(`web.movingParts.samCrmAvailabilityDescription`,`If SamCRM does not load, check that your Orca build includes the SamCRM frontend and that the CRM service is reachable.`)},{title:t(`web.movingParts.crmSignIn`,`CRM sign-in`),description:t(`web.movingParts.crmSessionDescription`,`Sign in again if your CRM session expires. If the workspace stays locked, check that your CRM account has access.`)}];case 3:return[{title:t(`web.movingParts.assignedSubscriptions`,`Subscription assignments`),description:t(`web.movingParts.assignmentChangesDescription`,`Your CRM administrator can change which Claude and Codex subscriptions you can use. Ask them to check any missing assignment.`)},{title:t(`web.movingParts.usagePage`,`Usage page`),description:t(`web.movingParts.usagePageDescription`,`To be executed: pick a person and choose where they may use Claude or Codex, on any computer where they sign in or only on ticked computers; others are refused. It shows usage per person, computer, subscription and project. It also hands out a Claude or Codex sign-in token from CRM, by person or by computer, with a plain notice of the provider-terms risk next to the switch (off until you switch it on), and moves to the next subscription when one runs out. Built and tested privately, not on AWS or released.`)},{title:t(`web.movingParts.usagePath`,`Usage page: computer to CRM`),description:t(`web.movingParts.usagePathDescription`,`To be executed: the Orca computer registers itself and keeps a CRM device key protected by Windows.`)},{title:t(`web.movingParts.usageRecords`,`Usage page: CRM records`),description:t(`web.movingParts.usageRecordsDescription`,`To be executed: orca_devices, orca_access, orca_access_devices and orca_usage; for hand-out also orca_handout_subscriptions, orca_handout_choices and orca_handout_log. A token is never in these; it stays in the AWS secret store.`)},{title:t(`web.movingParts.usageConnector`,`Usage page: Orca connector`),description:t(`web.movingParts.usageConnectorDescription`,`To be executed: /orca-crm/access, /orca-crm/usage and /orca-crm/handout. A token passes only from CRM to the one chat that starts.`)},{title:t(`web.movingParts.usageRuntime`,`Usage page: what Orca reads`),description:t(`web.movingParts.usageRuntimeDescription`,`To be executed: Orca reads the Claude and Codex chat logs and sends token totals only.`)},{title:t(`web.movingParts.providerAvailability`,`Provider availability`),description:t(`web.movingParts.providerAvailabilityDescription`,`If an assigned provider cannot start a chat, check whether the provider is available and the subscription is active.`)},{title:t(`settings.drive.google`,`Google Drive`),description:t(`web.storage.manualDiagram`,`Manual file access. Chat sync comes in Step 6.`)},{title:t(`web.movingParts.storageFolder`,`Orca Data`),description:t(`web.movingParts.proposedStorageDescription`,`The proposed local folder would hold chats, bots and memory, attachments, settings, and terminal history on this PC.`)},{title:t(`web.movingParts.storageProviderHistories`,`Native provider histories`),description:t(`web.movingParts.linkedHistoryDescription`,`Claude and Codex histories would stay in their native locations and be linked initially. Resuming a chat still needs its provider history and launch context.`)}];case 4:return[{title:t(`web.movingParts.shubhamAlterBuild`,`Build on Shubham Alter`),description:t(`web.movingParts.plannedBuildActionDescription`,`Install the released Orca Build on Shubham Alter or update the copy already on that PC before testing.`)},{title:t(`web.movingParts.localChatTesting`,`Local chat testing`),description:t(`web.movingParts.localChatTestingDescription`,`Sign in with an authorized CRM account. Test local chats on Shubham Alter using the Claude and Codex provider accounts assigned in CRM.`)}];default:return Ee(e,t)}}function Wt(e,t){switch(e){case 1:return[t(`web.movingParts.appDescription`,`Orca Dev and Build run on this PC. The in-app Update button updates the installed Orca app.`),t(`web.movingParts.chatDescription`,`Orca manages chats that run on this PC. Sign in manually with your email in each provider\u2019s sign-in flow on this computer. Codex and Claude chats use their respective connected subscriptions.`)];case 2:return[t(`web.movingParts.crmDescription`,`Bring the full SamCRM frontend into Orca so people can use SamCRM pages and tools from the same app with their CRM sign-in.`)];case 3:return[t(`web.movingParts.crmSubscriptionsDescription`,`Assign access to Claude and Codex in CRM. Use the signed-in CRM identity to determine which subscriptions each person can use in Orca.`)];case 4:return[t(`web.movingParts.buildTestDescription`,`Install the Build on Shubham Alter, sign in to CRM, and test chats with the assigned Claude and Codex subscriptions.`)];default:return De(e,t)}}function Gt(e){let t=(0,Q.c)(35),{step:n,title:r}=e,i=s(),a;t[0]!==n||t[1]!==i||t[2]!==r?(a=i(`web.movingParts.stepTabs`,`Step {{number}} \u2014 {{title}}`,{number:n,title:r}),t[0]=n,t[1]=i,t[2]=r,t[3]=a):a=t[3];let o;t[4]===i?o=t[5]:(o=i(`web.movingParts.diagram`,`Diagram`),t[4]=i,t[5]=o);let c;t[6]===o?c=t[7]:(c=(0,$.jsx)(te,{value:`diagram`,children:o}),t[6]=o,t[7]=c);let l;t[8]===i?l=t[9]:(l=i(`web.routes.movingParts`,`Moving Parts`),t[8]=i,t[9]=l);let u;t[10]===l?u=t[11]:(u=(0,$.jsx)(te,{value:`moving-parts`,children:l}),t[10]=l,t[11]=u);let d;t[12]!==a||t[13]!==c||t[14]!==u?(d=(0,$.jsxs)(X,{"aria-label":a,children:[c,u]}),t[12]=a,t[13]=c,t[14]=u,t[15]=d):d=t[15];let f;t[16]===n?f=t[17]:(f=(0,$.jsx)(Ht,{step:n}),t[16]=n,t[17]=f);let p;t[18]!==n||t[19]!==i?(p=Wt(n,i).map(qt),t[18]=n,t[19]=i,t[20]=p):p=t[20];let m;t[21]===p?m=t[22]:(m=(0,$.jsx)(`div`,{className:`mt-4 space-y-3 text-left text-sm leading-relaxed`,children:p}),t[21]=p,t[22]=m);let h;t[23]!==f||t[24]!==m?(h=(0,$.jsxs)(Y,{value:`diagram`,children:[f,m]}),t[23]=f,t[24]=m,t[25]=h):h=t[25];let g;t[26]!==n||t[27]!==i?(g=Ut(n,i).map(Kt),t[26]=n,t[27]=i,t[28]=g):g=t[28];let _;t[29]===g?_=t[30]:(_=(0,$.jsx)(Y,{value:`moving-parts`,children:(0,$.jsx)(`dl`,{className:`divide-y divide-border rounded-xl border border-border bg-card text-card-foreground`,children:g})}),t[29]=g,t[30]=_);let v;return t[31]!==h||t[32]!==_||t[33]!==d?(v=(0,$.jsxs)(ne,{defaultValue:`diagram`,children:[d,h,_]}),t[31]=h,t[32]=_,t[33]=d,t[34]=v):v=t[34],v}function Kt(e){let{title:t,description:n}=e;return(0,$.jsxs)(`div`,{className:`space-y-1 px-4 py-4 sm:px-6`,children:[(0,$.jsx)(`dt`,{className:`text-sm font-semibold`,children:t}),(0,$.jsx)(`dd`,{className:`text-sm leading-relaxed`,children:n})]},t)}function qt(e){return(0,$.jsx)(`p`,{children:e},e)}function Jt(e){let n=(0,Q.c)(39),{agentic:r}=e,i=r!==void 0&&r,a=s(),o;n[0]===Symbol.for(`react.memo_cache_sentinel`)?(o=(0,$.jsx)(O,{className:`size-5 text-muted-foreground`,"aria-hidden":!0}),n[0]=o):o=n[0];let c;n[1]===a?c=n[2]:(c=a(`settings.drive.google`,`Google Drive`),n[1]=a,n[2]=c);let l;n[3]===c?l=n[4]:(l=(0,$.jsxs)(`div`,{className:`flex items-center gap-2`,children:[o,(0,$.jsx)(`h3`,{className:`font-semibold`,children:c})]}),n[3]=c,n[4]=l);let u;n[5]===a?u=n[6]:(u=a(`web.storage.manual`,`Open Google Drive in a new tab to browse, upload and download files with your Google account.`),n[5]=a,n[6]=u);let d;n[7]===u?d=n[8]:(d=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed`,children:u}),n[7]=u,n[8]=d);let f;n[9]===a?f=n[10]:(f=a(`web.storage.open`,`Open Google Drive`),n[9]=a,n[10]=f);let p;n[11]===Symbol.for(`react.memo_cache_sentinel`)?(p=(0,$.jsx)(q,{"aria-hidden":!0}),n[11]=p):p=n[11];let m;n[12]===f?m=n[13]:(m=(0,$.jsx)(t,{asChild:!0,children:(0,$.jsxs)(`a`,{href:`https://drive.google.com/`,target:`_blank`,rel:`noopener noreferrer`,children:[f,p]})}),n[12]=f,n[13]=m);let h;n[14]===Symbol.for(`react.memo_cache_sentinel`)?(h=U(window.location.pathname,`drive`),n[14]=h):h=n[14];let g;n[15]===a?g=n[16]:(g=a(`web.storage.settings`,`Drive settings`),n[15]=a,n[16]=g);let _;n[17]===g?_=n[18]:(_=(0,$.jsx)(t,{asChild:!0,variant:`outline`,children:(0,$.jsx)(`a`,{href:h,children:g})}),n[17]=g,n[18]=_);let v;n[19]!==_||n[20]!==m?(v=(0,$.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[m,_]}),n[19]=_,n[20]=m,n[21]=v):v=n[21];let y;n[22]===a?y=n[23]:(y=a(`web.storage.syncOff`,`Automatic sync is off`),n[22]=a,n[23]=y);let b;n[24]===y?b=n[25]:(b=(0,$.jsx)(`p`,{className:`font-medium`,children:y}),n[24]=y,n[25]=b);let x;n[26]!==i||n[27]!==a?(x=i?a(`web.storage.agentic`,`Agentic includes manual Drive access and the chat sync planned in Steps 6 and 7. Syncing other selected files across devices is a future option that would require your approval.`):a(`web.storage.christopher`,`Today Orca only uses Drive when you open it. Step 6 plans chat sync to Drive, and Step 7 plans forking a synced chat from its JSONL file. Provider credentials are never synced.`),n[26]=i,n[27]=a,n[28]=x):x=n[28];let S;n[29]===x?S=n[30]:(S=(0,$.jsx)(`p`,{className:`leading-relaxed text-muted-foreground`,children:x}),n[29]=x,n[30]=S);let C;n[31]!==b||n[32]!==S?(C=(0,$.jsxs)(`div`,{className:`space-y-1 border-t border-border pt-3 text-sm`,children:[b,S]}),n[31]=b,n[32]=S,n[33]=C):C=n[33];let w;return n[34]!==v||n[35]!==C||n[36]!==l||n[37]!==d?(w=(0,$.jsxs)(`div`,{className:`space-y-4 rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5`,children:[l,d,v,C]}),n[34]=v,n[35]=C,n[36]=l,n[37]=d,n[38]=w):w=n[38],w}var Yt=bt.find(e=>e.id===`presence`);function Xt(){let e=(0,Q.c)(175),n=s(),i=j(`(min-width: 48rem)`),[a,o]=(0,Z.useState)(Tt),[c,l]=(0,Z.useState)(!0),[u,d]=(0,Z.useState)(!1),f=i?c:u,p=(0,Z.useId)(),m=(0,Z.useId)(),h=(0,Z.useRef)(null),g=(0,Z.useRef)(null),_=(0,Z.useRef)(null),v=(0,Z.useRef)(null),y=(0,Z.useRef)(null),b=(0,Z.useRef)(null),x=(0,Z.useRef)(!1),S=(0,Z.useRef)(!1),C;e[0]===n?C=e[1]:(C=n(`web.movingParts.overviewTitle`,`Operating modes`),e[0]=n,e[1]=C);let w;e[2]===n?w=e[3]:(w=n(`web.movingParts.localPc`,`Local PC`),e[2]=n,e[3]=w);let T;e[4]===n?T=e[5]:(T=n(`web.movingParts.crmTitle`,`SamCRM inside Orca`),e[4]=n,e[5]=T);let E;e[6]===n?E=e[7]:(E=n(`web.movingParts.crmSubscriptionsTitle`,`CRM-managed subscription access`),e[6]=n,e[7]=E);let D;e[8]===n?D=e[9]:(D=n(`web.movingParts.buildTestTitle`,`Install and test the Build on Shubham Alter`),e[8]=n,e[9]=D);let O;e[10]===n?O=e[11]:(O=we(n),e[10]=n,e[11]=O);let k;e[12]!==C||e[13]!==w||e[14]!==T||e[15]!==E||e[16]!==D||e[17]!==O?(k={main:C,1:w,2:T,3:E,4:D,...O},e[12]=C,e[13]=w,e[14]=T,e[15]=E,e[16]=D,e[17]=O,e[18]=k):k=e[18];let A=k,M;e[19]===n?M=e[20]:(M=n(`web.movingParts.main`,`Main`),e[19]=n,e[20]=M);let N;e[21]===n?N=e[22]:(N=n(`web.movingParts.crmSubscriptionsShort`,`CRM subscriptions`),e[21]=n,e[22]=N);let F;e[23]===n?F=e[24]:(F=n(`web.movingParts.buildTestShort`,`Build test`),e[23]=n,e[24]=F);let I;e[25]===n?I=e[26]:(I=Te(n),e[25]=n,e[26]=I);let L;e[27]!==I||e[28]!==M||e[29]!==N||e[30]!==F||e[31]!==A?(L={...A,main:M,3:N,4:F,...I},e[27]=I,e[28]=M,e[29]=N,e[30]=F,e[31]=A,e[32]=L):L=e[32];let R=L,z=typeof a==`object`,{index:B,previous:V,next:H}=wt(a),U;e[33]===n?U=e[34]:(U=n(`web.movingParts.agenticMode`,`Agentic mode`),e[33]=n,e[34]=U);let W=U,G;e[35]!==z||e[36]!==a||e[37]!==n||e[38]!==A?(G=z?a.title(n):a===`storage`?n(`web.movingParts.christopherMode`,`Christopher mode`):A[a],e[35]=z,e[36]=a,e[37]=n,e[38]=A,e[39]=G):G=e[39];let K=G,q;e[40]!==W||e[41]!==a||e[42]!==n?(q=typeof a==`number`&&a<8?n(`web.movingParts.christopherMode`,`Christopher mode`):W,e[40]=W,e[41]=a,e[42]=n,e[43]=q):q=e[43];let J=q,ee,te;e[44]!==i||e[45]!==a?(ee=()=>{let e=()=>{let e=Tt(),t=document.activeElement,n=!i&&g.current?.contains(t);e===a?n&&h.current?.focus():(x.current=!!n||!!v.current?.contains(t),o(e)),d(!1)};return window.addEventListener(`popstate`,e),()=>window.removeEventListener(`popstate`,e)},te=[i,a],e[44]=i,e[45]=a,e[46]=ee,e[47]=te):(ee=e[46],te=e[47]),(0,Z.useEffect)(ee,te);let Y;e[48]===Symbol.for(`react.memo_cache_sentinel`)?(Y=()=>{y.current?.scrollTo(0,0),x.current&&(x.current=!1,b.current?.focus({preventScroll:!0}))},e[48]=Y):Y=e[48];let X;e[49]===a?X=e[50]:(X=[a],e[49]=a,e[50]=X),(0,Z.useLayoutEffect)(Y,X);let ne,ie;e[51]===f?(ne=e[52],ie=e[53]):(ne=()=>{f&&S.current&&(S.current=!1,_.current?.focus())},ie=[f],e[51]=f,e[52]=ne,e[53]=ie),(0,Z.useLayoutEffect)(ne,ie);let ae;e[54]!==i||e[55]!==f?(ae=()=>{S.current=!f,i?l(!f):d(!f)},e[54]=i,e[55]=f,e[56]=ae):ae=e[56];let oe=ae,se;e[57]!==f||e[58]!==oe?(se=e=>{e.key===`Escape`&&f&&(e.stopPropagation(),oe(),h.current?.focus())},e[57]=f,e[58]=oe,e[59]=se):se=e[59];let ce=se,le;e[60]===a?le=e[61]:(le=(e,t,n)=>{e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||(e.preventDefault(),d(!1),t===a?n&&(y.current?.scrollTo(0,0),b.current?.focus({preventScroll:!0})):(x.current=n,window.history.pushState(null,``,e.currentTarget.href),o(t)))},e[60]=a,e[61]=le);let ue=le,de=i&&f&&`grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,1fr)_20rem]`,fe;e[62]===de?fe=e[63]:(fe=r(`grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background`,de),e[62]=de,e[63]=fe);let pe;e[64]!==J||e[65]!==a||e[66]!==n?(pe=a===`main`?n(`web.routes.movingParts`,`Moving Parts`):a===`storage`?n(`web.storage.title`,`Storage`):J,e[64]=J,e[65]=a,e[66]=n,e[67]=pe):pe=e[67];let me;e[68]===pe?me=e[69]:(me=(0,$.jsx)(`h1`,{className:`text-lg font-semibold`,children:pe}),e[68]=pe,e[69]=me);let he;e[70]!==f||e[71]!==n?(he=f?n(`web.movingParts.hideSteps`,`Hide steps`):n(`web.movingParts.showSteps`,`Show steps`),e[70]=f,e[71]=n,e[72]=he):he=e[72];let ge;e[73]===Symbol.for(`react.memo_cache_sentinel`)?(ge=(0,$.jsx)(_e,{"aria-hidden":!0}),e[73]=ge):ge=e[73];let ve;e[74]===n?ve=e[75]:(ve=n(`web.movingParts.steps`,`Steps`),e[74]=n,e[75]=ve);let ye;e[76]!==ce||e[77]!==p||e[78]!==f||e[79]!==he||e[80]!==ve||e[81]!==oe?(ye=(0,$.jsxs)(t,{ref:h,type:`button`,variant:`outline`,"aria-controls":p,"aria-expanded":f,"aria-label":he,onClick:oe,onKeyDown:ce,className:`ml-auto`,children:[ge,ve]}),e[76]=ce,e[77]=p,e[78]=f,e[79]=he,e[80]=ve,e[81]=oe,e[82]=ye):ye=e[82];let be;e[83]!==me||e[84]!==ye?(be=(0,$.jsxs)(`header`,{className:`col-span-full flex items-center gap-3 border-b border-border px-4 py-3 sm:px-6`,children:[me,ye]}),e[83]=me,e[84]=ye,e[85]=be):be=e[85];let xe=!i&&f,Se=z?`max-w-4xl`:`max-w-2xl`,Ce;e[86]===Se?Ce=e[87]:(Ce=r(`mx-auto w-full space-y-5 px-4 py-5 sm:px-12 sm:py-6`,Se),e[86]=Se,e[87]=Ce);let Ee=z&&(0,$.jsx)(`p`,{className:`text-2xs font-semibold tracking-wider text-muted-foreground uppercase`,children:n(`web.movingParts.comparisonIndex`,`Proposed design \u00B7 {{index}} of {{count}}`,{index:B,count:bt.length})}),De;e[88]!==a||e[89]!==n?(De=typeof a==`number`&&(0,$.jsx)(`p`,{className:`text-2xs font-semibold tracking-wider text-muted-foreground uppercase`,children:n(`web.movingParts.walkthroughStep`,`Step {{number}}`,{number:a})}),e[88]=a,e[89]=n,e[90]=De):De=e[90];let Oe;e[91]!==m||e[92]!==K?(Oe=(0,$.jsx)(`h2`,{ref:b,id:m,tabIndex:-1,className:`text-xl font-semibold`,children:K}),e[91]=m,e[92]=K,e[93]=Oe):Oe=e[93];let ke;e[94]!==Ee||e[95]!==De||e[96]!==Oe?(ke=(0,$.jsxs)(`header`,{className:`space-y-1`,children:[Ee,De,Oe]}),e[94]=Ee,e[95]=De,e[96]=Oe,e[97]=ke):ke=e[97];let Ae;e[98]!==a||e[99]!==n?(Ae=a===1&&(0,$.jsx)(`p`,{className:`text-sm leading-relaxed text-muted-foreground`,children:n(`web.movingParts.walkthroughDescription`,`Start with the local PC setup. Steps 2\u20137 are the rest of Christopher mode. Agentic mode is Steps 8\u201310.`)}),e[98]=a,e[99]=n,e[100]=Ae):Ae=e[100];let je;e[101]!==m||e[102]!==a||e[103]!==ue||e[104]!==n?(je=a===`main`&&(0,$.jsx)(Me,{headingId:m,children:(0,$.jsx)(t,{asChild:!0,variant:`outline`,children:(0,$.jsxs)(`a`,{href:Et(bt[0]),onClick:e=>ue(e,bt[0],!0),children:[n(`web.movingParts.compareOptions`,`Compare Agentic options`),(0,$.jsx)(re,{"aria-hidden":!0})]})})}),e[101]=m,e[102]=a,e[103]=ue,e[104]=n,e[105]=je):je=e[105];let Ne;e[106]!==K||e[107]!==a?(Ne=typeof a==`number`&&(0,$.jsx)(Gt,{step:a,title:K},a),e[106]=K,e[107]=a,e[108]=Ne):Ne=e[108];let Pe;e[109]!==m||e[110]!==z||e[111]!==a?(Pe=z&&(0,$.jsx)(Ot,{headingId:m,topic:a}),e[109]=m,e[110]=z,e[111]=a,e[112]=Pe):Pe=e[112];let Fe;e[113]!==a||e[114]!==ue||e[115]!==n?(Fe=a===3&&(0,$.jsx)(t,{asChild:!0,variant:`outline`,children:(0,$.jsxs)(`a`,{href:Et(`storage`),onClick:e=>ue(e,`storage`,!0),children:[n(`web.storage.view`,`View Google Drive storage`),(0,$.jsx)(re,{"aria-hidden":!0})]})}),e[113]=a,e[114]=ue,e[115]=n,e[116]=Fe):Fe=e[116];let Ie;e[117]!==a||e[118]!==ue||e[119]!==n?(Ie=a===8&&(0,$.jsx)(t,{asChild:!0,variant:`outline`,children:(0,$.jsxs)(`a`,{href:Et(Yt),onClick:e=>ue(e,Yt,!0),children:[n(`web.movingParts.compareDetection`,`Compare detection options`),(0,$.jsx)(re,{"aria-hidden":!0})]})}),e[117]=a,e[118]=ue,e[119]=n,e[120]=Ie):Ie=e[120];let Le;e[121]===a?Le=e[122]:(Le=a===`storage`&&(0,$.jsx)(Jt,{}),e[121]=a,e[122]=Le);let Re;e[123]!==z||e[124]!==a?(Re=z&&a.id===`sync`&&(0,$.jsx)(Jt,{agentic:!0}),e[123]=z,e[124]=a,e[125]=Re):Re=e[125];let ze;e[126]!==m||e[127]!==ke||e[128]!==Ae||e[129]!==je||e[130]!==Ne||e[131]!==Pe||e[132]!==Fe||e[133]!==Ie||e[134]!==Le||e[135]!==Re?(ze=(0,$.jsxs)(`section`,{"aria-labelledby":m,className:`space-y-4`,children:[ke,Ae,je,Ne,Pe,Fe,Ie,Le,Re]}),e[126]=m,e[127]=ke,e[128]=Ae,e[129]=je,e[130]=Ne,e[131]=Pe,e[132]=Fe,e[133]=Ie,e[134]=Le,e[135]=Re,e[136]=ze):ze=e[136];let Be;e[137]!==a||e[138]!==n?(Be=a===7&&(0,$.jsx)(`p`,{className:`border-t border-border pt-4 text-sm text-muted-foreground`,children:n(`web.movingParts.christopherModeNotReached`,`Not reached yet: Christopher mode completed. Steps 3 to 7 are not delivered.`)}),e[137]=a,e[138]=n,e[139]=Be):Be=e[139];let Ve;e[140]!==Ce||e[141]!==ze||e[142]!==Be?(Ve=(0,$.jsx)(`div`,{ref:y,"data-moving-parts-scroll":``,className:`min-h-0 flex-1 overflow-y-auto scrollbar-sleek`,children:(0,$.jsxs)(`article`,{className:Ce,children:[ze,Be]})}),e[140]=Ce,e[141]=ze,e[142]=Be,e[143]=Ve):Ve=e[143];let He;e[144]===n?He=e[145]:(He=n(`web.movingParts.stepNavigation`,`Step navigation`),e[144]=n,e[145]=He);let Ue=z?`max-w-4xl`:`max-w-2xl`,We;e[146]===Ue?We=e[147]:(We=r(`mx-auto flex w-full items-center gap-3 px-4 py-2 sm:px-12`,Ue),e[146]=Ue,e[147]=We);let Ge=V&&(0,$.jsx)(t,{asChild:!0,variant:`outline`,children:(0,$.jsxs)(`a`,{href:Et(V),onClick:e=>ue(e,V,!0),children:[(0,$.jsx)(P,{"aria-hidden":!0}),n(`web.movingParts.previous`,`Previous`)]})}),Ke=H&&(0,$.jsx)(t,{asChild:!0,variant:`outline`,className:`ml-auto`,children:(0,$.jsxs)(`a`,{href:Et(H),onClick:e=>ue(e,H,!0),children:[n(`web.movingParts.next`,`Next`),(0,$.jsx)(re,{"aria-hidden":!0})]})}),qe;e[148]!==He||e[149]!==We||e[150]!==Ge||e[151]!==Ke?(qe=(0,$.jsx)(`div`,{className:`shrink-0 border-t border-border`,children:(0,$.jsxs)(`nav`,{"aria-label":He,className:We,children:[Ge,Ke]})}),e[148]=He,e[149]=We,e[150]=Ge,e[151]=Ke,e[152]=qe):qe=e[152];let Je;e[153]!==xe||e[154]!==Ve||e[155]!==qe?(Je=(0,$.jsxs)(`div`,{ref:v,inert:xe,className:`col-start-1 row-start-2 flex min-h-0 flex-col`,children:[Ve,qe]}),e[153]=xe,e[154]=Ve,e[155]=qe,e[156]=Je):Je=e[156];let Ye=!f,Xe=i?`col-start-2`:`col-start-1 z-10 w-3/4 max-w-72 justify-self-end shadow-xs`,Ze;e[157]===Xe?Ze=e[158]:(Ze=r(`row-start-2 min-h-0 overflow-y-auto border-l border-border bg-card p-3 text-card-foreground scrollbar-sleek`,Xe),e[157]=Xe,e[158]=Ze);let Qe;e[159]!==ce||e[160]!==i||e[161]!==a||e[162]!==ue||e[163]!==R?(Qe=(0,$.jsx)(Dt,{section:a,shortTitles:R,selectedLinkRef:_,selectSection:ue,closeOnEscape:ce,isDesktop:i}),e[159]=ce,e[160]=i,e[161]=a,e[162]=ue,e[163]=R,e[164]=Qe):Qe=e[164];let $e;e[165]!==p||e[166]!==Ye||e[167]!==Ze||e[168]!==Qe?($e=(0,$.jsx)(`aside`,{ref:g,id:p,hidden:Ye,className:Ze,children:Qe}),e[165]=p,e[166]=Ye,e[167]=Ze,e[168]=Qe,e[169]=$e):$e=e[169];let et;return e[170]!==fe||e[171]!==be||e[172]!==Je||e[173]!==$e?(et=(0,$.jsxs)(`div`,{"data-moving-parts-workspace":``,className:fe,children:[be,Je,$e]}),e[170]=fe,e[171]=be,e[172]=Je,e[173]=$e,e[174]=et):et=e[174],et}function Zt(e){let t=(0,Q.c)(7),{commits:n}=e,r=s(),i;if(t[0]!==n||t[1]!==r){let e;t[3]===r?e=t[4]:(e=e=>(0,$.jsxs)(`li`,{className:`flex flex-wrap items-baseline gap-x-2 gap-y-0.5`,children:[e.href?(0,$.jsxs)(`a`,{className:`inline-flex items-center gap-1 text-xs underline underline-offset-2`,href:e.href,target:`_blank`,rel:`noopener noreferrer`,children:[(0,$.jsx)(`code`,{children:e.sha.slice(0,8)}),Ye(r,e),(0,$.jsx)(L,{"aria-hidden":!0,className:`size-3`})]}):(0,$.jsxs)(`span`,{className:`text-xs text-muted-foreground`,children:[(0,$.jsx)(`code`,{children:e.sha.length===40?e.sha.slice(0,8):e.sha}),` \u00B7`,` `,Ye(r,e)]}),(0,$.jsx)(`span`,{children:e.summary})]},e.sha),t[3]=r,t[4]=e),i=n.map(e),t[0]=n,t[1]=r,t[2]=i}else i=t[2];let a;return t[5]===i?a=t[6]:(a=(0,$.jsx)(`ul`,{className:`space-y-1.5`,children:i}),t[5]=i,t[6]=a),a}function Qt(e){let t=(0,Q.c)(52),{history:n,dates:r}=e,i=s(),{request:a,updates:o,added:c,done:l,implementation:u,files:d,verification:f,release:p,limits:m,commits:h}=n,g;t[0]!==r||t[1]!==n||t[2]!==i?(g=Xe(i,r,n),t[0]=r,t[1]=n,t[2]=i,t[3]=g):g=t[3];let _=g,v;t[4]!==u||t[5]!==_.implementation?(v={label:_.implementation,value:u},t[4]=u,t[5]=_.implementation,t[6]=v):v=t[6];let y;t[7]===d?y=t[8]:(y=d.length>0&&(0,$.jsx)(`ul`,{className:`space-y-1 font-mono text-xs`,children:d.map(tn)}),t[7]=d,t[8]=y);let b;t[9]!==_.files||t[10]!==y?(b={label:_.files,value:y},t[9]=_.files,t[10]=y,t[11]=b):b=t[11];let x;t[12]!==_.verification||t[13]!==f?(x={label:_.verification,value:f},t[12]=_.verification,t[13]=f,t[14]=x):x=t[14];let S;t[15]!==_.release||t[16]!==p?(S={label:_.release,value:p},t[15]=_.release,t[16]=p,t[17]=S):S=t[17];let C;t[18]!==_.limits||t[19]!==m?(C={label:_.limits,value:m},t[18]=_.limits,t[19]=m,t[20]=C):C=t[20];let w;t[21]===h?w=t[22]:(w=h.length>0&&(0,$.jsx)(Zt,{commits:h}),t[21]=h,t[22]=w);let T;t[23]!==_.commits||t[24]!==w?(T={label:_.commits,value:w},t[23]=_.commits,t[24]=w,t[25]=T):T=t[25];let E;t[26]!==v||t[27]!==b||t[28]!==x||t[29]!==S||t[30]!==C||t[31]!==T?(E=[v,b,x,S,C,T].filter(en),t[26]=v,t[27]=b,t[28]=x,t[29]=S,t[30]=C,t[31]=T,t[32]=E):E=t[32];let D=E,O;t[33]!==_.request||t[34]!==a?(O=a&&(0,$.jsxs)(`div`,{className:`space-y-1`,children:[(0,$.jsx)(`p`,{className:`text-xs text-muted-foreground`,children:_.request}),(0,$.jsx)(`blockquote`,{className:`border-l-2 border-border pl-3 text-sm leading-relaxed whitespace-pre-wrap`,children:a})]}),t[33]=_.request,t[34]=a,t[35]=O):O=t[35];let k;t[36]!==r||t[37]!==_.updates||t[38]!==o?(k=o.length>0&&(0,$.jsxs)(`div`,{className:`space-y-1`,children:[(0,$.jsx)(`p`,{className:`text-xs text-muted-foreground`,children:_.updates}),(0,$.jsx)(`ul`,{className:`list-disc space-y-1.5 pl-4 text-sm leading-relaxed marker:text-muted-foreground`,children:o.map(e=>{let{date:t,note:n}=e;return(0,$.jsxs)(`li`,{children:[(0,$.jsx)(`time`,{className:`mr-2 text-xs text-muted-foreground tabular-nums`,dateTime:t,children:r.format(new Date(t))}),n]},t+n)})})]}),t[36]=r,t[37]=_.updates,t[38]=o,t[39]=k):k=t[39];let A;t[40]!==c||t[41]!==l||t[42]!==_.asked||t[43]!==_.built?(A=(c||l)&&(0,$.jsxs)(`p`,{className:`text-xs text-muted-foreground tabular-nums`,children:[c&&(0,$.jsx)(`time`,{dateTime:c,children:_.asked}),c&&l&&` \u00B7 `,l&&(0,$.jsx)(`time`,{dateTime:l,children:_.built})]}),t[40]=c,t[41]=l,t[42]=_.asked,t[43]=_.built,t[44]=A):A=t[44];let j;t[45]===D?j=t[46]:(j=D.length>0&&(0,$.jsx)(`dl`,{className:`grid gap-x-3 gap-y-1 border-t border-border pt-3 text-sm leading-relaxed sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-2`,children:D.map($t)}),t[45]=D,t[46]=j);let M;return t[47]!==O||t[48]!==k||t[49]!==A||t[50]!==j?(M=(0,$.jsxs)($.Fragment,{children:[O,k,A,j]}),t[47]=O,t[48]=k,t[49]=A,t[50]=j,t[51]=M):M=t[51],M}function $t(e){let{label:t,value:n}=e;return(0,$.jsxs)(Z.Fragment,{children:[(0,$.jsx)(`dt`,{className:`mt-1 text-xs font-medium text-muted-foreground`,children:t}),(0,$.jsx)(`dd`,{className:`min-w-0`,children:n})]},t)}function en(e){return e.value}function tn(e){return(0,$.jsx)(`li`,{children:e},e)}function nn(e){let n=(0,Q.c)(16),{destination:r,title:i,navigate:a}=e,o=s(),{pathname:c}=window.location,l;n[0]===r?l=n[1]:(l=`route`in r?r.samCrm?I(c,r.samCrm):B(c,r.route):U(c,r.devPage),n[0]=r,n[1]=l);let u=l,d;n[2]!==r||n[3]!==a?(d=e=>{`route`in r&&!r.samCrm&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&e.button===0&&(e.preventDefault(),a(r.route))},n[2]=r,n[3]=a,n[4]=d):d=n[4];let f=d,p;n[5]!==o||n[6]!==i?(p=o(`web.features.openFeature`,`Open {{feature}}`,{feature:i}),n[5]=o,n[6]=i,n[7]=p):p=n[7];let m;n[8]===o?m=n[9]:(m=o(`web.features.open`,`Open`),n[8]=o,n[9]=m);let h;n[10]===Symbol.for(`react.memo_cache_sentinel`)?(h=(0,$.jsx)(q,{"aria-hidden":!0,className:`size-4`}),n[10]=h):h=n[10];let g;return n[11]!==f||n[12]!==u||n[13]!==p||n[14]!==m?(g=(0,$.jsx)(t,{variant:`ghost-inset`,size:`sm`,asChild:!0,children:(0,$.jsxs)(`a`,{href:u,onClick:f,"aria-label":p,children:[m,h]})}),n[11]=f,n[12]=u,n[13]=p,n[14]=m,n[15]=g):g=n[15],g}function rn(e){let n=(0,Q.c)(62),{entry:i,category:a,executionLabel:o,availability:c,dates:l,navigate:u}=e,d=s(),p=(0,Z.useId)(),m;n[0]===i?m=n[1]:(m=Ze(i),n[0]=i,n[1]=m);let h=m,g=i.status===`setup`||i.status===`preview`?c:null,_;n[2]!==a||n[3]!==i.location||n[4]!==g?(_=[a,g,i.location].filter(Boolean),n[2]=a,n[3]=i.location,n[4]=g,n[5]=_):_=n[5];let v=_.join(` \u00B7 `),y=i.id,x=i.source,S=i.status,C=h?`executed`:`todo`,w=h?`border-status-success bg-status-success text-background`:`border-muted-foreground/50`,T;n[6]===w?T=n[7]:(T=r(`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm border`,w),n[6]=w,n[7]=T);let E;n[8]===h?E=n[9]:(E=h&&(0,$.jsx)(f,{className:`size-3.5`,strokeWidth:3}),n[8]=h,n[9]=E);let D;n[10]!==T||n[11]!==E?(D=(0,$.jsx)(`span`,{"aria-hidden":!0,className:T,children:E}),n[10]=T,n[11]=E,n[12]=D):D=n[12];let O;n[13]===i.id?O=n[14]:(O=(0,$.jsx)(`span`,{className:`mr-1 font-mono text-xs font-normal text-muted-foreground`,children:i.id}),n[13]=i.id,n[14]=O);let k;n[15]!==i.title||n[16]!==p||n[17]!==O?(k=(0,$.jsxs)(`h2`,{className:`min-w-0 text-sm font-semibold sm:text-base`,id:p,children:[O,` `,i.title]}),n[15]=i.title,n[16]=p,n[17]=O,n[18]=k):k=n[18];let A=h?`success`:`outline`,j;n[19]!==o||n[20]!==A?(j=(0,$.jsx)(b,{variant:A,children:o}),n[19]=o,n[20]=A,n[21]=j):j=n[21];let M;n[22]!==k||n[23]!==j?(M=(0,$.jsxs)(`div`,{className:`flex flex-wrap items-start justify-between gap-x-2 gap-y-1`,children:[k,j]}),n[22]=k,n[23]=j,n[24]=M):M=n[24];let N;n[25]===i.description?N=n[26]:(N=i.description&&(0,$.jsx)(`p`,{className:`text-sm leading-relaxed`,children:i.description}),n[25]=i.description,n[26]=N);let P;n[27]!==l||n[28]!==i.history?(P=i.history&&(0,$.jsx)(Qt,{history:i.history,dates:l}),n[27]=l,n[28]=i.history,n[29]=P):P=n[29];let F;n[30]===v?F=n[31]:(F=(0,$.jsx)(`p`,{className:`text-xs text-muted-foreground`,children:v}),n[30]=v,n[31]=F);let I;n[32]!==i.id||n[33]!==d?(I=i.id===`storage:google-drive`&&(0,$.jsx)(t,{size:`sm`,variant:`outline`,asChild:!0,children:(0,$.jsx)(`a`,{href:`?page=features&tab=moving-parts&step=storage`,children:d(`web.storage.view`,`View Google Drive storage`)})}),n[32]=i.id,n[33]=d,n[34]=I):I=n[34];let L;n[35]!==i.id||n[36]!==d?(L=i.id===`web:moving-parts`&&(0,$.jsx)(t,{size:`sm`,variant:`outline`,asChild:!0,children:(0,$.jsx)(`a`,{href:`?page=features&tab=moving-parts`,children:d(`web.routes.movingParts`,`Moving Parts`)})}),n[35]=i.id,n[36]=d,n[37]=L):L=n[37];let R;n[38]!==i.destination||n[39]!==i.title||n[40]!==u?(R=i.destination&&(0,$.jsx)(nn,{destination:i.destination,title:i.title,navigate:u}),n[38]=i.destination,n[39]=i.title,n[40]=u,n[41]=R):R=n[41];let z;n[42]!==F||n[43]!==I||n[44]!==L||n[45]!==R?(z=(0,$.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-x-3 gap-y-1`,children:[F,I,L,R]}),n[42]=F,n[43]=I,n[44]=L,n[45]=R,n[46]=z):z=n[46];let B;n[47]!==M||n[48]!==N||n[49]!==P||n[50]!==z?(B=(0,$.jsxs)(`div`,{className:`min-w-0 flex-1 space-y-3 wrap-anywhere`,children:[M,N,P,z]}),n[47]=M,n[48]=N,n[49]=P,n[50]=z,n[51]=B):B=n[51];let V;n[52]!==p||n[53]!==D||n[54]!==B?(V=(0,$.jsx)(Ce,{size:`sm`,children:(0,$.jsxs)(`article`,{"aria-labelledby":p,className:`flex items-start gap-2 px-3 py-1 sm:gap-3 sm:px-4`,children:[D,B]})}),n[52]=p,n[53]=D,n[54]=B,n[55]=V):V=n[55];let H;return n[56]!==i.id||n[57]!==i.source||n[58]!==i.status||n[59]!==V||n[60]!==C?(H=(0,$.jsx)(`li`,{"data-feature-id":y,"data-feature-source":x,"data-feature-status":S,"data-execution":C,children:V}),n[56]=i.id,n[57]=i.source,n[58]=i.status,n[59]=V,n[60]=C,n[61]=H):H=n[61],H}function an(e){let n=(0,Q.c)(100),{environment:i,navigate:a}=e,o=s(),{dates:l,groups:u,labels:d,statuses:f,searchEntries:m}=st(),{catalog:g}=it(i),[y,b]=(0,Z.useState)(``),[x,S]=(0,Z.useState)(`all`),[w,E]=(0,Z.useState)(`all`),D;n[0]===o?D=n[1]:(D=o(`web.routes.features`,`Features`),n[0]=o,n[1]=D);let O=D,k;n[2]===g?k=n[3]:(k=g.filter(Ze),n[2]=g,n[3]=k);let A=k.length,j=g.length-A,M;n[4]!==g.length||n[5]!==A||n[6]!==j?(M={all:g.length,executed:A,todo:j},n[4]=g.length,n[5]=A,n[6]=j,n[7]=M):M=n[7];let N=M,P,F,I,L,R,z,B,V,H;if(n[8]!==g||n[9]!==N||n[10]!==l||n[11]!==i||n[12]!==A||n[13]!==w||n[14]!==x||n[15]!==u||n[16]!==d||n[17]!==a||n[18]!==y||n[19]!==m||n[20]!==f||n[21]!==o||n[22]!==O){let e;n[32]===g?e=n[33]:(e=e=>g.some(t=>t.group===e),n[32]=g,n[33]=e);let s=Ge.filter(e),D=y.trim().toLowerCase(),k=/^[\w-]+:[\w.-]*$/.test(D),j=g.filter(e=>(!k||e.id.toLowerCase().startsWith(D))&&(x===`all`||e.group===x)&&(w===`all`||w===`executed`===Ze(e))),M=ce(y,j,m),U;n[34]===Symbol.for(`react.memo_cache_sentinel`)?(U=()=>{b(``),S(`all`),E(`all`)},n[34]=U):U=n[34];let W=U,G=y!==``||x!==`all`||w!==`all`;F=`web-features-title`,I=`scrollbar-sleek h-full overflow-y-auto bg-background text-foreground`,L=0,R=`mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-4 pb-12 sm:gap-5 sm:px-6 sm:pt-7`;let K;n[35]===O?K=n[36]:(K=(0,$.jsx)(`h1`,{id:`web-features-title`,className:`text-2xl font-semibold`,children:O}),n[35]=O,n[36]=K);let q;n[37]!==i||n[38]!==o?(q=i===`company`?o(`web.features.companyLogIntro`,`Company has its own feature log. The Company Dev and Build releases and their connection are planned.`):o(`web.features.shubhamLogIntro`,`Search your requests, updates, source files and commits alongside the Orca catalog.`),n[37]=i,n[38]=o,n[39]=q):q=n[39];let J;n[40]===q?J=n[41]:(J=(0,$.jsx)(`p`,{className:`text-sm leading-relaxed text-muted-foreground`,children:q}),n[40]=q,n[41]=J),n[42]!==K||n[43]!==J?(z=(0,$.jsxs)(`header`,{className:`space-y-1`,children:[K,J]}),n[42]=K,n[43]=J,n[44]=z):z=n[44];let te=g.length?A*100/g.length:0,Y;n[45]===o?Y=n[46]:(Y=o(`web.features.progressLabel`,`Features executed`),n[45]=o,n[46]=Y);let X;n[47]!==te||n[48]!==Y?(X=(0,$.jsx)(h,{className:`h-1.5 min-w-0 flex-1`,value:te,"aria-label":Y}),n[47]=te,n[48]=Y,n[49]=X):X=n[49];let ne;n[50]!==g.length||n[51]!==A||n[52]!==o?(ne=o(`web.features.executedCount`,`{{executed}} of {{total}} executed`,{executed:A,total:g.length}),n[50]=g.length,n[51]=A,n[52]=o,n[53]=ne):ne=n[53];let re;n[54]===ne?re=n[55]:(re=(0,$.jsx)(`span`,{className:`text-sm tabular-nums`,children:ne}),n[54]=ne,n[55]=re);let ie;n[56]!==X||n[57]!==re?(ie=(0,$.jsxs)(`div`,{className:`flex min-w-0 flex-1 basis-56 items-center gap-3`,children:[X,re]}),n[56]=X,n[57]=re,n[58]=ie):ie=n[58];let ae;n[59]===o?ae=n[60]:(ae=o(`web.features.executionStatus`,`Execution status`),n[59]=o,n[60]=ae);let oe;n[61]===Symbol.for(`react.memo_cache_sentinel`)?(oe=[`all`,`executed`,`todo`],n[61]=oe):oe=n[61];let se;n[62]!==N||n[63]!==w||n[64]!==d?(se=oe.map(e=>(0,$.jsxs)(t,{variant:w===e?`outline`:`ghost`,size:`sm`,type:`button`,"aria-pressed":w===e,onClick:()=>E(e),children:[d[e],(0,$.jsx)(`span`,{"aria-hidden":!0,className:`hidden text-muted-foreground tabular-nums sm:inline`,children:N[e]})]},e)),n[62]=N,n[63]=w,n[64]=d,n[65]=se):se=n[65];let le;n[66]!==ae||n[67]!==se?(le=(0,$.jsx)(`div`,{role:`group`,"aria-label":ae,className:`flex max-w-full flex-wrap items-center gap-0.5 rounded-lg bg-muted p-1`,children:se}),n[66]=ae,n[67]=se,n[68]=le):le=n[68],n[69]!==ie||n[70]!==le?(B=(0,$.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[ie,le]}),n[69]=ie,n[70]=le,n[71]=B):B=n[71];let ue=s.length>1&&`sm:grid-cols-[minmax(0,1fr)_12rem]`,de;n[72]===ue?de=n[73]:(de=r(`grid gap-2`,ue),n[72]=ue,n[73]=de);let fe;n[74]===Symbol.for(`react.memo_cache_sentinel`)?(fe=(0,$.jsx)(_,{"aria-hidden":!0,className:`pointer-events-none absolute top-3 left-2.5 size-4 text-muted-foreground`}),n[74]=fe):fe=n[74];let pe;n[75]===o?pe=n[76]:(pe=o(`web.features.searchLabel`,`Search features`),n[75]=o,n[76]=pe);let me;n[77]===o?me=n[78]:(me=o(`web.features.searchPlaceholder`,`Search features\u2026`),n[77]=o,n[78]=me);let he;n[79]===Symbol.for(`react.memo_cache_sentinel`)?(he=e=>b(e.target.value),n[79]=he):he=n[79];let ge;n[80]!==y||n[81]!==pe||n[82]!==me?(ge=(0,$.jsxs)(`div`,{className:`relative`,children:[fe,(0,$.jsx)(c,{type:`search`,inset:`leadingIcon`,className:`h-10`,"aria-label":pe,placeholder:me,value:y,onChange:he})]}),n[80]=y,n[81]=pe,n[82]=me,n[83]=ge):ge=n[83];let _e=s.length>1&&(0,$.jsxs)(C,{value:x,onValueChange:S,children:[(0,$.jsx)(ee,{className:`h-10! w-full min-w-0`,"aria-label":o(`web.features.groupLabel`,`Category`),children:(0,$.jsx)(p,{})}),(0,$.jsxs)(T,{children:[(0,$.jsx)(v,{value:`all`,children:o(`web.features.allGroups`,`All categories`)}),s.map(e=>(0,$.jsx)(v,{value:e,children:u[e]},e))]})]});n[84]!==de||n[85]!==ge||n[86]!==_e?(V=(0,$.jsxs)(`div`,{className:de,children:[ge,_e]}),n[84]=de,n[85]=ge,n[86]=_e,n[87]=V):V=n[87],H=G&&(0,$.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-2`,children:[(0,$.jsx)(`p`,{role:`status`,className:`text-sm text-muted-foreground tabular-nums`,children:o(`web.features.resultCount`,`{{shown}} of {{total}} features`,{shown:M.length,total:g.length})}),(0,$.jsx)(t,{type:`button`,variant:`ghost`,size:`sm`,onClick:W,children:o(`web.features.clearFilters`,`Clear filters`)})]}),P=M.length===0?(0,$.jsx)(`p`,{className:`rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm`,children:o(`web.features.noResults`,`No features match your search and filters.`)}):(0,$.jsx)(`ol`,{"aria-label":O,className:`space-y-3`,children:M.map(e=>{let{item:t}=e;return(0,$.jsx)(rn,{entry:t,category:u[t.group],availability:f[t.status],executionLabel:Ze(t)?d.executed:d.todo,dates:l,navigate:a},t.id)})}),n[8]=g,n[9]=N,n[10]=l,n[11]=i,n[12]=A,n[13]=w,n[14]=x,n[15]=u,n[16]=d,n[17]=a,n[18]=y,n[19]=m,n[20]=f,n[21]=o,n[22]=O,n[23]=P,n[24]=F,n[25]=I,n[26]=L,n[27]=R,n[28]=z,n[29]=B,n[30]=V,n[31]=H}else P=n[23],F=n[24],I=n[25],L=n[26],R=n[27],z=n[28],B=n[29],V=n[30],H=n[31];let U;n[88]!==P||n[89]!==R||n[90]!==z||n[91]!==B||n[92]!==V||n[93]!==H?(U=(0,$.jsxs)(`div`,{className:R,children:[z,B,V,H,P]}),n[88]=P,n[89]=R,n[90]=z,n[91]=B,n[92]=V,n[93]=H,n[94]=U):U=n[94];let W;return n[95]!==F||n[96]!==I||n[97]!==L||n[98]!==U?(W=(0,$.jsx)(`section`,{"aria-labelledby":F,className:I,tabIndex:L,children:U}),n[95]=F,n[96]=I,n[97]=L,n[98]=U,n[99]=W):W=n[99],W}function on(){let e=new URLSearchParams(window.location.search),t=e.get(`page`)===`moving-parts`||e.get(`tab`)===`moving-parts`,n=e.get(`env`);return{environment:n===`company`||n===`differences`?n:`shubham`,view:t?`moving-parts`:`features`}}function sn(e){let t=(0,Q.c)(45),{navigate:n}=e,r=s(),[i,a]=(0,Z.useState)(on),o;t[0]===r?o=t[1]:(o=r(`web.routes.features`,`Features`),t[0]=r,t[1]=o);let c=o,l;t[2]===r?l=t[3]:(l=r(`web.features.shubham`,`Shubham`),t[2]=r,t[3]=l);let d;t[4]===r?d=t[5]:(d=r(`web.features.company`,`Company`),t[4]=r,t[5]=d);let f;t[6]===r?f=t[7]:(f=r(`web.features.differences`,`Differences`),t[6]=r,t[7]=f);let p;t[8]!==l||t[9]!==d||t[10]!==f?(p={shubham:l,company:d,differences:f},t[8]=l,t[9]=d,t[10]=f,t[11]=p):p=t[11];let m=p,h;t[12]===r?h=t[13]:(h=r(`web.routes.movingParts`,`Moving Parts`),t[12]=r,t[13]=h);let g=h,_=`${i.view===`features`?c:g} \u00B7 ${m[i.environment]}`,v,y;t[14]===Symbol.for(`react.memo_cache_sentinel`)?(v=()=>{let e=()=>a(on());return window.addEventListener(`popstate`,e),()=>window.removeEventListener(`popstate`,e)},y=[],t[14]=v,t[15]=y):(v=t[14],y=t[15]),(0,Z.useEffect)(v,y);let b,x;t[16]===_?(b=t[17],x=t[18]):(x=()=>{let e=document.title;return document.title=u(`${_} | Orca`),()=>{document.title=e}},b=[_],t[16]=_,t[17]=b,t[18]=x),(0,Z.useEffect)(x,b);let S;t[19]===Symbol.for(`react.memo_cache_sentinel`)?(S=e=>{let t=new URL(window.location.href);t.searchParams.set(`page`,`features`),t.searchParams.delete(`step`),t.searchParams.delete(`compare`),e.environment===`shubham`?t.searchParams.delete(`env`):t.searchParams.set(`env`,e.environment),e.view===`moving-parts`?t.searchParams.set(`tab`,`moving-parts`):t.searchParams.delete(`tab`),window.history.pushState(null,``,t.pathname+t.search+t.hash),a(e)},t[19]=S):S=t[19];let C=S,w=i.view,T;t[20]===i?T=t[21]:(T=e=>C({...i,view:e===`moving-parts`?`moving-parts`:`features`}),t[20]=i,t[21]=T);let E;t[22]===r?E=t[23]:(E=r(`web.features.view`,`View`),t[22]=r,t[23]=E);let D;t[24]===Symbol.for(`react.memo_cache_sentinel`)?(D=(0,$.jsx)(H,{"aria-hidden":!0}),t[24]=D):D=t[24];let O;t[25]===c?O=t[26]:(O=(0,$.jsxs)(te,{value:`features`,children:[D,c]}),t[25]=c,t[26]=O);let k;t[27]===Symbol.for(`react.memo_cache_sentinel`)?(k=(0,$.jsx)(J,{"aria-hidden":!0}),t[27]=k):k=t[27];let A;t[28]===g?A=t[29]:(A=(0,$.jsxs)(te,{value:`moving-parts`,children:[k,g]}),t[28]=g,t[29]=A);let j;t[30]!==E||t[31]!==O||t[32]!==A?(j=(0,$.jsx)(`div`,{className:`flex shrink-0 justify-center border-b border-border px-3 py-1`,children:(0,$.jsxs)(X,{variant:`line`,"aria-label":E,className:`w-full sm:w-auto`,children:[O,A]})}),t[30]=E,t[31]=O,t[32]=A,t[33]=j):j=t[33];let M;t[34]===Symbol.for(`react.memo_cache_sentinel`)?(M=[`features`,`moving-parts`],t[34]=M):M=t[34];let N;t[35]!==m||t[36]!==n||t[37]!==i||t[38]!==r?(N=M.map(e=>(0,$.jsx)(Y,{value:e,className:`min-h-0`,children:(0,$.jsxs)(ne,{value:i.environment,onValueChange:e=>C({...i,environment:e===`company`||e===`differences`?e:`shubham`}),className:`h-full min-h-0`,children:[(0,$.jsx)(`div`,{className:`flex shrink-0 justify-center px-2`,children:(0,$.jsx)(X,{"aria-label":r(`web.features.environment`,`Environment`),className:`w-full max-w-sm`,children:[`shubham`,`company`,`differences`].map(e=>(0,$.jsx)(te,{value:e,className:`min-w-0`,children:m[e]},e))})}),(0,$.jsx)(Y,{value:`shubham`,className:`min-h-0`,children:e===`features`?(0,$.jsx)(an,{environment:`shubham`,navigate:n}):(0,$.jsx)(Xt,{})}),(0,$.jsx)(Y,{value:`company`,className:`min-h-0`,children:e===`features`?(0,$.jsx)(an,{environment:`company`,navigate:n}):(0,$.jsx)(at,{})}),(0,$.jsx)(Y,{value:`differences`,className:`min-h-0`,children:e===`features`?(0,$.jsx)(ft,{}):(0,$.jsx)(ot,{})})]})},e)),t[35]=m,t[36]=n,t[37]=i,t[38]=r,t[39]=N):N=t[39];let P;return t[40]!==i.view||t[41]!==T||t[42]!==j||t[43]!==N?(P=(0,$.jsxs)(ne,{value:w,onValueChange:T,className:`h-full min-h-0 overflow-hidden`,children:[j,N]}),t[40]=i.view,t[41]=T,t[42]=j,t[43]=N,t[44]=P):P=t[44],P}export{sn as default};