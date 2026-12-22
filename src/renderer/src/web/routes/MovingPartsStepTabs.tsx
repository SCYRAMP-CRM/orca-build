import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { MovingPartsDiagram } from './MovingPartsDiagram'
import {
  plannedStepCaptions,
  plannedStepEntries,
  type PlannedStep
} from './moving-parts-planned-steps'

export type MovingPartsStep = 1 | 2 | 3 | 4 | PlannedStep

type MovingPart = { title: string; description: string }

function stepEntries(step: MovingPartsStep, t: Translate): MovingPart[] {
  switch (step) {
    case 1:
      return [
        {
          title: t('web.movingParts.build', 'Build'),
          description: t(
            'web.movingParts.buildDescription',
            'A new Orca build is published to the GitHub repository SCYRAMP-CRM/orca-build. Press Update in Orca to install it on this PC.'
          )
        },
        {
          title: t('web.movingParts.subscription', 'Subscription'),
          description: t(
            'web.movingParts.subscriptionDescription',
            'If you sign out of the account you use for Claude or Codex, that provider loses access to its subscription on this PC until you sign back in with your email.'
          )
        }
      ]
    case 2:
      return [
        {
          title: t('web.movingParts.samCrmFrontend', 'SamCRM frontend'),
          description: t(
            'web.movingParts.samCrmAvailabilityDescription',
            'If SamCRM does not load, check that your Orca build includes the SamCRM frontend and that the CRM service is reachable.'
          )
        },
        {
          title: t('web.movingParts.crmSignIn', 'CRM sign-in'),
          description: t(
            'web.movingParts.crmSessionDescription',
            'Sign in again if your CRM session expires. If the workspace stays locked, check that your CRM account has access.'
          )
        }
      ]
    case 3:
      return [
        {
          title: t('web.movingParts.assignedSubscriptions', 'Subscription assignments'),
          description: t(
            'web.movingParts.assignmentChangesDescription',
            'Your CRM administrator can change which Claude and Codex subscriptions you can use. Ask them to check any missing assignment.'
          )
        },
        {
          title: t('web.movingParts.usagePage', 'Usage page'),
          description: t(
            'web.movingParts.usagePageDescription',
            'To be executed: pick a person and choose where they may use Claude or Codex, on any computer where they sign in or only on ticked computers; others are refused. It shows usage per person, computer, subscription and project. It also hands out a Claude or Codex sign-in token from CRM, by person or by computer, with a plain notice of the provider-terms risk next to the switch (off until you switch it on), and moves to the next subscription when one runs out. Built and tested privately, not on AWS or released.'
          )
        },
        {
          title: t('web.movingParts.usagePath', 'Usage page: computer to CRM'),
          description: t(
            'web.movingParts.usagePathDescription',
            'To be executed: the Orca computer registers itself and keeps a CRM device key protected by Windows.'
          )
        },
        {
          title: t('web.movingParts.usageRecords', 'Usage page: CRM records'),
          description: t(
            'web.movingParts.usageRecordsDescription',
            'To be executed: orca_devices, orca_access, orca_access_devices and orca_usage; for hand-out also orca_handout_subscriptions, orca_handout_choices and orca_handout_log. A token is never in these; it stays in the AWS secret store.'
          )
        },
        {
          title: t('web.movingParts.usageConnector', 'Usage page: Orca connector'),
          description: t(
            'web.movingParts.usageConnectorDescription',
            'To be executed: /orca-crm/access, /orca-crm/usage and /orca-crm/handout. A token passes only from CRM to the one chat that starts.'
          )
        },
        {
          title: t('web.movingParts.usageRuntime', 'Usage page: what Orca reads'),
          description: t(
            'web.movingParts.usageRuntimeDescription',
            'To be executed: Orca reads the Claude and Codex chat logs and sends token totals only.'
          )
        },
        {
          title: t('web.movingParts.providerAvailability', 'Provider availability'),
          description: t(
            'web.movingParts.providerAvailabilityDescription',
            'If an assigned provider cannot start a chat, check whether the provider is available and the subscription is active.'
          )
        },
        {
          title: t('settings.drive.google', 'Google Drive'),
          description: t(
            'web.storage.manualDiagram',
            'Manual file access. Chat sync comes in Step 6.'
          )
        },
        {
          title: t('web.movingParts.storageFolder', 'Orca Data'),
          description: t(
            'web.movingParts.proposedStorageDescription',
            'The proposed local folder would hold chats, bots and memory, attachments, settings, and terminal history on this PC.'
          )
        },
        {
          title: t('web.movingParts.storageProviderHistories', 'Native provider histories'),
          description: t(
            'web.movingParts.linkedHistoryDescription',
            'Claude and Codex histories would stay in their native locations and be linked initially. Resuming a chat still needs its provider history and launch context.'
          )
        }
      ]
    case 4:
      return [
        {
          title: t('web.movingParts.shubhamAlterBuild', 'Build on Shubham Alter'),
          description: t(
            'web.movingParts.plannedBuildActionDescription',
            'Install the released Orca Build on Shubham Alter or update the copy already on that PC before testing.'
          )
        },
        {
          title: t('web.movingParts.localChatTesting', 'Local chat testing'),
          description: t(
            'web.movingParts.localChatTestingDescription',
            'Sign in with an authorized CRM account. Test local chats on Shubham Alter using the Claude and Codex provider accounts assigned in CRM.'
          )
        }
      ]
    default:
      return plannedStepEntries(step, t)
  }
}

