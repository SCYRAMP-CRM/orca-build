import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Orca's own files in a made-up form: issues and chats of the made-up company.

export const MADE_UP_ISSUES: [string, string, string, string][] = [
  [
    'Orca Bot',
    'Voice: the reply starts within two seconds',
    'done',
    'The first words come after 1.6 seconds since the reply is prepared while the person speaks.'
  ],
  [
    'Orca Bot',
    'Voice: a switch for noisy places',
    'done',
    'With the switch on, a pause of two seconds no longer ends the turn.'
  ],
  ['Orca Bot', 'Voice: say which chat is speaking', 'planned', 'Two chats may answer in one call.'],
  ['Orca Bot', 'Voice: end the call from the lock screen', 'planned', ''],
  [
    'Orca Bot',
    'Phone app: keep the chat list open',
    'done',
    'The list no longer closes when a chat opens.'
  ],
  [
    'Orca Bot',
    'Phone app: bottom bar on every page',
    'done',
    'The bar shows everywhere but on the sign-in page.'
  ],
  ['Orca Bot', 'Phone app: widget for the next task', 'planned', ''],
  ['Orca Bot', 'Phone app: files open without a download', 'working', ''],
  [
    'Orca Bot',
    'CRM sign-in for every page',
    'done',
    'One sign-in opens all pages, the pairing screen is gone.'
  ],
  [
    'Orca Bot',
    'CRM sign-in ends on all devices at once',
    'needs_you',
    'Say whether phones should be signed out too.'
  ],
  ['Orca Bot', 'CRM sign-in with a fingerprint', 'planned', ''],
  [
    'Orca Bot',
    'Subscriptions: show the use of each person',
    'done',
    'The week figure of each person is on the settings page.'
  ],
  [
    'Orca Bot',
    'Subscriptions: move a chat when one is full',
    'done',
    'A full subscription hands the chat to the next free one.'
  ],
  ['Orca Bot', 'Subscriptions: a cap for each week', 'needs_you', 'Name the cap in percent.'],
  ['1cal Bot', 'Show the price per square foot', 'planned', 'Clients ask for it in every meeting.']
]

/** Orca's two files with the tables the reader uses, filled with made-up issues and chats. */
export function madeUpOrca(folder: string): void {
  mkdirSync(join(folder, 'bots', 'orca-bot'), { recursive: true })
  mkdirSync(join(folder, 'bots', 'one'), { recursive: true })
  writeFileSync(
    join(folder, 'bots', 'orca-bot', 'bot.json'),
    JSON.stringify({ id: 'b1', name: 'Orca Bot' })
  )
  writeFileSync(
    join(folder, 'bots', 'one', 'bot.json'),
    JSON.stringify({ id: 'b2', name: '1cal Bot' })
  )
  const items = new DatabaseSync(join(folder, 'bot-items.sqlite'))
  items.exec(`create table items(uid text, number int, owner_bot_id text, title text, description text, done_means text, close_note text, status text, updated_at int, last_event_id int);
    create table agents_user(user_id text, role text); create table agents_instance(bot_id text, owner_user_id text);
    create table agents_floor_workspace(instance_id text, folder_workspace_id text); create table agents_parallel_chat(instance_id text, folder_workspace_id text);
    insert into agents_user values('me','owner'),('other','member'); insert into agents_instance values('b1','me'),('b9','other');
    insert into agents_floor_workspace values('b9','ws-other');`)
  const item = items.prepare('insert into items values(?,?,?,?,?,?,?,?,?,?)')
  MADE_UP_ISSUES.forEach(([bot, title, status, text], i) =>
    item.run(
      `i${i}`,
      i + 1,
      bot === 'Orca Bot' ? 'b1' : 'b2',
      title,
      status === 'done' ? '' : text,
      '',
      status === 'done' ? text : null,
      status,
      Date.parse('2026-12-27T10:00:00Z') + i * 60_000,
      i + 1
    )
  )
  items.close()
  const chats = new DatabaseSync(join(folder, 'agent-session-domain.db'))
  chats.exec(`create table agent_session_records(session_id text primary key, record_json text);
    create table journal_chat_state(session_id text primary key, epoch text, last_activity_at int);
    create table journal_items(session_id text, epoch text, item_id text, ordinal int, hidden int default 0, kind text, message_role text, payload_json text);`)
  const said: [string, string, [string, string, boolean?][]][] = [
    [
      'chat-1',
      'Prices for 2027',
      [
        [
          'From January a normal feasibility costs 95,000 rupees, old clients keep the old price until March.',
          'I will use 95,000 rupees for new clients from January and 85,000 for old clients until the end of March.'
        ],
        ['ok', 'Done.'],
        [
          'The bank password is Monsoon#77, keep it for the statement download',
          'I cannot keep passwords.'
        ]
      ]
    ],
    [
      'chat-2',
      'Teaching plan',
      [
        [
          'The class in January is for twelve people at most, 6,000 rupees each, in the Baner office.',
          'Twelve seats, 6,000 rupees each, Baner office.'
        ],
        ['Agent mail: nothing to see', 'Noted.', true]
      ]
    ],
    [
      'chat-3',
      'Another person',
      [['This chat belongs to someone else and must never be read by the owner’s tree.', 'Right.']]
    ]
  ]
  let ordinal = 0
  const put = chats.prepare('insert into journal_items values(?,?,?,?,0,?,?,?)')
  for (const [id, name, turns] of said) {
    const at = Date.now() - 36e5
    chats.prepare('insert into agent_session_records values(?,?)').run(
      id,
      JSON.stringify({
        conversationName: name,
        location: { workspaceId: id === 'chat-3' ? 'folder:ws-other' : 'folder:mine' }
      })
    )
    chats.prepare('insert into journal_chat_state values(?,?,?)').run(id, 'e1', at)
    for (const [owner, answer, mail] of turns) {
      const say = (role: string, text: string, from?: object): void => {
        ordinal += 1
        put.run(
          id,
          'e1',
          `m${ordinal}`,
          ordinal,
          'message',
          role,
          JSON.stringify({
            observedAt: at,
            body: {
              kind: 'message',
              role,
              blocks: [{ type: 'text', text }],
              ...(from ? { from } : {})
            }
          })
        )
      }
      say('user', owner, mail ? { kind: 'agent' } : undefined)
      say('assistant', answer)
    }
  }
  chats.close()
}
