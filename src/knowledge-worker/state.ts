import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Entry } from './types.ts'

/**
 * What the worker must remember between nights: how far it read each source, which pieces it has understood, and a small copy of the
 * records the plan is made from. It lies in the engine's own data folder, next to tree.db, and nowhere else.
 */
export class WorkerState {
  readonly db: DatabaseSync

  constructor(folder: string) {
    if (folder !== ':memory:') {
      mkdirSync(folder, { recursive: true })
    }
    this.db = new DatabaseSync(folder === ':memory:' ? folder : join(folder, 'worker.db'))
    this.db.exec(`pragma journal_mode=wal; pragma busy_timeout=3000;
      create table if not exists mark(name text primary key, value text not null);
      create table if not exists record(type text, id text, changed text, json text not null, primary key(type, id)) without rowid;
      create table if not exists done(key text primary key, hash text not null, at integer not null) without rowid;
      create table if not exists moved(node text primary key, at integer not null) without rowid;
      create table if not exists run(id integer primary key, started integer not null, ended integer, step text, how text, numbers text not null default '{}');`)
  }

  mark(name: string): string | null {
    const row = this.db.prepare('select value from mark where name=?').get(name)
    return (row?.value as string | undefined) ?? null
  }

  setMark(name: string, value: string): void {
    this.db
      .prepare(
        'insert into mark(name,value) values(?,?) on conflict(name) do update set value=excluded.value'
      )
      .run(name, value)
  }

  /** True when this piece was already handled in this very wording. */
  isDone(key: string, hash: string): boolean {
    return this.db.prepare('select 1 from done where key=? and hash=?').get(key, hash) !== undefined
  }

  knows(key: string): boolean {
    return this.db.prepare('select 1 from done where key=?').get(key) !== undefined
  }

  setDone(key: string, hash: string): void {
    this.db
      .prepare(
        'insert into done(key,hash,at) values(?,?,?) on conflict(key) do update set hash=excluded.hash, at=excluded.at'
      )
      .run(key, hash, Date.now())
  }

  putRecords(entries: Entry[]): void {
    const put = this.db.prepare(
      'insert into record(type,id,changed,json) values(?,?,?,?) on conflict(type,id) do update set changed=excluded.changed, json=excluded.json'
    )
    this.db.exec('begin immediate')
    try {
      for (const entry of entries) {
        put.run(entry.type, entry.id, entry.changed, JSON.stringify(entry.record))
      }
      this.db.exec('commit')
    } catch (error) {
      this.db.exec('rollback')
      throw error
    }
  }

  /** The record is gone at its source: the plan no longer sees it. The tree keeps its node. */
  dropRecords(type: string, ids: string[]): void {
    const drop = this.db.prepare('delete from record where type=? and id=?')
    for (const id of ids) {
      drop.run(type, id)
    }
  }

  ids(type: string): string[] {
    return this.db
      .prepare('select id from record where type=?')
      .all(type)
      .map((row) => row.id as string)
  }

  records(): Entry[] {
    return this.db
      .prepare('select type,id,changed,json from record order by type, id')
      .all()
      .map(entryOf)
  }

  recordsOf(type: string): Entry[] {
    return this.db
      .prepare('select type,id,changed,json from record where type=? order by id')
      .all(type)
      .map(entryOf)
  }

  record(type: string, id: string): Entry | null {
    const row = this.db
      .prepare('select type,id,changed,json from record where type=? and id=?')
      .get(type, id)
    return row ? entryOf(row) : null
  }

  lastMoved(node: string): number {
    return (this.db.prepare('select at from moved where node=?').get(node)?.at as number) ?? 0
  }

  setMoved(nodes: string[]): void {
    const set = this.db.prepare(
      'insert into moved(node,at) values(?,?) on conflict(node) do update set at=excluded.at'
    )
    for (const node of nodes) {
      set.run(node, Date.now())
    }
  }

  startRun(how: string): number {
    return Number(
      this.db.prepare('insert into run(started,how) values(?,?)').run(Date.now(), how)
        .lastInsertRowid
    )
  }

  noteRun(id: number, step: string, numbers: Record<string, number>, ended = false): void {
    this.db
      .prepare('update run set step=?, numbers=?, ended=? where id=?')
      .run(step, JSON.stringify(numbers), ended ? Date.now() : null, id)
  }

  close(): void {
    this.db.close()
  }
}

const entryOf = (row: Record<string, unknown>): Entry => ({
  type: row.type as string,
  id: row.id as string,
  changed: row.changed as string | null,
  record: JSON.parse(row.json as string) as Record<string, unknown>
})