function stepCaptions(step: MovingPartsStep, t: Translate): string[] {
  switch (step) {
    case 1:
      return [
        t(
          'web.movingParts.appDescription',
          'Orca Dev and Build run on this PC. The in-app Update button updates the installed Orca app.'
        ),
        t(
          'web.movingParts.chatDescription',
          'Orca manages chats that run on this PC. Sign in manually with your email in each provider’s sign-in flow on this computer. Codex and Claude chats use their respective connected subscriptions.'
        )
      ]
    case 2:
      return [
        t(
          'web.movingParts.crmDescription',
          'Bring the full SamCRM frontend into Orca so people can use SamCRM pages and tools from the same app with their CRM sign-in.'
        )
      ]
    case 3:
      return [
        t(
          'web.movingParts.crmSubscriptionsDescription',
          'Assign access to Claude and Codex in CRM. Use the signed-in CRM identity to determine which subscriptions each person can use in Orca.'
        )
      ]
    case 4:
      return [
        t(
          'web.movingParts.buildTestDescription',
          'Install the Build on Shubham Alter, sign in to CRM, and test chats with the assigned Claude and Codex subscriptions.'
        )
      ]
    default:
      return plannedStepCaptions(step, t)
  }
}

export function MovingPartsStepTabs({
  step,
  title
}: {
  step: MovingPartsStep
  title: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Tabs defaultValue="diagram">
      <TabsList
        aria-label={t('web.movingParts.stepTabs', 'Step {{number}} — {{title}}', {
          number: step,
          title
        })}
      >
        <TabsTrigger value="diagram">{t('web.movingParts.diagram', 'Diagram')}</TabsTrigger>
        <TabsTrigger value="moving-parts">
          {t('web.routes.movingParts', 'Moving Parts')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="diagram">
        <MovingPartsDiagram step={step} />
        <div className="mt-4 space-y-3 text-left text-sm leading-relaxed">
          {stepCaptions(step, t).map((caption) => (
            <p key={caption}>{caption}</p>
          ))}
        </div>
      </TabsContent>
      <TabsContent value="moving-parts">
        <dl className="divide-y divide-border rounded-xl border border-border bg-card text-card-foreground">
          {stepEntries(step, t).map(({ title: entryTitle, description }) => (
            <div key={entryTitle} className="space-y-1 px-4 py-4 sm:px-6">
              <dt className="text-sm font-semibold">{entryTitle}</dt>
              <dd className="text-sm leading-relaxed">{description}</dd>
            </div>
          ))}
        </dl>
      </TabsContent>
    </Tabs>
  )
}
