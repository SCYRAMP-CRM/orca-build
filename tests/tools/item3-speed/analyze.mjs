// Summarise a measure.mjs run: median, p95 and slowest per route and call, with disk load.
// usage: node analyze.mjs <run-dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
const rows = readFileSync(join(dir, 'raw.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)

// typeperf stamps local time; the raw rows are UTC.
const disk = readFileSync(join(dir, 'disk.csv'), 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => line.split('","').map((cell) => cell.replaceAll('"', '')))
  .map(([stamp, idle, bytes, latency, cpu, freeMb]) => ({
    at: new Date(stamp.replace(/^(\d+)\/(\d+)\/(\d+) /, '$3-$1-$2T')).getTime(),
    busy: 100 - Number(idle),
    mbps: Number(bytes) / 1e6,
    latencyMs: Number(latency) * 1000,
    cpu: Number(cpu),
    freeGB: Number(freeMb) / 1024
  }))
  .filter((sample) => Number.isFinite(sample.busy) && Number.isFinite(sample.at))

const rank = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  return { n: sorted.length, median, p95: rank(sorted, 0.95), slowest: sorted.at(-1) }
}

const rounds = new Map()
for (const row of rows) {
  const at = Date.parse(row.at)
  const span = rounds.get(row.round) ?? { from: at, to: at }
  rounds.set(row.round, { from: Math.min(span.from, at), to: Math.max(span.to, at) })
}
const load = [...rounds].map(([round, span]) => {
  const during = disk.filter((s) => s.at >= span.from - 2000 && s.at <= span.to + 2000)
  const mean = (key) => during.reduce((sum, s) => sum + s[key], 0) / (during.length || 1)
  return {
    round,
    samples: during.length,
    diskBusyPct: mean('busy'),
    diskMBps: mean('mbps'),
    diskLatencyMs: mean('latencyMs'),
    cpuPct: mean('cpu'),
    freeGB: mean('freeGB')
  }
})
// A round is disturbed when its disk stayed mostly busy or slow (a deletion burst or restart).
const disturbed = new Set(
  load.filter((r) => r.diskBusyPct > 60 || r.diskLatencyMs > 20).map((r) => r.round)
)

const groups = new Map()
for (const row of rows) {
  if (row.error || row.round === 0 || disturbed.has(row.round)) {
    continue
  }
  const key = `${row.call}|${row.variant}`
  groups.set(key, [...(groups.get(key) ?? []), row.ms])
}
const summary = [...groups].map(([key, values]) => {
  const [call, variant] = key.split('|')
  return { call, variant, ...stats(values) }
})

const mismatches = []
const byCall = new Map()
for (const row of rows) {
  if (row.facts === undefined) {
    continue
  }
  const key = `${row.round}|${row.call}`
  const seen = byCall.get(key)
  if (seen === undefined) {
    byCall.set(key, row.facts)
  } else if (seen !== row.facts) {
    mismatches.push({ round: row.round, call: row.call, variant: row.variant })
  }
}

const result = {
  rows: rows.length,
  errors: rows.filter((row) => row.error).map(({ round, call, variant, error }) => ({ round, call, variant, error })),
  mismatches,
  rounds: rounds.size - 1,
  disturbedRounds: [...disturbed],
  from: rows[0].at,
  to: rows.at(-1).at,
  disk: {
    samples: disk.length,
    busyPct: stats(load.map((r) => r.diskBusyPct)),
    latencyMs: stats(load.map((r) => r.diskLatencyMs)),
    cpuPct: stats(load.map((r) => r.cpuPct)),
    freeGB: { min: Math.min(...load.map((r) => r.freeGB)), max: Math.max(...load.map((r) => r.freeGB)) }
  },
  firstRun: rows.filter((row) => row.round === 0).map(({ call, variant, ms }) => ({ call, variant, ms })),
  summary,
  load
}
writeFileSync(join(dir, 'summary.json'), JSON.stringify(result, null, 1))

const fmt = (ms) => (ms < 20 ? ms.toFixed(1) : String(Math.round(ms)))
console.log(`rounds ${result.rounds}, disturbed ${disturbed.size}, errors ${result.errors.length}, mismatches ${mismatches.length}`)
console.log(`disk busy % med ${fmt(result.disk.busyPct.median)} max ${fmt(result.disk.busyPct.slowest)}; latency ms med ${fmt(result.disk.latencyMs.median)}; cpu % med ${fmt(result.disk.cpuPct.median)}; free GB ${Math.round(result.disk.freeGB.min)}-${Math.round(result.disk.freeGB.max)}`)
console.log('call | route | n | median | p95 | slowest')
for (const s of summary.sort((a, b) => a.call.localeCompare(b.call) || a.variant.localeCompare(b.variant))) {
  console.log(`${s.call} | ${s.variant} | ${s.n} | ${fmt(s.median)} | ${fmt(s.p95)} | ${fmt(s.slowest)}`)
}
