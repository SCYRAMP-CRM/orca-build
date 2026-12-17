import { describe, expect, it } from 'vitest'
import type { OtherComputerChat } from '../../../../../shared/chat-names/other-computer-chats'
import type { HostSectionRow } from '../../../../../shared/sidebar-list/hosts/host-section-rows'
import { injectRemoteChatRows, localProjectKeys } from './inject-remote-chat-rows'

const header = (key: string, name: string, extra: object = {}): HostSectionRow =>
  ({
    type: 'header',
    key,
    count: 1,
    icon: { kind: 'project' },
    repo: { id: key, displayName: name },
    ...extra
  }) as unknown as HostSectionRow
const item = (rowKey: string): HostSectionRow => ({ type: 'item', rowKey }) as unknown as HostSectionRow
const group = (key: string): HostSectionRow =>
  ({ type: 'header', key, count: 1, icon: { kind: 'pinned' } }) as unknown as HostSectionRow
const hostHeader = (key: string): HostSectionRow =>
  ({ type: 'host-header', key, hostId: key }) as unknown as HostSectionRow
const remote = (chatId: string, deviceId = 'lap', computerName = 'LAPTOP'): OtherComputerChat => ({
  key: `${deviceId}:${chatId}`,
  chatId,
  chatName: `Chat ${chatId}`,
  workspaceName: 'Videos',
  projectName: 'x',
  deviceId,
  computerName,
  lastActiveAt: null,
  state: 'open',
  address: null
})
const shape = (rows: readonly HostSectionRow[]): string[] =>
  rows.map((row) =>
    row.type === 'remote-chat'
      ? `remote:${row.chat.chatId}@${row.chat.computerName}`
      : row.type === 'item'
        ? `item:${row.rowKey}`
        : `${row.type}:${row.key}`
  )

describe('placing the other computers’ chats inside project groups', () => {
  const rows = [
    header('a', 'Shared Project'),
    item('a1'),
    item('a2'),
    header('b', 'Other'),
    item('b1')
  ]

  it('adds each chat at the end of the project with the same name, one row per chat, each with its own computer', () => {
    const placed = injectRemoteChatRows(
      rows,
      new Map([['shared project', [remote('1'), remote('2', 'phone', 'PHONE')]]]),
      new Set()
    )
    expect(shape(placed)).toEqual([
      'header:a',
      'item:a1',
      'item:a2',
      'remote:1@LAPTOP',
      'remote:2@PHONE',
      'header:b',
      'item:b1'
    ])
    expect(shape(rows)).toHaveLength(5) // the plan itself is not changed
  })

  it('also places them in a project with no workspaces of its own, and at the very end of the list', () => {
    const empty = [header('a', 'Shared Project'), header('b', 'Other'), item('b1')]
    expect(shape(injectRemoteChatRows(empty, new Map([['shared project', [remote('1')]]]), new Set()))).toEqual([
      'header:a',
      'remote:1@LAPTOP',
      'header:b',
      'item:b1'
    ])
    expect(shape(injectRemoteChatRows(rows, new Map([['other', [remote('9')]]]), new Set()))).toEqual([
      'header:a',
      'item:a1',
      'item:a2',
      'header:b',
      'item:b1',
      'remote:9@LAPTOP'
    ])
  })

  it('leaves the list as it is (the same array) when nothing matches or nothing is sent', () => {
    expect(injectRemoteChatRows(rows, new Map(), new Set())).toBe(rows)
    const none = injectRemoteChatRows(rows, new Map([['no such project', [remote('1')]]]), new Set())
    expect(shape(none)).toEqual(shape(rows))
  })

  it('hides them with a folded project, and does not show them under a second copy of the name', () => {
    const wanted = new Map([['shared project', [remote('1')]]])
    expect(shape(injectRemoteChatRows(rows, wanted, new Set(['a'])))).toEqual(shape(rows))
    const folded = [header('a', 'Shared Project', { collapseKey: 'a::host' }), header('c', 'shared project')]
    expect(shape(injectRemoteChatRows(folded, wanted, new Set(['a::host'])))).toEqual(['header:a', 'header:c'])
  })

  it('puts a same-named project’s chats under the first one only', () => {
    const twice = [
      hostHeader('h1'),
      header('a', 'Shared Project'),
      item('a1'),
      hostHeader('h2'),
      header('a2', ' shared  project '),
      item('a2-1')
    ]
    expect(shape(injectRemoteChatRows(twice, new Map([['shared project', [remote('1')]]]), new Set()))).toEqual([
      'host-header:h1',
      'header:a',
      'item:a1',
      'remote:1@LAPTOP',
      'host-header:h2',
      'header:a2',
      'item:a2-1'
    ])
  })

  it('only project headers take chats: not pinned, status or other headers', () => {
    const mixed = [group('pinned'), item('p1'), header('a', 'Shared Project')]
    expect(shape(injectRemoteChatRows(mixed, new Map([['pinned', [remote('1')]]]), new Set()))).toEqual(shape(mixed))
  })

  it('names the projects this computer draws, folded or not, by the comparison rule', () => {
    expect([...localProjectKeys([...rows, group('g'), item('x')])]).toEqual(['shared project', 'other'])
    expect([...localProjectKeys([header('z', '  ')])]).toEqual([])
  })
})
