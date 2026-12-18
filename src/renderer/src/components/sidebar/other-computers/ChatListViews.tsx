import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Monitor } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { webRouteUrl } from '@/web/routes/web-route'
import {
  groupChatsByDevice,
  type ChatListView,
  type DeviceSection
} from '../../../../../shared/chat-names/devices-view'
import { OtherComputerChatRow } from './OtherComputerChatRow'
import { AddressEditor } from './ComputerAddressEditor'
import { useChatNamesStatus, useThisComputerName } from './chat-names-store'
import { setChatListView, useChatListView } from './chat-list-view-store'
import { useOtherComputerChats } from './use-other-computer-chats'

/** The two-state switch at the top of the web list: Projects (project, then threads, with the device
 *  under each thread) or Devices (device, then project, then thread). The same chats either way. */
export function ChatListViewSwitch(): React.JSX.Element | null {
  const t = useTranslate()
  const view = useChatListView()
  if (!isWebClientLocation()) {
    return null
  }
  const options: { value: ChatListView; label: string }[] = [
    { value: 'projects', label: t('web.chatListView.projects', 'Projects') },
    { value: 'devices', label: t('web.chatListView.devices', 'Devices') }
  ]
  return (
    <div
      role="radiogroup"
      aria-label={t('web.chatListView.label', 'Arrange the chat list by')}
      data-chat-list-view-switch=""
      data-view={view}
      className="mx-2 mb-1 mt-1 flex shrink-0 gap-0.5 rounded-lg bg-worktree-sidebar-foreground/10 p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={view === option.value}
          data-chat-list-view-option={option.value}
          onClick={() => setChatListView(option.value)}
          className={cn(
            'min-h-8 pointer-coarse:min-h-11 flex-1 rounded-md px-2 text-[13px] font-medium text-worktree-sidebar-foreground/70',
            view === option.value &&
              'bg-worktree-sidebar text-worktree-sidebar-foreground shadow-xs'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function ThisPcHeader(): React.JSX.Element | null {
  const t = useTranslate()
  const name = useThisComputerName()
  if (!name) {
    return null
  }
  return (
    <div
      data-device-section="this-pc"
      className="flex min-h-9 shrink-0 items-center gap-2 border-y border-worktree-sidebar-border px-3 text-[12px] text-worktree-sidebar-foreground"
    >
      <Monitor aria-hidden className="size-3.5 shrink-0 text-worktree-sidebar-foreground/60" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold">{name}</span>
        <span className="text-worktree-sidebar-foreground/60">
          {' · '}
          {t('web.chatListView.thisComputer', 'This computer')}
        </span>
      </span>
    </div>
  )
}

/** Above the project list: the switch, then (Devices only) this computer's device header. Projects has no
 *  block of its own: the other computers' threads are in the list. The list below it is the same component in both views, so what is open,
 *  selected or scrolled stays. */
export function ChatListViewHead(): React.JSX.Element {
  const view = useChatListView()
  const web = isWebClientLocation()
  return (
    <>
      <ChatListViewSwitch />
      {web && view === 'devices' ? <ThisPcHeader /> : null}
    </>
  )
}

function DeviceBlock({
  section,
  saveAddress
}: {
  section: DeviceSection
  saveAddress: (deviceId: string, address: string | null) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const [collapsed, setCollapsed] = useState(false)
  const Chevron = collapsed ? ChevronRight : ChevronDown
  return (
    <div
      data-device-section={section.deviceId}
      data-device-state={section.state}
      className="border-b border-worktree-sidebar-border pb-1"
    >
      <div className="flex items-start">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={section.computerName}
          onClick={() => setCollapsed((current) => !current)}
          className="flex size-9 shrink-0 items-center justify-center text-worktree-sidebar-foreground/70 pointer-coarse:size-11"
        >
          <Chevron aria-hidden className="size-3.5" />
        </button>
        <ul className="min-w-0 flex-1">
          <AddressEditor
            computer={{
              deviceId: section.deviceId,
              computerName: section.computerName,
              address: section.address,
              state: section.state === 'this-pc' ? 'open' : section.state,
              lastSyncAt: null
            }}
            onSave={saveAddress}
          />
        </ul>
        <span className="shrink-0 px-2 pt-2.5 text-[11px] text-worktree-sidebar-foreground/60">
          {section.chatCount}
        </span>
      </div>
      {collapsed ? null : section.chatCount === 0 ? (
        <p className="px-3 pb-1 text-[12px] text-worktree-sidebar-foreground/70">
          {t('web.chatListView.noThreads', 'No threads from this computer yet.')}
        </p>
      ) : (
        section.projects.map((project) => (
          <div
            key={project.projectName === null ? '' : project.key}
            data-device-project={project.projectName ?? ''}
          >
            <div
              data-device-project-name=""
              className="truncate px-3 pt-1 text-[11px] font-semibold text-worktree-sidebar-foreground/70"
            >
              {project.projectName ?? t('web.chatListView.noProject', 'No project name')}
            </div>
            {project.chats.map((chat) => (
              <OtherComputerChatRow key={chat.key} chat={chat} inProject />
            ))}
          </div>
        ))
      )}
    </div>
  )
}

/** Devices view, below this computer's own list: each other computer with its projects and their
 *  threads. Online or offline like the "Other computers" block: the same rows, greyed when the
 *  computer does not answer. */
export function OtherDevices(): React.JSX.Element | null {
  const t = useTranslate()
  const model = useOtherComputerChats()
  const status = useChatNamesStatus()
  const thisName = useThisComputerName()
  const sections = useMemo(
    () =>
      groupChatsByDevice({
        thisDeviceId: status?.thisDeviceId ?? null,
        thisComputerName: thisName ?? '',
        chats: model.chats,
        computers: model.computers
      }).filter((section) => !section.thisPc),
    [status?.thisDeviceId, thisName, model.chats, model.computers]
  )
  if (!isWebClientLocation() || !model.ready) {
    return null
  }
  return (
    <section
      data-other-devices=""
      aria-label={t('web.chatListView.otherDevices', 'Other devices')}
      className="worktree-sidebar-scrollbar flex max-h-[45%] shrink-0 flex-col overflow-y-auto border-t border-worktree-sidebar-border"
    >
      {!model.connected ? (
        <p className="px-3 py-2 text-[12px] text-worktree-sidebar-foreground/70">
          {t(
            'web.otherComputers.notConnected',
            'Connect this computer to see the chats of your other computers here.'
          )}
        </p>
      ) : sections.length === 0 ? (
        <p className="px-3 py-2 text-[12px] text-worktree-sidebar-foreground/70">
          {t(
            'web.otherComputers.none',
            'No chats from other computers yet. Connect another computer with a code.'
          )}
        </p>
      ) : (
        sections.map((section) => (
          <DeviceBlock key={section.deviceId} section={section} saveAddress={model.saveAddress} />
        ))
      )}
      <a
        href={webRouteUrl(window.location.pathname, 'chats')}
        className="block min-h-10 px-3 py-2.5 pointer-coarse:min-h-11 text-[12px] underline-offset-2 hover:underline"
      >
        {t('web.otherComputers.manage', 'Connect or disconnect a computer')}
      </a>
    </section>
  )
}

/** Below the project list: the other devices, in the Devices view only. */
export function ChatListViewTail(): React.JSX.Element | null {
  const view = useChatListView()
  return view === 'devices' ? <OtherDevices /> : null
}
