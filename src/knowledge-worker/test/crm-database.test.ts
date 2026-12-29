import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, test } from 'vitest'
import { type Running, serve } from '../../knowledge-engine/server.ts'
import type { Numbers } from '../apply-plan.ts'
import { crmReader } from '../crm-reader.ts'
import { connectEngine } from '../engine-client.ts'
import { CrmDatabase, type DatabaseSettings } from '../sources/crm-database.ts'
import { WorkerState } from '../state.ts'
import type { Engine, Loose } from '../types.ts'

// Against a private, empty Postgres of this computer only: KNOWLEDGE_TEST_PG is its port, KNOWLEDGE_TEST_PG_DRIVER the `postgres` package.
// The change log's function is a small stand-in that answers in the shape of the CRM's own.
const port = process.env.KNOWLEDGE_TEST_PG
const driver = process.env.KNOWLEDGE_TEST_PG_DRIVER ?? ''

describe.skipIf(!port)('reading the CRM database', () => {
  const home = mkdtempSync(join(tmpdir(), 'knowledge-pg-'))
  const settings: DatabaseSettings = {
    signIn: join(home, 'reader.env'),
    driver,
    schema: 'made_up',
    page: 100,
    rowsAMinute: 1e9
  }
  const signIn = (at: string, password: string): string =>
    `# made up\nPGHOST=127.0.0.1\nPGPORT=${at}\nPGDATABASE=postgres\nPGUSER=test\nPGPASSWORD=${password}\n`
  let admin: { unsafe: (text: string) => Promise<Loose[]>; end: (options: object) => Promise<void> }
  let running: Running
  let engine: Engine
  const state = new WorkerState(':memory:')
  let day = '2026-12-29'
  const read = async (): Promise<Numbers> => {
    const numbers: Numbers = {}
    await crmReader(settings, () => day)(state, engine, numbers)
    return numbers
  }
  const logRow = (
    type: string,
    id: string | null,
    what: string,
    was: object | null,
    now: object | null
  ): Promise<Loose[]> =>
    admin.unsafe(
      `insert into made_up.log(type,id,what,was,now) values ('${type}',${id ? `'${id}'` : 'null'},'${what}',${was ? `'${JSON.stringify(was)}'` : 'null'},${now ? `'${JSON.stringify(now)}'` : 'null'})`
    )
  const project = async (n: number): Promise<string> =>
    (await admin.unsafe(`select id from made_up.projects where name='Project ${n}'`))[0].id

  beforeAll(async () => {
    writeFileSync(settings.signIn, signIn(port!, ''))
    const { default: postgres } = await import(pathToFileURL(`${driver}/src/index.js`).href)
    admin = postgres({
      host: '127.0.0.1',
      port: Number(port),
      user: 'test',
      database: 'postgres',
      max: 1,
      onnotice: () => {}
    })
    await admin.unsafe(`drop schema if exists made_up cascade; create schema made_up;
      create table made_up.projects (id uuid primary key default gen_random_uuid(), name text, address text, description text, phone_number text, api_token text, updated_at timestamptz default now());
      create table made_up.contacts (id uuid primary key default gen_random_uuid(), first_name text, email text, "whatsappNumber" text, address text, city text);
      create table made_up.goals (id uuid primary key default gen_random_uuid(), title text, extra jsonb);
      create table made_up.change_log_list (record_type text, fields text[]);
      insert into made_up.change_log_list values ('projects', '{id,name,address,description,phone_number,updated_at}'), ('contacts', '{id,first_name,email,whatsappNumber,address,city}'), ('goals', '{id,title,extra}'), ('tasks', null);
      create table made_up.log (n bigserial, at timestamptz default now(), type text, id text, what text, was jsonb, now jsonb);
      create sequence made_up.missed; create view made_up.missed_now as select case when is_called then last_value else 0 end as missed from made_up.missed;
      create function made_up.change_log_read(after_n bigint, max_lines int default 500) returns jsonb language sql volatile as $f$
        with page as (select * from made_up.log where n > after_n order by n limit max_lines)
        select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('n', n, 'at', at, 'save', 's', 'org', null, 'who', null, 'how', 'crm', 'type', type, 'id', id, 'what', what, 'was', was, 'now', now) order by n) from page), '[]'),
          'last', coalesce((select max(n) from page), after_n), 'more', (select count(*) from made_up.log where n > after_n) > max_lines, 'waiting', false, 'largest', 0, 'missed', (select missed from made_up.missed_now)) $f$;
      insert into made_up.projects (name, address, phone_number, api_token) select 'Project ' || g, 'Plot ' || g, '9800000000', 'made-up' from generate_series(1, 350) g;
      insert into made_up.contacts (first_name, email, "whatsappNumber", address, city) values ('Asha', 'asha@example.com', '9800000001', 'Flat 1', 'Pune');
      insert into made_up.goals (title, extra) select 'Goal ' || g, '{"mobile":"9800000002","password":"made-up","keep":"yes"}' from generate_series(1, 120) g;`)
    await logRow('projects', null, 'changed', null, { name: 'before the first fill' })
    running = await serve(join(home, 'tree'), 0)
    engine = connectEngine(join(home, 'tree'))
  })
  afterAll(async () => {
    await running?.close()
    await admin?.unsafe('drop schema if exists made_up cascade')
    await admin?.end({ timeout: 2 })
    rmSync(home, { recursive: true, force: true })
  })

  test('the first fill goes on where it broke off, holds every record once and no way to reach a person', async () => {
    let puts = 0
    const breaking: Engine = {
      call: (method, params) => {
        if (method === 'entries.put' && ++puts > 2) {
          throw new Error('broken off')
        }
        return engine.call(method, params)
      }
    }
    await assert.rejects(crmReader(settings, () => day)(state, breaking, {}), /broken off/)
    assert.equal(state.ids('projects').length, 200)
    assert.equal((await read()).read, 271)
    assert.deepEqual(
      ['projects', 'contacts', 'goals'].map((type) => state.ids(type).length),
      [350, 1, 120]
    )
    const said = JSON.stringify(state.records())
    assert.ok(!/98000000|asha@|made-up|Flat 1/.test(said))
    assert.ok(said.includes('Plot 7'), "a project's own address stays")
    assert.equal(state.recordsOf('contacts')[0]!.record.city, 'Pune')
    assert.equal(state.mark('crm:log'), '1')
  })

  test('after that only the change log is read: changed, added, removed, a long text and a hidden field', async () => {
    const [changed, long, removed] = [await project(1), await project(2), await project(3)]
    const added = '01942026-0000-7000-8000-000000000001'
    await admin.unsafe(`update made_up.projects set name='Site one' where id='${changed}'; update made_up.projects set description=repeat('long words ', 2500) where id='${long}';
      delete from made_up.projects where id='${removed}'; insert into made_up.projects(id,name) values ('${added}','New site')`)
    await logRow(
      'projects',
      changed,
      'changed',
      { name: 'Project 1' },
      { name: 'Site one', phone_number: '9800000009', address: 'hidden' }
    )
    await logRow('projects', added, 'added', null, { id: added, name: 'New site' })
    await logRow(
      'projects',
      long,
      'changed',
      { description: null },
      { description: { long: true, length: 27500, md5: 'x', start: 'long words' } }
    )
    await logRow('projects', removed, 'removed', { name: 'Project 3' }, null)
    await logRow('attendance', added, 'added', null, { id: added })
    const numbers = await read()
    assert.equal(numbers.logRows, 4)
    assert.equal(numbers.read, undefined)
    const now = new Map(state.recordsOf('projects').map((entry) => [entry.id, entry.record]))
    assert.deepEqual(
      [now.get(changed)?.name, now.get(changed)?.address, now.get(added)?.name, now.has(removed)],
      ['Site one', 'Plot 1', 'New site', false]
    )
    assert.equal(typeof now.get(long)?.description, 'string')
    assert.ok(String(now.get(long)?.description).length > 20_000)
    assert.ok(!JSON.stringify(state.records()).includes('9800000009'))
    assert.equal((await read()).logRows, 0)
  })

  test('once a day the ids are compared, and everything when the log missed something', async () => {
    const [gone, silent] = [await project(10), await project(11)]
    await admin.unsafe(
      `delete from made_up.projects where id='${gone}'; update made_up.projects set name='Silent change' where id='${silent}'; insert into made_up.contacts(first_name) values ('Ravi')`
    )
    await read()
    assert.ok(state.record('projects', gone), 'not looked for on the same day')
    day = '2026-12-30'
    assert.equal((await read()).foundByCheck, 1)
    assert.equal(state.record('projects', gone), null)
    assert.equal(state.ids('contacts').length, 2)
    await admin.unsafe("select nextval('made_up.missed')")
    await read()
    assert.equal(state.record('projects', silent)?.record.name, 'Silent change')
    assert.equal((await read()).compared, undefined)
  })

  test('the session cannot write, and a fault never shows the sign-in', async () => {
    const crm = await CrmDatabase.open(settings)
    await assert.rejects(
      (crm as Loose).sql.unsafe("insert into made_up.goals (title) values ('x')"),
      /read-only/
    )
    await crm.close()
    writeFileSync(join(home, 'wrong.env'), signIn('1', 'madeupword'))
    await assert.rejects(
      CrmDatabase.open({ ...settings, signIn: join(home, 'wrong.env') }),
      (error: Error) => {
        assert.ok(!/madeupword|127/.test(`${error.message} ${error.stack}`), error.message)
        return true
      }
    )
  })

  test('keeps to the records a minute and stops when the database is slow', async () => {
    const crm = await CrmDatabase.open({ ...settings, rowsAMinute: 12_000 })
    const began = Date.now()
    await crm.read(['goals'], null, async () => {})
    assert.ok(Date.now() - began >= 590, 'too fast')
    await crm.close()
    const slow = await CrmDatabase.open({ ...settings, slowMs: -1 })
    await assert.rejects(
      slow.read(['projects'], null, async () => {}),
      /slow right now/
    )
    await slow.close()
  })
})
