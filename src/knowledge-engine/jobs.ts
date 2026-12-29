import type { Core } from './core.ts'
import { newUid } from './store.ts'

export type JobKind = 'link' | 'summary' | 'place' | 'double' | 'old' | 'gap' | 'question'
type NewJob = {
  kind: JobKind
  key: string
  nodes?: number[]
  entries?: { type: string; id: string }[]
  text: string
  rank?: number
}

/** One open job per key; asking again reopens it and does not make a second one. */
export function putJob(core: Core, job: NewJob): void {
  core.store.run(
    `insert into job(uid, kind, key, nodes, entries, text, rank, at) values (?,?,?,?,?,?,?,?)
     on conflict(key) do update set state='open', nodes=excluded.nodes, entries=excluded.entries, text=excluded.text, at=excluded.at`,
    newUid('j'),
    job.kind,
    job.key,
    JSON.stringify(job.nodes ?? []),
    JSON.stringify(job.entries ?? []),
    job.text,
    job.rank ?? 0,
    Date.now()
  )
}
