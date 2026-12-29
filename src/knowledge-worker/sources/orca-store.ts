import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Orca's own files for issues and chats, on this computer. They are opened read only, each statement is small and over at once (so
// Orca can always write and tidy its journal), and nothing is ever written, copied or kept open between two reads.

export type OrcaItem = {
  uid: string
  number: number
  bot: string
  title: string
  description: string
  doneMeans: string
  closeNote: string
  status: string
  updatedAt: string
  lastEvent: number
}
export type ChatTurn = {
  chat: string
  chatName: string
  item: string
  at: string
  owner: string
  answer: string
}

function open(file: string): DatabaseSync {
  const db = new DatabaseSync(file, { readOnly: true })
  db.exec('pragma busy_timeout=250; pragma query_only=on; pragma cache_size=-4000')
  return db
}

export function botNames(data: string): Map<string, string> {
  const names = new Map<string, string>()
  const bots = join(data, 'bots')
  for (const folder of existsSync(bots) ? readdirSync(bots) : []) {
    try {
      const bot = JSON.parse(readFileSync(join(bots, folder, 'bot.json'), 'utf8')) as {
        id?: string
        name?: string
      }
      if (bot.id && bot.name) {
        names.set(bot.id, bot.name)
      }
    } catch {
      // Not a bot's folder.
    }
  }
  return names
}

/** Issues that had an event after `after` (0 = all). */
export function readItems(data: string, after: number): OrcaItem[] {
  const names = botNames(data)
  const db = open(join(data, 'bot-items.sqlite'))
  try {
    return db
      .prepare(
        `select uid, number, owner_bot_id, title, description, done_means, close_note, status, updated_at, last_event_id
         from items where last_event_id > ? order by last_event_id`
      )
      .all(after)
      .map((row) => ({
        uid: row.uid as string,
        number: row.number as number,
        bot: names.get(row.owner_bot_id as string) ?? '',
        title: row.title as string,
        description: (row.description as string | null) ?? '',
        doneMeans: (row.done_means as string | null) ?? '',
        closeNote: (row.close_note as string | null) ?? '',
        status: row.status as string,
        updatedAt: new Date(row.updated_at as number).toISOString(),
        lastEvent: row.last_event_id as number
      }))
  } finally {
    db.close()
  }
}

/** Workspaces of agents that belong to someone else than the owner: their chats are not read. */
function othersWorkspaces(data: string): Set<string> {
  const db = open(join(data, 'bot-items.sqlite'))
  try {
    return new Set(
      db
        .prepare(
          `select w.folder_workspace_id as id, i.owner_user_id as person from agents_floor_workspace w join agents_instance i on i.bot_id = w.instance_id
           union select p.folder_workspace_id, i.owner_user_id from agents_parallel_chat p join agents_instance i on i.bot_id = p.instance_id`
        )
        .all()
        .filter(
          (row) =>
            db
              .prepare(`select 1 from agents_user where user_id=? and role='owner'`)
              .get(row.person as string) === undefined
        )
        .map((row) => String(row.id))
    )
  } catch {
    return new Set()
  } finally {
    db.close()
  }
}

export type ChatPlace = { id: string; epoch: string; name: string; lastActivity: number }

/** The chats with something new since `since` (milliseconds), newest first. */
export function listChats(data: string, since: number): ChatPlace[] {
  const others = othersWorkspaces(data)
  const db = open(join(data, 'agent-session-domain.db'))
  try {
    return db
      .prepare(
        `select s.session_id as id, s.epoch as epoch, s.last_activity_at as at,
           json_extract(r.record_json,'$.conversationName') as name, json_extract(r.record_json,'$.location.workspaceId') as place
         from journal_chat_state s join agent_session_records r on r.session_id = s.session_id
         where s.epoch is not null and s.last_activity_at > ? order by s.last_activity_at desc`
      )
      .all(since)
      .filter((row) => ![...others].some((id) => String(row.place).includes(id)))
      .map((row) => ({
        id: row.id as string,
        epoch: row.epoch as string,
        name: (row.name as string | null) ?? '',
        lastActivity: row.at as number
      }))
  } finally {
    db.close()
  }
}

/** Words the owner did not type although they stand where the owner's words stand. */
const NOT_TYPED =
  /^\s*(?:\[?SYSTEM NOTIFICATION|<task-notification|<system-reminder|You are working inside Orca|You are a dispatched worker|This session is being continued|\[Agent mail|────|Caveat:|<command-|<local-command)/i
const PASTED = /<pasted_content[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi

const PAGE = 200

/**
 * What the owner wrote in one chat after `after`, each with the last answer before the owner's next words. Mail between agents,
 * tool output and thinking are left out in the query itself.
 */
export function readChat(
  data: string,
  chat: ChatPlace,
  after: number
): { turns: ChatTurn[]; last: number } {
  const db = open(join(data, 'agent-session-domain.db'))
  const turns: ChatTurn[] = []
  let last = after
  let turn: ChatTurn | null = null
  let turnAt = after
  try {
    const page = db.prepare(
      `select ordinal, item_id, message_role as role, json_extract(payload_json,'$.observedAt') as at,
         json_extract(payload_json,'$.body.from') is null as typed,
         (select group_concat(json_extract(value,'$.text'), char(10)) from json_each(payload_json,'$.body.blocks')
           where json_extract(value,'$.type')='text') as text
       from journal_items where session_id=? and epoch=? and hidden=0 and kind='message' and message_role in ('user','assistant')
         and ordinal > ? order by ordinal limit ${PAGE}`
    )
    for (;;) {
      const rows = page.all(chat.id, chat.epoch, last)
      for (const row of rows) {
        const text = ((row.text as string | null) ?? '').trim()
        if (row.role === 'user') {
          turn = null
          const typed = text.replace(PASTED, ' ').trim()
          if (row.typed === 1 && typed && !NOT_TYPED.test(typed)) {
            turn = {
              chat: chat.id,
              chatName: chat.name,
              item: row.item_id as string,
              at: new Date(typeof row.at === 'number' ? row.at : chat.lastActivity).toISOString(),
              owner: typed,
              answer: ''
            }
            turns.push(turn)
            turnAt = row.ordinal as number
          }
        } else if (turn && text) {
          turn.answer = text
        }
        last = row.ordinal as number
      }
      if (rows.length < PAGE) {
        break
      }
    }
    // The newest words may still wait for their answer: they are read again next time.
    if (turn && !turn.answer) {
      turns.pop()
      last = Math.min(last, turnAt - 1)
    }
    return { turns, last }
  } finally {
    db.close()
  }
}
