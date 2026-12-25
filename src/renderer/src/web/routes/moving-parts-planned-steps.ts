import type { Translate } from '@/i18n/use-translate'

/** Steps 1 to 7 are Christopher mode; Agentic mode starts here. */
export const FIRST_AGENTIC_STEP = 8

/** The steps after the four that already have screens: the rest of Christopher, then Agentic. */
export type PlannedStep = 5 | 6 | 7 | 8 | 9 | 10

type MovingPart = { title: string; description: string }

export function plannedStepTitles(t: Translate): Record<PlannedStep, string> {
  return {
    5: t('web.movingParts.namesTitle', 'Chat and workspace names in the database'),
    6: t('web.movingParts.storageStepTitle', 'Add object storage and show what is synced'),
    7: t('web.movingParts.forkTitle', 'Fork anyone’s chat from its synced copy'),
    8: t('web.movingParts.computersTitle', 'Find your computers running Orca'),
    9: t('web.movingParts.continueTitle', 'Continue a chat from a different machine'),
    10: t('web.movingParts.botsTitle', 'Bots and skill injection into chats')
  }
}

export function plannedStepShortTitles(t: Translate): Record<PlannedStep, string> {
  return {
    5: t('web.movingParts.namesShort', 'Names in database'),
    6: t('web.movingParts.objectStorage', 'Object storage'),
    7: t('web.movingParts.forkShort', 'Fork a chat'),
    8: t('web.movingParts.computersShort', 'Your computers'),
    9: t('web.movingParts.continueShort', 'Continue a chat'),
    10: t('web.movingParts.botsShort', 'Bots and skills')
  }
}

export function plannedStepEntries(step: PlannedStep, t: Translate): MovingPart[] {
  switch (step) {
    case 5:
      return [
        {
          title: t('web.movingParts.chatName', 'Chat name'),
          description: t(
            'web.movingParts.chatNameDescription',
            'The database keeps the name of each chat.'
          )
        },
        {
          title: t('web.movingParts.workspaceName', 'Workspace name'),
          description: t(
            'web.movingParts.workspaceNameDescription',
            'The database keeps the name of the workspace that holds the chat.'
          )
        },
        {
          title: t('web.movingParts.namesPath', 'Computer to CRM'),
          description: t(
            'web.movingParts.namesPathDescription',
            'To be executed: you sign in to the CRM on a computer’s Orca screen, and that computer then sends its list to your account. It keeps a copy and sends changes when it is back online. A computer linked earlier with a one-time code keeps sending.'
          )
        },
        {
          title: t('web.movingParts.devicesUnderName', 'Devices under your name'),
          description: t(
            'web.movingParts.devicesUnderNameDescription',
            'To be executed: the device name is saved with each chat. The computer is registered under the CRM user when the person presses “Add this device” in Orca web after signing in, and again whenever a chat of that computer is created. The User-wise devices page in Orca’s own CRM tab lists them by person; the same page is also planned inside SamCRM itself (its own sidebar option, built and tested privately, not live). No polling, no online or offline state (that stays in Step 8), and no SamCRM front-end change. The earlier plan of a grant that each computer asked for every 10 seconds is dropped.'
          )
        },
        {
          title: t('web.movingParts.namesOnly', 'Names only'),
          description: t(
            'web.movingParts.namesOnlyDescription',
            'The database keeps the two names, with the chat’s ID, its computer and when it was last active. Chat messages do not go in the database.'
          )
        }
      ]
    case 6:
      return [
        {
          title: t('web.movingParts.objectStorage', 'Object storage'),
          description: t(
            'web.movingParts.objectStorageDescription',
            'Google Drive holds the JSONL file of each synced chat.'
          )
        },
        {
          title: t('web.movingParts.localAndSynced', 'Local and synced'),
          description: t(
            'web.movingParts.localAndSyncedDescription',
            'The chat is on this computer and its JSONL file is also on Drive.'
          )
        },
        {
          title: t('web.movingParts.localOnly', 'Local only'),
          description: t(
            'web.movingParts.localOnlyDescription',
            'The chat is on this computer and has no copy on Drive.'
          )
        },
        {
          title: t('web.movingParts.stillOpen', 'Still to decide'),
          description: t('web.movingParts.syncOpenDescription', 'Which chats sync, and when.')
        }
      ]
    case 7:
      return [
        {
          title: t('web.movingParts.syncedSource', 'Synced copy'),
          description: t(
            'web.movingParts.syncedSourceDescription',
            'Forking reads the JSONL file on Drive, so the chat has to be synced first.'
          )
        },
        {
          title: t('web.movingParts.anyonesChat', 'Anyone’s chat'),
          description: t(
            'web.movingParts.anyonesChatDescription',
            'You can fork another person’s synced chat, not only your own.'
          )
        },
        {
          title: t('web.movingParts.yourFork', 'Your fork'),
          description: t(
            'web.movingParts.yourForkDescription',
            'You get your own copy to continue. The original chat is not changed.'
          )
        }
      ]
    case 8:
      return [
        {
          title: t('web.movingParts.compare.presence.registration.name', 'Registration'),
          description: t(
            'web.movingParts.registrationDescription',
            'Each Orca installation registers under the signed-in CRM user with its own installation ID.'
          )
        },
        {
          title: t('web.movingParts.compare.presence.orcaRunning.name', 'Orca running'),
          description: t(
            'web.movingParts.orcaRunningDescription',
            'Orca sends a heartbeat while it runs. A computer can be online while Orca is closed, so being online is not enough.'
          )
        },
        {
          title: t(
            'web.movingParts.compare.presence.unexpectedDisconnect.name',
            'Unexpected disconnect'
          ),
          description: t(
            'web.movingParts.disconnectDescription',
            'Old heartbeats expire, so a computer that drops off stops showing as running.'
          )
        },
        {
          title: t('web.movingParts.compare.presence.readyForChat.name', 'Ready for chat'),
          description: t(
            'web.movingParts.readyForChatDescription',
            'Running does not mean ready. Check access and that chats can run before offering a computer.'
          )
        }
      ]
    case 9:
      return [
        {
          title: t('web.movingParts.findChat', 'Find the chat'),
          description: t(
            'web.movingParts.findChatDescription',
            'Pick it by the chat name and workspace name from Step 5.'
          )
        },
        {
          title: t('web.movingParts.originalComputer', 'Original computer'),
          description: t(
            'web.movingParts.originalComputerDescription',
            'You continue the same chat where it already runs, so Orca must be running there. A Step 7 fork makes a separate copy instead.'
          )
        },
        {
          title: t('web.movingParts.stillOpen', 'Still to decide'),
          description: t(
            'web.movingParts.stillOpenDescription',
            'How the two computers connect: Serverless or Headscale.'
          )
        }
      ]
    case 10:
      return [
        {
          title: t('web.movingParts.bots', 'Bots'),
          description: t(
            'web.movingParts.botsDescription',
            'Different bots, each with its own things, can be used from a chat.'
          )
        },
        {
          title: t('web.movingParts.skillInjection', 'Skill injection'),
          description: t(
            'web.movingParts.skillInjectionDescription',
            'A new chat looks up its bot, fetches that bot’s files and adds its skills into the chat.'
          )
        },
        {
          title: t('web.movingParts.botDatabase', 'In the database'),
          description: t(
            'web.movingParts.botDatabaseDescription',
            'Bot names, owners, which skills each bot has, versions and who may use them. Each record points to its file.'
          )
        },
        {
          title: t('web.movingParts.botDrive', 'On Google Drive'),
          description: t(
            'web.movingParts.botDriveDescription',
            'Skill files, bot memory notes and attachments.'
          )
        },
        {
          title: t('web.movingParts.botLocalCopy', 'When Drive is down'),
          description: t(
            'web.movingParts.botLocalCopyDescription',
            'A local copy of the files keeps a chat working.'
          )
        }
      ]
  }
}

