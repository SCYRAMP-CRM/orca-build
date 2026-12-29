import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SCHEMA_VERSION } from './schema.ts'
import { Store } from './store.ts'

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true })
  }
})

describe('a tree written by an older engine is opened by this one', () => {
  it('gets the questions table, and keeps everything that was in it', () => {
    const folder = mkdtempSync(join(tmpdir(), 'knowledge-migration-'))
    folders.push(folder)
    const file = join(folder, 'tree.db')
    // A tree as engine version 1 left it: no questions table.
    const old = new Store(file)
    old.db.exec('drop table question; pragma user_version = 1;')
    old.run("insert into meta(key, value) values ('kept', 'yes')")
    old.db.close()

    const store = new Store(file)
    expect(store.get('pragma user_version')?.user_version).toBe(SCHEMA_VERSION)
    expect(store.all('select count(*) as n from question')[0]?.n).toBe(0)
    expect(store.get("select value from meta where key = 'kept'")?.value).toBe('yes')
    store.db.close()

    // Opened again, nothing is run a second time.
    const again = new Store(file)
    expect(again.get('pragma user_version')?.user_version).toBe(SCHEMA_VERSION)
    again.db.close()
  })

  it('refuses a tree from a newer engine, as before', () => {
    const folder = mkdtempSync(join(tmpdir(), 'knowledge-migration-'))
    folders.push(folder)
    const file = join(folder, 'tree.db')
    const store = new Store(file)
    store.db.exec(`pragma user_version = ${SCHEMA_VERSION + 1}`)
    store.db.close()
    expect(() => new Store(file)).toThrow(/newer version/)
  })
})
