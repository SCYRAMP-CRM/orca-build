import { useId } from 'react'
import { useTranslate } from '@/i18n/use-translate'

/** Where the dated decisions stand; Features carries the same states. */
export function MovingPartsStatus(): React.JSX.Element {
  const t = useTranslate()
  const headingId = useId()
  const items = [
    {
      title: t('web.movingParts.statusChristopher', 'Christopher mode switch'),
      state: t(
        'web.movingParts.statusChristopherState',
        'Removed from Dev and published out of the laptop Build. Your laptop needs Update to get that, and this is not confirmed there. The Christopher steps here stay as the plan.'
      )
    },
    {
      title: t('web.movingParts.statusOneChat', 'One chat per workspace'),
      state: t(
        'web.movingParts.statusOneChatState',
        'Live on this PC: every extra chat has its own workspace, and a second chat is refused or gets a new workspace. Published for the laptop, which needs Update; not confirmed there.'
      )
    },
    {
      title: t('web.movingParts.statusAgents', 'Agents page'),
      state: t(
        'web.movingParts.statusAgentsState',
        'Built and tested privately with made-up people and Floors. Not on Dev, Build or the laptop; needs your yes to release.'
      )
    },
    {
      title: t('web.movingParts.statusSteps', 'Steps 8 and 9'),
      state: t('web.movingParts.statusStepsState', 'Planned, not built.')
    },
    {
      title: t('web.movingParts.statusBots', 'Step 10: bot and skill storage'),
      state: t('web.movingParts.statusBotsState', 'Decided, not built.')
    },
    {
      title: t('web.movingParts.statusT3Voice', 'T3 Code with a voice layer'),
      state: t(
        'web.movingParts.statusT3VoiceState',
        'Planned. A private trial runs on this PC as a separate app; not Executed, a real microphone and phone are not yet checked.'
      )
    },
    {
      title: t(
        'web.movingParts.statusWacrm',
        'wacrm in Orca, its own backend, separate from the AWS backend'
      ),
      state: t(
        'web.movingParts.statusWacrmState',
        'Planned, not installed. A WhatsApp CRM with its own server and database, apart from the SamCRM AWS backend. Executed only when live and checked.'
      )
    },
    {
      title: t('web.movingParts.statusIssuesPanel', 'Issues panel beside the chat'),
      state: t(
        'web.movingParts.statusIssuesPanelState',
        'Built, not live yet. Ctrl+L shows the issues of the chat you are in, Alt+G all of them. Screen code, read from each bot’s own list; CRM goals, written step plans and “Created by me” are not there yet. Executed only when live and checked.'
      )
    },
    {
      title: t('web.movingParts.statusIssueLabels', 'Every issue says whose bot made it'),
      state: t(
        'web.movingParts.statusIssueLabelsState',
        'On Orca Dev, not yet checked on your screen with your own issues. A screen change only: Orca Dev needs no release, Build gets it at its next release, the Android app needs its own change. Orca does not yet record that you typed an issue yourself. Executed only when live and checked.'
      )
    },
    {
      title: t('web.movingParts.statusLeadIssues', 'Lead Bot: every bot’s issues in one list'),
      state: t(
        'web.movingParts.statusLeadIssuesState',
        'Built, not working yet: it needs a Build release and an Update, on Orca Dev too, because Dev runs on the Build server. Each issue stays its own bot’s, seen together only by the Lead Bot on your account. Executed only when live and checked.'
      )
    },
    {
      title: t(
        'web.movingParts.statusShubhamBot',
        'Shubham Bot, an assistant on top of the whole app'
      ),
      state: t(
        'web.movingParts.statusShubhamBotState',
        'Planned, nothing built. An assistant of its own, separate from the voice in each chat. It knows every chat and every bot’s issues, has its own voice, speaks up when something needs you, opens things for you, and can use the Orca page you have open. Today’s Lead Bot gets this name. Executed only when live and checked.'
      )
    },
    {
      title: t('web.movingParts.statusCrmSignIn', 'Sign in to CRM on the Orca screen'),
      state: t(
        'web.movingParts.statusCrmSignInState',
        'Planned: built and tested with a stand-in CRM, waiting for a release and your check. Sign in under the Devices list on the Orca screen; that computer then sends its chat and Floor names to your CRM account, never chat text, and lists your other computers’ chats. The All chats page and its one-time code step are removed. A computer linked earlier with a code keeps sending. A sudden shutdown no longer loses the saved connection. Not tried with your CRM, so not Executed.'
      )
    }
  ]
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-border bg-card px-4 py-3 text-card-foreground"
    >
      <h3 id={headingId} className="text-sm font-semibold">
        {t('web.movingParts.statusTitle', 'Where things stand on 16 Dec 2026')}
      </h3>
      <dl className="mt-2 space-y-2 text-sm leading-relaxed">
        {items.map((item) => (
          <div key={item.title}>
            <dt className="font-medium">{item.title}</dt>
            <dd className="text-muted-foreground">{item.state}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
