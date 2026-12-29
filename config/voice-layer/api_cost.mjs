// Prices and the hard stop on spending for the Claude API way (item 357). Prices: Anthropic's pricing page, 29 Dec 2026.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Fault } from './api_words.mjs'

/** USD per million tokens: input, 1 hour cache write, 5 minute cache write, cache read, output. Anthropic's pricing page, 29 Dec 2026. */
function pricesFor(model, promptTokens) {
  const row = (input, w1, w5, read, out) => ({ input, w1, w5, read, out })
  if (model === 'claude-haiku-5-5') {
    return promptTokens > 100_000 ? row(0.5, 1, 0.625, 0.05, 2.5) : row(0.1, 0.2, 0.125, 0.01, 0.5)
  }
  if (/^claude-(sonnet|opus)-5-[56]$/.test(model)) {
    return model.includes('opus') ? row(4, 8, 5, 0.2, 20) : row(2, 4, 2.5, 0.1, 10)
  }
  // A model the table does not know: the dearest known price of its kind, so the stop comes early rather than late.
  if (model.includes('haiku')) {
    return row(1, 2, 1.25, 0.1, 5)
  }
  return model.includes('opus') ? row(5, 10, 6.25, 0.5, 25) : row(3, 6, 3.75, 0.3, 15)
}

/** Dollars for one request, from the usage Anthropic reports (or, with none, from a pessimistic estimate). */
export function costOf(model, usage) {
  const input = usage.input_tokens ?? 0
  const read = usage.cache_read_input_tokens ?? 0
  const written = usage.cache_creation_input_tokens ?? 0
  const w5 = usage.cache_creation?.ephemeral_5m_input_tokens ?? 0
  const w1 = usage.cache_creation ? (usage.cache_creation.ephemeral_1h_input_tokens ?? 0) : written
  const p = pricesFor(model, input + read + written)
  return (
    (input * p.input + w1 * p.w1 + w5 * p.w5 + read * p.read + (usage.output_tokens ?? 0) * p.out) /
    1e6
  )
}

/** A hard stop on replies and dollars, kept in a file of numbers so a restart cannot start it again from zero. */
export function createBudget({ maxReplies, maxUsd, file } = {}) {
  let state = { replies: 0, usd: 0 }
  if (file) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'))
      state = { replies: Number(saved.replies) || 0, usd: Number(saved.usd) || 0 }
    } catch {
      // No file yet.
    }
  }
  const save = () => {
    if (!file) {
      return
    }
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(`${file}.new`, JSON.stringify(state))
    renameSync(`${file}.new`, file)
  }
  return {
    /** Takes one reply from the allowance before the request is made; throws the budget fault when it would pass a limit. */
    reserve(worstUsd) {
      if (
        (maxReplies !== undefined && state.replies + 1 > maxReplies) ||
        (maxUsd !== undefined && state.usd + worstUsd > maxUsd)
      ) {
        throw new Fault('budget')
      }
      state.replies += 1
      state.usd += worstUsd // held at the worst case until the real figure is known
      save()
      return worstUsd
    },
    settle(heldUsd, realUsd) {
      state.usd = Math.max(0, state.usd - heldUsd + realUsd)
      save()
    },
    snapshot: () => ({
      replies: state.replies,
      usd: Number(state.usd.toFixed(6)),
      maxReplies,
      maxUsd
    })
  }
}