export function plannedStepCaptions(step: PlannedStep, t: Translate): string[] {
  switch (step) {
    case 5:
      return [
        t(
          'web.movingParts.ownComputerIdentity59',
          'Cloudflare would serve static files. Orca would start and render in the viewing browser without a cloud workspace or an online target PC. Step 5 would verify the CRM user and organization. Sign-in and offline status can appear before authorization. Withhold protected content until access is verified. A read-only device list grants no terminal control.'
        ),
        t(
          'web.movingParts.androidRowOrder',
          'Workspace and bot grips are live on local Dev only. Each computer stores the order in its existing workspace and bot ranks. A saved workspace move switches sorting to Manual. Sessions and CRM links have no grip. Browser checks used the Android Web view scripts. Build rollout and a physical Fold check are pending.'
        ),
        t(
          'web.movingParts.namesCaption',
          'The chat name and workspace name are kept in the CRM database (Neon), reached through the SamCRM backend on AWS (Lambda, Mumbai). The backend is live and checked. Planned, waiting for a release: the All chats page is removed and sign-in sits under the Devices list on the Orca screen. Connecting two computers with a real CRM sign-in is still to be checked. Executed and checked: the normal /orca list shows every computer’s chats, with the device name next to each thread (live on Dev and Build on 17 Dec 2026; your real two-computer and phone check is still pending). Executed and checked: another computer’s chats sit inside the project of the same name, with their own device name; the CRM table has one new column for the project name, and Build release 0445c50d sends it (the laptop needs Update; your real two-computer check is still pending). Executed and checked: a Projects / Devices switch at the top of the web chat list (live on Build release 0a3af757 as a first version). Executed and checked on Dev on 18 Dec: the sidebar rework, with one Projects list (no Other computers block; other computers’ threads inside projects or in groups of their own that fold like projects; same-named projects never merged), Devices grouping by computer, then project, then thread, the device name on every thread, and the phone fold buttons working in the Android Web view (app 0.0.90 and 0.0.91 unchanged). The sidebar is live on this PC in Build 6986f92b. Isolated checks kept a project called no-project-name separate from unassigned threads in both views. Built and checked in a private copy on 19 Dec (not live): every Bots row including Lead Bot, every thread and each thread header names the computer it runs on, apart from the viewing device, with two same-named computers told apart by a short id (the main Android app’s bot rows on the paired computer are still to be done); pressing another computer’s chat opens it in the same tab (built privately); one page holding both computers at once is a large change, not started. Executed and checked: the Android Preview app (0.0.89-preview.11, live on the private channel) has a Projects | Devices switch with the device name below every thread, for the computers the phone is paired with (your update and phone check are still pending). To be executed: the computers the phone is not paired with need a small server change (the phone cannot read the CRM chat names yet). To be executed: Devices under your name. The device name is saved with each chat; a computer is registered under the CRM user when the person presses “Add this device” in Orca web and when a chat is created; the User-wise devices page in Orca’s own CRM tab lists them by person. No polling, and no online or offline state (that stays in Step 8); continuing a chat on another computer stays in Step 9; forking from the JSONL file stays in Step 7. Built and tested privately; nothing is live yet.'
        ),
        t(
          'web.movingParts.pageSearchTypography',
          'Search pages and Space Grotesk are live on local Dev and PC Build 7de1ee21. Navigation and chat load the bundled font. Code and terminal fonts stay independent. The main Android channel offers 0.0.94 (58). Physical Fold checks are pending.'
        ),
        t(
          'web.movingParts.sidebarGroupingTrial',
          'Executed and checked on local Dev only. Narrow chat lists use the current Floors or Devices heading as a menu. The two choices and device names stay the same. Wide desktop lists keep both buttons. A separate fix keeps the list from moving sideways on reversing swipes and makes room for the Bots controls. Bots and Floors each use one line with the plus buttons aligned. More keeps options and collapse all available. Search stays visible when it fits. The folded section stays above the bottom bar. Touch simulations with Android 0.0.93 (57) saved 88 dp across both headings in the 34% Desktop pane versus Build f2febce8. This trial is outside the phone release. A physical Fold check is pending.'
        ),
        t(
          'web.movingParts.androidWebView',
          'Executed and checked on this PC. Build f2febce8 keeps the Web view header and controls steady while scrolling. The stable Android channel offers 0.0.93 (57), verified by downloading it over HTTPS and checking its signature and contents. Screen and touch interactions were simulated. Installation and real phone checks are pending. On wide windows the chat list stays beside the conversation. One grip changes the list width and another divides the space between Bots and Floors. Those preferences and both Scale settings stay on the phone. CRM uses the existing Dev page or Android’s SamCRM screen. Notes uses the private notebook and its own sign-in. Android now reserves the status area above the page, turns off page stretch and avoids rebuilding touch styles as chat messages appear. In browser tests the page stopped at both ends and the transcript stayed visible during fast swipes. A completely black screen was not reproduced. Fold checks are pending.'
        ),
        t(
          'web.movingParts.crmOnThisPc',
          'To be executed, not live: the CRM served from this PC. A private service on the PC runs the SamCRM front end built from your local folder and talks to the AWS CRM backend with your own CRM sign-in; the Orca web app and the Android Web view open it in place, framed from its own address (a second port of this PC, so it is a different browser origin from Orca). No Vercel and no Orca Dev. Nothing is released yet.'
        ),
        t(
          'web.movingParts.floorsRename',
          'Floors, the new name for Projects: the wording is live on local Dev only. Build, the laptop and the phone are to be executed. The compatibility code is tested on synthetic profiles with old and new clients, and also on real test servers in a private copy (new server, released server, old and new command-line clients: create, read, edit, restart and roll back agreed). The deeper internal rename, its combination with the Agents work and a debug-signed Android test package are planned and exist only in private copies. No profile was migrated. A Floor keeps its Project id, and a CRM Project stays a CRM Project; Orca never links the two by name.'
        )
      ]
    case 6:
      return [
        t(
          'web.movingParts.agentStorage',
          'Planned agent storage keeps tests, temporary files and rebuildable caches on the user’s computer. Only selected finished files belong in OVH object storage. The user chooses where to save local results.'
        ),
        t(
          'web.movingParts.storageCaption',
          'Add object storage on Google Drive, and show each chat as local and synced, or local only. This is planned, not built yet.'
        )
      ]
    case 7:
      return [
        t(
          'web.movingParts.forkCaption',
          'Fork anyone’s chat from its synced JSONL file on Drive. This comes after the device list in Step 5. It is planned, not built yet.'
        )
      ]
    case 8:
      return [
        t(
          'web.movingParts.ownComputerTarget93',
          'Route desktop and phone connections to the registered computer the signed-in user selects. Check authorization for that computer. Show offline when it is unreachable and keep the selection. Handle reachability changes without polling or silently falling back to another computer.'
        ),
        t(
          'web.movingParts.computersCaption',
          'Agentic mode starts here. Orca detects which of the signed-in user’s computers are running Orca, online or offline. The device list in Step 5 only records which computers a person has; it says nothing about online or offline. This is planned, not built yet.'
        ),
        t(
          'web.movingParts.compare.presence.note',
          'A PC may be online while Orca is closed. Count each installation once, even with several windows open.'
        )
      ]
    case 9:
      return [
        t(
          'web.movingParts.ownComputerRun113',
          'Install the proposed connector once with explicit consent. The selected PC would check each capability and run agents, terminals and permitted file operations locally. History and caches stay there. External AI providers may process model requests. Sync and sharing each require an explicit choice. After the host browser closes, only separately approved background work could continue while the PC stays reachable. Remote desktop requires its own permission. Transport remains undecided. Test two users on separate selected PCs while the Orca owner PC is off. Consider WebAssembly only for a measured browser bottleneck.'
        ),
        t(
          'web.movingParts.continueCaption',
          'Continue a chat from a different machine. You pick it by name, and the computer where it runs does the work. This is planned, not built yet.'
        )
      ]
    case 10:
      return [
        t(
          'web.movingParts.originals136',
          'Planned for item 136. The host checks the owner, organization, agent instance and Floor before reading visible messages from the local journal. It quotes relevant excerpts on each turn and checks access again for every source and page. Engram keeps saved decisions. Quick, worker conversations and drafts stay separate. Windows Build ba64b555 is installed and healthy. Shared recall and access to original messages passed isolated tests. Live checks are pending.'
        ),
        t(
          'web.movingParts.homeActions134',
          'Build 6d8ecdea uses the same operation to add a Home chat from either menu. It verifies the agent and chat, refreshes the sidebar and opens the new conversation. A retry reuses the original request.'
        ),
        t(
          'web.movingParts.botTransfer152',
          'Planned for item 152. The owner will review the exact identities, access and record inventory. Pause writers and callbacks, test a consistent restore and require every enrolled device to confirm its draft routes before and after the move. Verify both Homes and the selected conversation after restart. Preserve chat IDs, attachments, provider history, author and reply routing, tasks and dispatches without copying credentials or granting access. Two paired devices acknowledged the draft handoff in private testing. The destination Home stays separate. Live retry is on hold. Any later template name change requires a separate review. Test reversible removal from the active list independently of transfer. Receive a background reply, reload, reopen the same quotations session beside Architecture Home and switch back. Preserve the original ID, history, separate drafts, attachments and all nine Pascal items. Check OpenCode availability for Architecture and keep the Codex Home of Design Bot separate. No live Home was created. No conversation was closed or moved on this PC. Corrected v2 at 71bc0f7e passed 45 of 46 checks. Six Windows fixtures reported EBUSY during cleanup in the unit test group. The file holder is unconfirmed. The focused rerun at 56ccbd15 passed all 15 tests. One of six suites still reported EBUSY during cleanup of the temporary user profile, so the run exited with code 1. The paired fixture dea1890f reopened the original conversation after a synthetic background reply. Guarded rollback passed. The later private test 33719dea included the missing linked-worker reader. All nine Pascal items survived. Eight worker references matched while visible, in the background and after reopening. All nine matched after synthetic transfer and restore, including the test successor. All three backups reopened independently (e2921). Drafts and six protected links stayed intact. The separate 094e9eb1 witness passed once without reproducing EBUSY. A checkpoint worker exited late and a mail import outlasted teardown. The original lock holder is unknown. Test-only cleanup and stock startup checks remain pending. No live conversation was closed or moved.'
        ),
        t(
          'web.movingParts.isolatedAws47',
          'The isolated AWS check still needs test credentials, a separate database and a cost review.'
        ),
        t(
          'web.movingParts.deviceLabels79',
          'Use the CRM device name as a fallback. Native labels on paired devices still need verification.'
        ),
        t(
          'web.movingParts.parkedPwa80',
          'The PWA remains parked. Use the existing Android Web view.'
        ),
        t(
          'web.movingParts.mobileRelease88',
          'Mobile source stays in Dev and APKs stay in local release folders. Publish the actual mobile Web build and verification results with each offer. The phone terminal trial remains parked.'
        ),
        t(
          'web.movingParts.pcCrm92',
          'The PC-hosted CRM rollout is on hold for authentication and embedded browser checks. Scoped CRM sign-in remains planned.'
        ),
        t(
          'web.movingParts.deviceControl93',
          'Administrators should see devices in their own organization. Only device owners should edit their devices. Refresh on changes without polling.'
        ),
        t(
          'web.movingParts.resumeAgent96',
          'Reopen the last authorized agent for this device and account. Fall back to Orca Bot only when access is confirmed.'
        ),
        t(
          'web.movingParts.prewarm102',
          'Keep existing Web view prewarming and reconnect behavior. A foreground service is deferred.'
        ),
        t(
          'web.movingParts.storage113',
          'Storage controls are still private. Availability depends on installation and verification on this computer. On this PC, route new runs to orca-dev/Testing Environment or orca-build/Testing Environment under Desktop/Transfer One/bholeshubham92. Preserve the path relative to AppData/Local under the matching project’s destination. Leave former test roots unused. Use only shallow directory names and existing records to identify the project. Only Home 2 may rename an owner-released test directory on the same volume. Keep mixed or active trees reserved until the exact child is released and its jobs and references are retargeted. Keep Source Code, unmerged work, evidence, real data, deliverables, live profiles, the runtime and rollback assets separate. Each project’s Final Files/Move Records/Layout and recovery.md documents earlier batches. Per-user setup, clean recreation and cleanup across Windows Build remain Planned.'
        ),
        t(
          'web.movingParts.windowsRuntimeProfile156',
          'Planned for item 156. The shared Windows runtime profile would change from dev to main. The project’s main checkout, worktrees, Dev source and URLs stay in place. Resolve each Windows user’s own profile. Fresh installs default to main. Preserve explicit profiles, including christopher. The retry used synthetic Windows profiles only. It checked user isolation, refusal of other users’ paths and database restoration and reversal. It did not switch this PC’s live profile. Verify the supported launcher with separate user roots and a path with spaces. Test upgrades from dev alone, an existing main and an empty main beside populated dev. Stop on two populated stores or any ambiguity. Check that the launcher, both frontends and updater use one store. Verify stored paths, bot homes, settings, startup, restore, interrupted upgrade and rollback. Reopen the same chats, history, attachments, memory, items, bots and workspaces in both versions. Only this PC is authorized for a future switch. Require an independent coordinator outside the profile, an idle process and writer check, a fresh three-minute warning before restart and no interruption of active turns.'
        ),
        t(
          'web.movingParts.helper153',
          'The existing signed 0.0.94 helper still needs separate clearance.'
        ),
        t(
          'web.movingParts.updateContinuity148',
          'Planned continuity for compatible Windows releases. A separate session host keeps the running provider, worker and terminal. The replacement verifies ownership, resumes after the saved event number and accepts each message or approval once. A missing session, uncertain delivery or incompatible release requires a protected idle window.'
        ),
        t(
          'web.movingParts.windowsNativeMcp3',
          'Planned for item 3. Check Windows CLI command and option parity, persistent native MCP calls, manual compatibility and Codex and Claude discovery. A private build on 21 December gives agents MCP routes for every Orca command they should run, measured 3 to 40 ms per call against 250 to 600 ms per command, and builds the server to its own mcp folder. Installed in Build 757f61ea with the 22 December release (it holds the MCP folder with the server and its tool list), by the owner’s Update at 15:34 IST. Not Executed until a real MCP call has been made against Build. Keep the item 31 cancellations in effect.'
        ),
        t(
          'web.movingParts.ownerHome155',
          'Planned for item 155. Add Home comes first. Check the current session, owner, organization, runtime and device on each request. Reuse the same request key on retry. Quick needs an authenticated host with read-only lookup. Missing or revoked access must stay visible. Public Windows Build 8a3779e7 includes Add Home and host identity checks. Private sign-in tests used a simulated CRM account. The actual CRM connector, Windows startup and local owner binding still require their own approval and rehearsal. Verify live Add Home and Quick after installation. Template setup is a separate operation.'
        ),
        t(
          'web.movingParts.agentPages151',
          'Planned for item 151. The sidebar will show each agent once. Overview will show the instances you can access. Old Instances links will open Overview, with no separate Instances tab. Template creation will include the first instance and reuse the same request on retry. 1Cal, Content Creation and Lead Bot are linked in place. Architechture and Design Bot remain separate during transfer review. Until registration, Design Bot will appear as pending with its existing Home. Show a loading state during brief access refresh, restore authorized chats automatically, and keep real failures and revoked access visible. The first isolated check passed 26 targeted tests. With links already in place, all 18 paired views passed on isolated 1bc6a009. In e2726 and e2727 the owner approved ongoing protection for Orca Bot only. Index only items 151 through 154. Keep 155, 156 and every later unlisted task private and unindexed. Preserve the original creator, chat, instance and template attribution, including an empty template reference. The original setup stopped when an extra item was present. Both versions kept the unlisted tasks private in isolation with the rule enabled. Public Build 8a3779e7 includes the Agents page and supports the protected setup. All six links were verified only with synthetic data. Publishing the update did not change the three existing links on this PC. Live template setup is separate from updater recovery. After a verified installation, check the profile, backup, existing IDs and scoped dry run. Register the existing Design Bot only if its registry entry is missing. Verify six in-place links and unchanged permissions. Index only Orca Bot items 151 through 154. Keep 155, 156 and every later unlisted task private and unindexed. Item 112 proposes Memory/Raw and Memory/Consolidated for each instance on its user’s Windows PC. Templates would hold Memory/Consolidated only. Record only authorized conversations and observable events, excluding private reasoning. Proposed timing is immediate local recording, local consolidation every 30 minutes and a template refresh daily at 03:00 IST or on manual request. Process only changes, deduplicate, catch up after offline periods and retain versions for recovery. Trusted owner instances could contribute within existing access and sharing limits without per-memory prompts or a separate privacy filter. Unfiltered summaries can contain personal data. A disclosed one-time opt-in for other users remains undecided. All memory features and schedules remain Planned. No collection or transfer is authorized.'
        ),
        t(
          'web.movingParts.ownerTemplates141',
          'Planned for item 141. The owner selects existing Agent Instances by ID. Each gets a private version 1 template with its provider engine and fresh instructions. The original keeps its chats, Floors, settings and permissions. The host checks access before counting or showing rows and keeps unused built-in suggestions out of search and lists. Windows Build ba64b555 is installed and healthy. On this PC, 1Cal, Content Creation and Lead Bot now link to private templates. Their original IDs, settings, chats, access and Floor links stayed the same. The full roster is still pending.'
        ),
        t(
          'web.movingParts.firstHome138',
          "Planned. The host checks access and opens the owner's registered Home. It creates a Home only when it confirms none exists. It reserves one ID so simultaneous taps and retries open the same chat. If Home is unavailable, you can retry without creating a replacement. After 1e1b308e failed to prepare, this PC updated from 6d8ecdea to ba64b555 at 1:19 PM IST on 20 December. The Web health check passed. First Home has only been tested in isolation. On installed Build ba64b555, the owner reports that tapping the Architecture name still opens the ordinary conversation. A read-only check found no registered Home. The separate Home Chat action and a potential fix are under private investigation. In private tests, tapping an agent name opened its main Home on paired desktop and simulated Fold screens at 344 and 882 dp. The original conversation kept its history, draft and pending work. The private Web build passed rapid switching between chat rows at 344 and 882 dp and keyboard selection on desktop. Checks on the installed Build and a physical phone remain pending. Architecture navigation remains Planned. Verify that the agent name and Home Chat open the same independent Home. Switch back to the original quotations conversation after a reload and check both drafts, attachments and the original session ID. No live Home was created. No conversation was closed or moved on this PC. Corrected v2 at 71bc0f7e passed 45 of 46 checks. The unit test group failed during cleanup in six fixtures. In the modified paired fixture at dea1890f, the standard close action preserved the background route. After a synthetic reply, bots.chats.open reopened the exact original conversation ID beside Home and preserved drafts. The stock host and live navigation remain unverified. The live conversations are intact. In the modified private test 33719dea, the original bot reopened the same ordinary chat beside its independent Home. A different bot was refused. Two simulated clients retained all six drafts across four browser restarts, and linked work stayed readable in the background (e2922). Stock startup, real provider continuity and physical phone use remain unverified. No live chat changed. Build 8a3779e7, installed on 21 December, opens the main Home from the agent name and from Home Chat. Architecture had no Home in a read-only check that evening, and creating one there has not been tested."
        ),
        t(
          'web.movingParts.homePrefix140',
          'Planned for item 140. The host checks access before reading or saving a personal Home prefix. The same account sees it across devices. Chat IDs and numbers stay fixed when you reorder or merge chats. Build ba64b555 did not include the rename command. A separate private update passed Windows installation and rollback checks. Public Windows Build 8a3779e7 includes Rename Home Chat. This PC installed 8a3779e7 on 21 December. The command shows only on a browser set up as the owner in Agents. Live renaming and a physical phone check remain pending.'
        ),
        t(
          'web.movingParts.floorWorkers133',
          'One ORCA lead coordinates Android, CRM and Orca. The workspace hierarchy is saved on this PC. In Build 9d7e4f6d, Home can identify the matching lead, new workers are grouped by topic within their Floor and earlier work opens from History.'
        ),
        t(
          'web.movingParts.webViewKeyboard147',
          'Planned for item 147. In the Android Web view, Tab will update the draft and caret without asking the keyboard to open. Send will keep a closed keyboard closed, even if the message field still has focus. Tap the field or keyboard icon to type. The Tab and Send fix passed private browser tests. A check on 21 December found that installed Build 8a3779e7 does not include it. It still needs release and a physical phone check.'
        ),
        t(
          'web.movingParts.voice145',
          'Planned for item 145. In a private voice session, Orca sends only a recognized test question and matching sample notes to Claude Haiku 5.5. The page shows the sources and measures when you hear the first words and the answer. An interruption stops playback while each question keeps its own result. For item 149, the stock default CPU run and documented CPU retry both failed at the one-second Qwen3.5-4B warmup timeout. Separate diagnostics saw the first output at 1,575 ms and 1,488 ms with no worker error reported. The rebuilt Windows shared libraries at the same pinned revision, 6fae929, loaded and initialized warning-level logging without a model. The local WebSocket transcribed both synthetic questions correctly. The first utterance cancelled the startup greeting (R1) before playback. R2 and R3 completed, but neither answered the question. From speech end to the first rendered browser audio, R2 took 16.587 seconds and R3 took 28.699 seconds. In the quiet-start test, interrupting cleared old playback. The arithmetic question was recognized correctly, but the new reply still described clouds. The later local acoustic test reconnected successfully. Echo and nearby speech triggered false turns. No reply audio was rendered in the five 55-second observations. Item 146 used a separate six-pipeline comparison. The authenticated Haiku request returned HTTP 403 after an acknowledgment and before a spoken answer (e2914). No Fold gateway opened for that test. The owner selected the Galaxy Z Fold7 for item 149. The temporary challenge expired without admitting a phone page or verifying a secure WebSocket. At 15:06 IST only the dedicated mapping and gateway were removed (e2923). The old link expired. Physical verification needs a fresh coordinated window.'
        ),
        t(
          'web.movingParts.handsFreeDesktop158',
          'Planned for item 158. First, reuse the existing desktop voice path. Start once, detect turns automatically and resume listening after replies. Retain mute and explicit end, keep the model replaceable and measure response and interruption delays. Save ordered user and assistant turns in the same authorized chat, agent and Floor. Keep partial transcripts separate. Verify follow-ups, interruption, reconnect and reopen without duplicate turns. Only then add API support for multiple authorized read-only lookups per request. Acknowledge once, match results by turn and speak one combined answer. Prevent stale or duplicate replies after cancellation, correction or a slow or failed lookup. Hands-free desktop voice comes first. Implementation and private preview verification remain pending. The Fold7 selection for item 149 is separate. The Android APK or WebView decision comes later. Windows updater approval is independent.'
        ),
        t(
          'web.movingParts.voicePipeline170',
          'Planned for item 170. Bring the best voice setup into Orca: speech detection, transcription and voice run on this PC, and Claude Haiku or Codex writes the reply through your signed-in subscription, with no API key. Nothing is built into Orca yet. A private trial runs the Hugging Face speech-to-speech setup outside Orca. On 22 December its baseline, Parakeet transcription and the Kokoro voice with Claude Haiku, answered all 10 synthetic test questions with every word correct and typically began speaking 1.96 seconds after speech ended. Other transcription and voice choices still need timing and ranking.'
        ),
        t(
          'web.movingParts.releaseToProd163',
          'Item 163. Executed once at 15:19 IST on 22 December, on the owner’s word: Release to Prod published Dev revision 1b0bad08 to GitHub as one commit, 757f61ea, on top of f8a4e0a0, with no Dev history, 48,945 files and the Features page, Moving Parts and the CRM pages included. Source check 50 seconds, compile 3 minutes 22 seconds, packing check 10 seconds, publishing 28 seconds. Checked on GitHub, read only. The owner pressed Update at about 15:33:45 IST and Build now runs 757f61ea (state file: current 757f61ea, previous 8a3779e7; the update log says it was a plain switch to the compiled folder, nothing downloaded or compiled; the server answers with the matching page). The sidebar and reopen fixes and the MCP server are installed in Build but not Executed until checked on a phone or by a real call. The update-script fixes were not exercised by this switch and are not Executed. It is a desktop screen; Dev crashes on the owner’s phone.'
        ),
        t(
          'web.movingParts.updateWatcher163',
          'Planned for item 163. The owner said yes. The update script reuses the file watcher package already on this PC, so an update no longer needs the npm registry for it. It is in the Dev source and in the live update script, and passed on a private copy with npm blocked (update 202 seconds, rollback 29 seconds). Not Executed: the Update at 15:34 IST on 22 December only switched to an already compiled folder (no compile, no watcher download), so it did not exercise this. It stays not Executed until a compile uses it.'
        ),
        t(
          'web.movingParts.fastCheck163',
          'Built privately for item 163, not in use yet. A fast check command runs the same checks on a release candidate in one kept checkout, so packages, native modules and the test cache are reused, and a run that already passed on identical inputs is not repeated.'
        ),
        t(
          'web.movingParts.updateLockBaseline163',
          'Planned for item 163. The owner said yes. The update script compares the lock file by the packages it installs, not by the section that lists a dependency, and reads a downloaded release’s base commit from its release file, so Dev’s first release does not try to compile node-pty. Applied to the live update script at 14:52 IST on 22 December after a backup; it parses without errors. Not Executed: the Update at 15:34 IST on 22 December only switched to an already compiled folder (no compile), so it did not exercise this. It stays not Executed until a compile uses it.'
        ),
        t(
          'web.movingParts.updateProof163',
          'Planned for item 163. Built privately, not installed. One command runs the Windows update and rollback on a disposable copy of Build with its own ports, folders and mock release source. It passed with the installed updater on f8a4e0a0. Both prepared fixes are now in the live update script, which the Update at 15:34 IST on 22 December did not exercise: it only switched to a compiled folder.'
        ),
        t(
          'web.movingParts.levelDev163',
          'Item 163. Live on Dev screens since 22 December, 01:16 IST. Dev now holds everything in the Build source as well as its own work, so a new feature starts from one place. Dev runs on Build\'s server, so server changes, including the Orca MCP server, work only after a Build release. Releases come from Dev; after each one the release is recorded in Dev, and a fix made straight on Build is merged into Dev before the next one.'
        ),
        t(
          'web.movingParts.callHelperChat163',
          'Planned. Claude and Codex calls open a hidden helper chat beside yours, and the rule of one chat in a workspace refuses it, so Call does not connect. The fix would exempt only that helper chat and needs a Build release. It waits for the owner\'s decision.'
        ),
        t(
          'web.movingParts.reopenChat162',
          'Planned for item 162. After a long idle the web app and the Android Web view keep the open chat when the connection is not back yet, retry by themselves, and reopen the last chat if the page is rebuilt. The change is offered in Build as f8a4e0a08 (21 December, 23:30 IST) for the owner to install with Update. Tests and a browser check on a private test server passed. It was installed in Build 757f61ea by the owner’s Update at 15:34 IST on 22 December. Not Executed until checked on a phone.'
        ),
        t(
          'web.movingParts.sidebarLists165',
          'Planned for item 165. Installed in Build 757f61ea by the owner’s Update at 15:34 IST on 22 December; not Executed until checked on a phone. Proven on a private copy. Agent chat lists in the sidebar stay open or folded through a short reconnect and live updates. On a private copy of Dev with a private server, a simulated Fold at 344 and 884 wide passed 11 of 11 checks (the unfixed code failed 5 of 11), and the web type check, build and 50 sidebar and web tests passed. It reached Build through Release to Prod. It is not checked on a phone.'
        ),
        t(
          'web.movingParts.windowsUpdate148',
          'Planned for item 148. The Windows publisher stages the reviewed commit with a copy of the previous updater, rebuilds and verifies mobile web, tests startup and rollback, then checks the exact revision and file hashes again before sending it. The Web menu shows the failed step and checks the release again before retrying. Private revision 2294166 blocks stale checkouts. Tests verified the checkout identity even when the directory stayed the same and withdrew outdated update offers. Adopting the helper is a separate step. The private 43247c6 rehearsal verified the real daemon under copied adapters. A cold switch from the installed Windows predecessor still needs an idle window. Windows Build 8a3779e7 was published at 01:21:31 IST on 21 December 2026. At 01:23:37 IST the same-origin Chrome status check returned HTTP 200. The updater was idle. This PC still had ba64b555 installed and was offered 8a3779e7. Clean staging and a repeat stage passed. The owner approved an exception for this release alone. The upgrade from ba64b555, activation retry and rollback were untested. Installation or recovery may fail. Only the owner may authorize the installation. No automatic installation or restart. Windows servicing interrupted staging during the restart that began at 01:59:04 IST on 21 December. Installed ba64b555 is an ancestor of public 8a3779e7. No new push occurred. Protect the incomplete stage. Updater status returned HTTP 502 at 13:15:42 IST and port 16793 still had no listener at 13:46:57 IST. Item 142 e2845 covers guarded recovery only on this PC. The live operator depends on Build, so the review stopped before any attempt (e2852). The stock updater has no Check-only mode that leaves state untouched. It writes PID and log files, fetches updates and exposes Apply. At 14:02 IST the synthetic controller held real Windows process handles. It refused a wrong owner, stale process identity, boot or listener mismatch, active turn, held SQLite writer and competing successor. All test processes exited voluntarily. A simulated readiness failure triggered a graceful fallback. All eight synthetic files were restored and reopened, including three databases with committed write-ahead log changes. Actual PID reuse and packaged startup remain untested. Item 142 e2878 authorized private work only. Standalone Check and intercepted tests of the unchanged widget passed on desktop and both simulated Fold sizes. A separate isolated Check using public GitHub data reported 8a3779e7 at 14:52:39 IST with installation disabled. The private contract passed 38 denial cases, one-use owner admission and checks before and after delivery. The widget retains historical wording until the next status response. Live authenticated Check has not run. Install and Apply remain held. The incomplete stage is protected. A supported independent controller, graceful startup and recovery without forced termination, tested restore, a fresh warning and an idle window remain required. The earlier offer is historical. For item 148 the private guard rechecked state after taking the lock. It passed 57 refusal cases, committed one synthetic preparation claim and independently reopened the interrupted and preparing states. No retry ran. Permanent integration, the actual first cold transition, startup and rollback remain unverified. Installed: the owner pressed Update and this PC moved to Build 8a3779e7 at 17:10 IST on 21 December, with 14 recorded steps and no warnings. The served page was checked at 17:14 IST. An earlier attempt at 16:42 IST stopped at step 13 because the Windows file watcher download could not be verified. This replaces the earlier holds for this release. Retry after a failed switch and rollback remain untested. Planned: a private repair of the Windows updater checks the file watcher package against the release lock before anything changes, keeps an unfinished stage and keeps the failed step visible in the Build menu after a new check or restart. Small offline tests passed at 18:47 IST. The stage script has had a syntax check only and the new menu text has not been rendered. It is not installed.'
        ),
        t(
          'web.movingParts.androidPorts143',
          'Planned for item 143. The main Android app keeps the chat open while a separate Orca page checks access on the selected computer. The computer scans workspace ports, verifies the web page and checks the device again before streaming an isolated browser session. Only the image and input travel between screens. A computer without this stream shows an unavailable message. Build 8a3779e7 on this PC includes the Ports web page, but its server cannot stream previews. Android 0.0.95 (59) with the Ports menu is offered and not checked on the phone. Native streaming remains unverified.'
        ),
        t(
          'web.movingParts.androidSocket164',
          'Offered for item 164, not checked on the phone. With Socket on under Ports, an Android service with a notification keeps the app connected while the screen is off. It uses more battery. Turn it off in Ports or on the notification.'
        ),
        t(
          'web.movingParts.webViewFit132',
          'Build 42b36f54 fits the workspace above the bottom bar. The divider stays outside both scrolling sections. The two lists and chat scroll independently as the keyboard opens and closes.'
        ),
        t(
          'web.movingParts.phoneDivider131',
          'The divider stayed steady in 160 simulated layouts on historical Build 42b36f54. A physical Fold check is pending. The sidebar height and fixed controls set the divider limits. Opening the keyboard preserved the saved split in simulation. On 20 December, ba64b555 was public and installed. Keep search above the Agents and Floors tabs. Search agents and Search floors should each keep their own query, clear action and scroll position. Filtering out the active conversation must preserve it and its draft. Search pages stays separate. Test overlapping names and two queries on desktop and simulated Fold widths of 344 and 882 dp. Switch both ways, clear each query separately and check empty results, rapid typing and keyboard behavior. Private source c1adf784 on public Build 8a3779e7 retains Quick, Devices, Search pages and both search drafts. In the next measured test window, check both saved orders on desktop and at 344 and 882 dp. Inspect every painted frame and the final position with no added delay and a two-pixel tolerance. Orca Dev has Agents and Floors tabs since 22 December, one list at a time, each with its own search and scroll position. It is not in Build. Screen checks on desktop and Fold widths are pending, so this stays Planned.'
        ),
        t(
          'web.movingParts.newFloor129',
          'Public Build 31901f21 includes Floor creation and touch ordering. The bot host creates a folder and resolves its Floor ID. Assignment reuses the same lead on retry. Phone drag handles persist workspace and bot positions on their host and save note order through CRM. Home and lead rows use a local display preference.'
        ),
        t(
          'web.movingParts.quickConversation150',
          'Planned for item 150. On desktop and in the Android WebView, Quick above Home will open in the main chat area. The conversation will reuse the history, routing and access checks of the Quick dialog from item 137. Back will restore the previous chat and draft. Reconnecting will recheck access and restore the Quick draft. Opening Quick or reconnecting will not focus the composer or send anything. The dedicated Quick page is in public Windows Build 8a3779e7. Earlier private desktop and simulated Fold checks preserved the draft and delivered once to the original Home using a simulated provider. This PC installed 8a3779e7 at 5:10 PM IST on 21 December. Quick needs a browser set up as the owner in Agents. Two Quick questions were saved at 6:23 PM IST, but the screen used and its layout have not been checked, so this stays Planned.'
        ),
        t(
          'web.movingParts.persistentQuick137',
          'Planned Quick conversation. The host keeps questions, answers and request IDs separate for each organization, user and agent. It checks Floor access on each read and sends only the current topic to the selected chat. A retry checks the existing delivery before sending. Windows Build ba64b555 is installed and healthy. Quick history, routing and retries passed isolated tests. Live checks are pending.'
        ),
        t(
          'web.movingParts.quick126',
          'Quick appears above Home Chat and linked Floors. It routes questions to an authorized idle chat and returns the answer in Quick. In Build 9d7e4f6d, Check access verifies the current device before opening the composer. It never grants permission or sends a question.'
        ),
        t(
          'web.movingParts.merge139',
          'Planned merge review. The host checks the protected main Home or same-Floor lead and records the selected chat IDs in SQLite. A queued merge pauses new source messages across devices while approvals and running work finish. The host resumes after restart and checks access and membership again. One transaction links the history, moves responsibilities on quit, records the result and releases the source. A failed review never changes the destination.'
        ),
        t(
          'web.movingParts.mergeChats124',
          'Planned chat consolidation. Keep at least one Home and one lead per assigned Floor. Preview the merge, recheck permission and pending work, then link the original history to the continuing chat. Keep local drafts separate. Search the archived messages from Merged history.'
        ),
        t(
          'web.movingParts.parallelLeads',
          'Planned for one agent with many conversations. Keep Home chats and Floor leads under the agent. Show worker chats inside the Floor with their lead. Engram on the host stores shared decisions per owner, agent and Floor. Check access again on recall and keep drafts and conversation histories separate.'
        ),
        t(
          'web.movingParts.splitAnyChat174',
          'Item 174, in Dev, not yet in Build, not Executed. Split screen with any chat from any workspace was redone: no separate page and no sidebar entry. A Layout button in the bottom bar next to Search pages, only on the Orca screen and not on a phone-sized screen, splits the open chat in place into 1 to 6 columns with only thin dividers, no cards, frames or black areas. The open chat stays in the first column; each new column starts on a plain chooser and shows any chat of any workspace, kept when you open another workspace and saved in this browser only. Checked on a private server in light and dark with the same colour as the normal chat. Not checked: many live chats at once and a real phone.'
        ),
        t(
          'web.movingParts.botsCaption',
          'Use different bots and add their skills into chats. Storage is decided: records in the database, files on Drive, with a local copy. None of this step is built yet.'
        )
      ]
  }
}
