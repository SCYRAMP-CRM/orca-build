import {
  BotIcon,
  CloudIcon,
  DatabaseIcon,
  FolderIcon,
  GitForkIcon,
  HardDriveIcon,
  LaptopIcon,
  MessageSquareIcon,
  MonitorSmartphoneIcon
} from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { DiagramConnection, DiagramNodeHeader } from './MovingPartsDiagramParts'

function PlannedNode({
  name,
  icon,
  title,
  status,
  highlighted,
  items
}: {
  name: string
  icon: React.ReactNode
  title: string
  status: string
  highlighted: boolean
  items: { icon: React.ReactNode; title: string; detail?: string }[]
}): React.JSX.Element {
  return (
    <div
      data-diagram-node={name}
      className={cn(
        'rounded-xl border border-border bg-card px-3 py-3 text-card-foreground sm:px-6',
        highlighted && 'border-muted-foreground/60'
      )}
    >
      <DiagramNodeHeader icon={icon} title={title} highlighted={highlighted} />
      <p className="mt-1 text-left text-xs text-muted-foreground">{status}</p>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {items.map((item) => (
          <li
            key={item.title}
            className="flex min-w-0 items-center gap-2 rounded-md bg-muted px-2 py-2 text-left text-xs"
          >
            <span aria-hidden className="shrink-0">
              {item.icon}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">{item.title}</span>
              {item.detail && <span className="block text-muted-foreground">{item.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function MovingPartsPlannedDiagram({ step }: { step: number }): React.JSX.Element {
  const t = useTranslate()
  const planned = t('web.movingParts.plannedStatus', 'Planned')
  const orcaRunning = t('web.movingParts.compare.presence.orcaRunning.name', 'Orca running')
  const computer = <LaptopIcon className="size-4" />
  return (
    <>
      <DiagramConnection label={t('web.movingParts.chatNames', 'Chat and workspace names')} />
      <PlannedNode
        name="names-database"
        icon={<DatabaseIcon className="size-4" />}
        title={t('web.movingParts.database', 'Database')}
        status={t(
          'web.movingParts.namesStatus',
          'Names only. Backend live; two-computer check pending.'
        )}
        highlighted={step === 5}
        items={[
          {
            icon: <MessageSquareIcon className="size-4" />,
            title: t('web.movingParts.chatName', 'Chat name')
          },
          {
            icon: <FolderIcon className="size-4" />,
            title: t('web.movingParts.workspaceName', 'Workspace name')
          },
          {
            icon: <MonitorSmartphoneIcon className="size-4" />,
            title: t('web.movingParts.devicesUnderName', 'Devices under your name'),
            detail: t(
              'web.movingParts.devicesUnderNameDetail',
              'To be executed. No online or offline.'
            )
          }
        ]}
      />
      {step >= 6 && (
        <>
          <DiagramConnection label={t('web.movingParts.syncedChats', 'Synced chats')} />
          <PlannedNode
            name="object-storage"
            icon={<CloudIcon className="size-4" />}
            title={t('web.movingParts.driveStorage', 'Object storage (Google Drive)')}
            status={planned}
            highlighted={step === 6}
            items={[
              {
                icon: <CloudIcon className="size-4" />,
                title: t('web.movingParts.localAndSynced', 'Local and synced'),
                detail: t('web.movingParts.alsoOnDrive', 'Also on Drive')
              },
              {
                icon: <HardDriveIcon className="size-4" />,
                title: t('web.movingParts.localOnly', 'Local only'),
                detail: t('web.movingParts.thisComputerOnly', 'This computer only')
              }
            ]}
          />
        </>
      )}
      {step >= 7 && (
        <>
          <DiagramConnection label={t('web.movingParts.syncedJsonl', 'Synced JSONL file')} />
          <PlannedNode
            name="fork-chat"
            icon={<GitForkIcon className="size-4" />}
            title={t('web.movingParts.forkShort', 'Fork a chat')}
            status={planned}
            highlighted={step === 7}
            items={[
              {
                icon: <MessageSquareIcon className="size-4" />,
                title: t('web.movingParts.anyonesChat', 'Anyone’s chat'),
                detail: t('web.movingParts.syncedOnDrive', 'Synced on Drive')
              },
              {
                icon: <GitForkIcon className="size-4" />,
                title: t('web.movingParts.yourFork', 'Your fork'),
                detail: t('web.movingParts.separateCopy', 'A separate copy')
              }
            ]}
          />
        </>
      )}
      {step >= 8 && (
        <>
          <DiagramConnection label={t('web.movingParts.agenticMode', 'Agentic mode')} />
          <PlannedNode
            name="signed-in-computers"
            icon={<MonitorSmartphoneIcon className="size-4" />}
            title={t('web.movingParts.yourComputers', 'Your computers')}
            status={t('web.movingParts.sameUserPlanned', 'Same signed-in user. Planned.')}
            highlighted={step === 8}
            items={[
              {
                icon: computer,
                title: t('web.movingParts.thisComputer', 'This computer'),
                detail: orcaRunning
              },
              {
                icon: computer,
                title: t('web.movingParts.differentMachine', 'A different machine'),
                detail: orcaRunning
              }
            ]}
          />
        </>
      )}
      {step >= 9 && (
        <>
          <DiagramConnection label={t('web.movingParts.continueShort', 'Continue a chat')} />
          <PlannedNode
            name="continue-chat"
            icon={<MessageSquareIcon className="size-4" />}
            title={t('web.movingParts.oneChat', 'One chat, two computers')}
            status={planned}
            highlighted={step === 9}
            items={[
              {
                icon: computer,
                title: t('web.movingParts.originalComputer', 'Original computer'),
                detail: t('web.movingParts.chatRunsHere', 'The chat runs here')
              },
              {
                icon: computer,
                title: t('web.movingParts.differentMachine', 'A different machine'),
                detail: t('web.movingParts.continueHere', 'You continue it here')
              }
            ]}
          />
        </>
      )}
      {step >= 10 && (
        <>
          <DiagramConnection label={t('web.movingParts.skillsIntoChats', 'Skills into chats')} />
          <PlannedNode
            name="bots"
            icon={<BotIcon className="size-4" />}
            title={t('web.movingParts.botsShort', 'Bots and skills')}
            status={t('web.movingParts.botsStatus', 'Storage decided, not built.')}
            highlighted={step === 10}
            items={[
              {
                icon: <DatabaseIcon className="size-4" />,
                title: t('web.movingParts.database', 'Database'),
                detail: t('web.movingParts.botRecords', 'Bot records')
              },
              {
                icon: <CloudIcon className="size-4" />,
                title: t('settings.drive.google', 'Google Drive'),
                detail: t('web.movingParts.skillFiles', 'Skill, memory and attachment files')
              },
              {
                icon: <HardDriveIcon className="size-4" />,
                title: t('web.movingParts.botLocalFiles', 'Local copy'),
                detail: t('web.movingParts.botLocalFilesDetail', 'Used if Drive is down')
              }
            ]}
          />
        </>
      )}
    </>
  )
}
