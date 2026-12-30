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

export { plannedStepCaptions } from './moving-parts-step-captions'
