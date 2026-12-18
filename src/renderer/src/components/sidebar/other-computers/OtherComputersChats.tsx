import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Monitor } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { webRouteUrl } from '@/web/routes/web-route'
import {
  placeOtherComputerChats,
  type OtherComputerGroup
} from '../../../../../shared/chat-names/other-computer-chats'
import { OtherComputerChatRow } from './OtherComputerChatRow'
import { useLocalProjectKeys } from './local-project-keys-store'
import { useOtherComputerChats } from './use-other-computer-chats'

const FIRST_ROWS = 8

const blockChatCount = (placement: ReturnType<typeof placeOtherComputerChats>): number =>
  placement.withoutProject.length +
  placement.otherProjects.reduce((total, group) => total + group.chats.length, 0)

/** The first `limit` chats of the block, in the order it shows them: the loose ones, then the project groups. */
function firstRows(
  placement: ReturnType<typeof placeOtherComputerChats>,
  limit: number
): {
  loose: ReturnType<typeof placeOtherComputerChats>['withoutProject']
  groups: ReturnType<typeof placeOtherComputerChats>['otherProjects']
} {
  const loose = placement.withoutProject.slice(0, limit)
  let left = limit - loose.length
  const groups: ReturnType<typeof placeOtherComputerChats>['otherProjects'] = []
  for (const group of placement.otherProjects) {
    if (left <= 0) {
      break
    }
    groups.push({ ...group, chats: group.chats.slice(0, left) })
    left -= group.chats.length
  }
  return { loose, groups }
}

export function AddressEditor({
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
      <div className="flex min-h-9 items-center gap-2 text-[12px] pointer-coarse:min-h-11">
        <Monitor aria-hidden className="size-3.5 shrink-0 text-worktree-sidebar-foreground/60" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{computer.computerName}</span>
          <span className="text-worktree-sidebar-foreground/60"> · {label}</span>
        </span>
        <button
          type="button"
          className="min-h-9 shrink-0 rounded px-2 text-[12px] underline-offset-2 hover:underline pointer-coarse:min-h-11"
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
            className="min-h-10 w-full rounded-md border border-worktree-sidebar-border bg-transparent px-2 text-[13px] pointer-coarse:min-h-11"
          />
          {failed ? (
            <p role="alert" className="text-[11px] text-destructive">
              {t('web.otherComputers.addressInvalid', 'That is not a web address.')}
            </p>
          ) : null}
          <button
            type="submit"
            className="min-h-10 rounded-md bg-worktree-sidebar-foreground/10 px-2 text-[13px] font-medium pointer-coarse:min-h-11"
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
  const localProjects = useLocalProjectKeys()
  const [collapsed, setCollapsed] = useState(false)
  const [showAll, setShowAll] = useState(false)
  // Chats whose project this computer's list shows sit inside that project; the rest stay here: the ones
  // with no project name first (as before), then the others grouped under the project name they came with.
  const placement = useMemo(
    () => placeOtherComputerChats(model.chats, localProjects),
    [model.chats, localProjects]
  )
  if (!isWebClientLocation() || !model.ready) {
    return null
  }
  const manageHref = webRouteUrl(window.location.pathname, 'chats')
  const { loose: shownLoose, groups: shownGroups } = showAll
    ? { loose: placement.withoutProject, groups: placement.otherProjects }
    : firstRows(placement, FIRST_ROWS)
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
        className="flex min-h-10 w-full items-center gap-1.5 px-2 text-left text-[13px] font-semibold text-worktree-sidebar-foreground pointer-coarse:min-h-11"
      >
        <Chevron aria-hidden className="size-3.5 shrink-0" />
        <span className="flex-1">{t('web.otherComputers.title', 'Other computers')}</span>
        {model.connected ? (
          <span className="text-[11px] font-normal text-worktree-sidebar-foreground/60">
            {blockChatCount(placement)}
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
              {blockChatCount(placement) === 0 ? (
                <p
                  data-other-computers-all-placed=""
                  className="px-2 py-1 text-[12px] text-worktree-sidebar-foreground/70"
                >
                  {t(
                    'web.otherComputers.allInProjects',
                    'The chats of your other computers are listed inside their projects below.'
                  )}
                </p>
              ) : null}
              {shownLoose.map((chat) => (
                <OtherComputerChatRow key={chat.key} chat={chat} />
              ))}
              {shownGroups.map((group) => (
                <div key={group.key} data-other-computers-project={group.projectName}>
                  <div
                    data-other-computers-project-name=""
                    className="truncate px-2 pt-1.5 text-[11px] font-semibold text-worktree-sidebar-foreground/70"
                  >
                    {group.projectName}
                  </div>
                  {group.chats.map((chat) => (
                    <OtherComputerChatRow key={chat.key} chat={chat} />
                  ))}
                </div>
              ))}
              {blockChatCount(placement) > FIRST_ROWS ? (
                <button
                  type="button"
                  className="min-h-10 px-2 text-left text-[12px] underline-offset-2 hover:underline pointer-coarse:min-h-11"
                  onClick={() => setShowAll((current) => !current)}
                >
                  {showAll
                    ? t('web.otherComputers.showFewer', 'Show fewer')
                    : t('web.otherComputers.showAll', 'Show all {{total}}', {
                        total: blockChatCount(placement)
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
            className="block min-h-10 px-2 py-2 text-[12px] underline-offset-2 hover:underline pointer-coarse:min-h-11"
          >
            {t('web.otherComputers.manage', 'Connect or disconnect a computer')}
          </a>
        </div>
      )}
    </section>
  )
}
