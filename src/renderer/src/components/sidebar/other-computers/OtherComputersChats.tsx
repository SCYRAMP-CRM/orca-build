import React, { useState } from 'react'
import { ChevronDown, ChevronRight, Monitor } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { webRouteUrl } from '@/web/routes/web-route'
import { computerOrcaUrl } from '../../../../../shared/chat-names/computer-address'
import type {
  OtherComputerChat,
  OtherComputerGroup
} from '../../../../../shared/chat-names/other-computer-chats'
import { useOtherComputerChats } from './use-other-computer-chats'

const FIRST_ROWS = 8

function ago(iso: string | null, t: Translate): string {
  const then = iso ? Date.parse(iso) : Number.NaN
  if (!Number.isFinite(then)) {
    return t('web.otherComputers.unknownTime', 'a while ago')
  }
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000))
  if (minutes < 1) {
    return t('web.otherComputers.justNow', 'just now')
  }
  if (minutes < 60) {
    return t('web.otherComputers.minutesAgo', '{{minutes}} min ago', { minutes })
  }
  const hours = Math.round(minutes / 60)
  if (hours < 48) {
    return t('web.otherComputers.hoursAgo', '{{hours}} h ago', { hours })
  }
  return new Date(then).toLocaleDateString()
}

function ChatRow({ chat }: { chat: OtherComputerChat }): React.JSX.Element {
  const t = useTranslate()
  const offline = chat.state === 'offline'
  const detail =
    chat.state === 'offline'
      ? t('web.otherComputers.offlineDetail', 'Offline, last active {{when}}', {
          when: ago(chat.lastActiveAt, t)
        })
      : chat.state === 'no-address'
        ? t('web.otherComputers.noAddressDetail', 'Running · no address saved · {{when}}', {
            when: ago(chat.lastActiveAt, t)
          })
        : t('web.otherComputers.activeDetail', '{{workspace}} · {{when}}', {
            workspace: chat.workspaceName,
            when: ago(chat.lastActiveAt, t)
          })
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{chat.chatName}</span>
        <span
          data-other-computer-tag=""
          className="shrink-0 rounded bg-worktree-sidebar-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
        >
          {chat.computerName}
        </span>
      </span>
      <span className="block truncate text-[11px] text-worktree-sidebar-foreground/60">
        {detail}
      </span>
    </>
  )
  const base =
    'block min-h-11 w-full rounded-md px-2 py-1.5 text-left text-worktree-sidebar-foreground'
  if (chat.state === 'open' && chat.address) {
    return (
      <a
        data-other-computer-chat=""
        data-state="open"
        href={`${computerOrcaUrl(chat.address)}?openChat=${encodeURIComponent(chat.chatId)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(base, 'hover:bg-worktree-sidebar-accent focus-visible:outline-2')}
      >
        {body}
      </a>
    )
  }
  return (
    <div
      data-other-computer-chat=""
      data-state={chat.state}
      aria-disabled={offline ? true : undefined}
      className={cn(base, offline && 'cursor-not-allowed opacity-50')}
    >
      {body}
    </div>
  )
}

function AddressEditor({
  computer,
  onSave
}: {
  computer: OtherComputerGroup
  onSave: (deviceId: string, address: string | null) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(computer.address ?? '')
  const [failed, setFailed] = useState(false)
  const label =
    computer.state === 'open'
      ? t('web.otherComputers.stateOpen', 'Reachable')
      : computer.state === 'checking'
        ? t('web.otherComputers.stateChecking', 'Checking')
        : computer.state === 'no-address'
          ? t('web.otherComputers.stateNoAddress', 'No address saved')
          : t('web.otherComputers.stateOffline', 'Offline')
  return (
    <li className="px-2 py-1" data-other-computer={computer.deviceId}>
      <div className="flex min-h-9 items-center gap-2 text-[12px]">
        <Monitor aria-hidden className="size-3.5 shrink-0 text-worktree-sidebar-foreground/60" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{computer.computerName}</span>
          <span className="text-worktree-sidebar-foreground/60"> · {label}</span>
        </span>
        <button
          type="button"
          className="min-h-9 shrink-0 rounded px-2 text-[12px] underline-offset-2 hover:underline"
          aria-expanded={open}
          onClick={() => {
            setValue(computer.address ?? '')
            setFailed(false)
            setOpen((current) => !current)
          }}
        >
          {t('web.otherComputers.addressButton', 'Address')}
        </button>
      </div>
      {open ? (
        <form
          className="flex flex-col gap-1.5 pb-1"
          onSubmit={(event) => {
            event.preventDefault()
            void onSave(computer.deviceId, value.trim() || null).then((saved) => {
              setFailed(!saved)
              setOpen(!saved)
            })
          }}
        >
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label={t('web.otherComputers.addressLabel', 'Address of {{name}}', {
              name: computer.computerName
            })}
            placeholder="https://name.tailnet.ts.net:16788"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
            className="min-h-10 w-full rounded-md border border-worktree-sidebar-border bg-transparent px-2 text-[13px]"
          />
          {failed ? (
            <p role="alert" className="text-[11px] text-destructive">
              {t('web.otherComputers.addressInvalid', 'That is not a web address.')}
            </p>
          ) : null}
          <button
            type="submit"
            className="min-h-10 rounded-md bg-worktree-sidebar-foreground/10 px-2 text-[13px] font-medium"
          >
            {t('web.otherComputers.addressSave', 'Save address')}
          </button>
        </form>
      ) : null}
    </li>
  )
}

/** The chats of the owner's other computers, in the left-hand list. They come from this server's copy
 *  of the CRM names, so they show whichever computer's address this page was opened from. */
export function OtherComputersChats(): React.JSX.Element | null {
  const t = useTranslate()
  const model = useOtherComputerChats()
  const [collapsed, setCollapsed] = useState(false)
  const [showAll, setShowAll] = useState(false)
  if (!isWebClientLocation() || !model.ready) {
    return null
  }
  const manageHref = webRouteUrl(window.location.pathname, 'chats')
  const shown = showAll ? model.chats : model.chats.slice(0, FIRST_ROWS)
  const Chevron = collapsed ? ChevronRight : ChevronDown
  return (
    <section
      data-other-computers=""
      aria-label={t('web.otherComputers.title', 'Other computers')}
      className="flex max-h-[45%] shrink-0 flex-col border-b border-worktree-sidebar-border px-1 pb-1"
    >
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((current) => !current)}
        className="flex min-h-10 w-full items-center gap-1.5 px-2 text-left text-[13px] font-semibold text-worktree-sidebar-foreground"
      >
        <Chevron aria-hidden className="size-3.5 shrink-0" />
        <span className="flex-1">{t('web.otherComputers.title', 'Other computers')}</span>
        {model.connected ? (
          <span className="text-[11px] font-normal text-worktree-sidebar-foreground/60">
            {model.chats.length}
          </span>
        ) : null}
      </button>
      {collapsed ? null : (
        <div className="worktree-sidebar-scrollbar min-h-0 overflow-y-auto">
          {!model.connected ? (
            <p className="px-2 py-1 text-[12px] text-worktree-sidebar-foreground/70">
              {t(
                'web.otherComputers.notConnected',
                'Connect this computer to see the chats of your other computers here.'
              )}
            </p>
          ) : model.chats.length === 0 ? (
            <p className="px-2 py-1 text-[12px] text-worktree-sidebar-foreground/70">
              {t(
                'web.otherComputers.none',
                'No chats from other computers yet. Connect another computer with a code.'
              )}
            </p>
          ) : (
            <div className="flex flex-col">
              {shown.map((chat) => (
                <ChatRow key={chat.key} chat={chat} />
              ))}
              {model.chats.length > FIRST_ROWS ? (
                <button
                  type="button"
                  className="min-h-10 px-2 text-left text-[12px] underline-offset-2 hover:underline"
                  onClick={() => setShowAll((current) => !current)}
                >
                  {showAll
                    ? t('web.otherComputers.showFewer', 'Show fewer')
                    : t('web.otherComputers.showAll', 'Show all {{total}}', {
                        total: model.chats.length
                      })}
                </button>
              ) : null}
            </div>
          )}
          {model.computers.length > 0 ? (
            <ul className="mt-1 border-t border-worktree-sidebar-border pt-1">
              {model.computers.map((computer) => (
                <AddressEditor
                  key={computer.deviceId}
                  computer={computer}
                  onSave={model.saveAddress}
                />
              ))}
            </ul>
          ) : null}
          <a
            href={manageHref}
            className="block min-h-10 px-2 py-2 text-[12px] underline-offset-2 hover:underline"
          >
            {t('web.otherComputers.manage', 'Connect or disconnect a computer')}
          </a>
        </div>
      )}
    </section>
  )
}
