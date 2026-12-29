// The pieces of a Messages API conversation: blocks, the cache mark, and the stream's events (item 357).
import { Fault, classify } from './api_words.mjs'

export const CACHE = { type: 'ephemeral', ttl: '1h' }

export const textBlock = (text) => ({ type: 'text', text })

/** The messages as they go out: a copy, with the cache mark on the last block of the last message. Stored messages stay untouched. */
export function withMark(messages) {
  const copy = messages.map((m) => ({ role: m.role, content: m.content.map((b) => ({ ...b })) }))
  const last = copy.at(-1)
  if (last) {
    last.content.at(-1).cache_control = CACHE
  }
  return copy
}

/** A block of an answer in the shape the API accepts back, or null for one that cannot be sent back. */
export function blockOut(block) {
  if (block.type === 'text') {
    return block.text.trim() ? { type: 'text', text: block.text } : null
  }
  if (block.type === 'thinking') {
    return block.done && block.signature
      ? { type: 'thinking', thinking: block.thinking, signature: block.signature }
      : null
  }
  if (block.type === 'redacted_thinking') {
    return { type: 'redacted_thinking', data: block.data }
  }
  return null
}

/**
 * Applies one server-sent frame of the stream to `result` ({blocks, stop, stopDetails, usage, firstMs}). `hear(piece)` is called for each
 * piece of words. An error event throws a Fault; unknown events (ping, kinds not made yet) change nothing.
 */
export function applyFrame(result, frame, { now, started, hear }) {
  let data = ''
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      data += line.slice(5).trimStart()
    }
  }
  if (!data) {
    return
  }
  let event
  try {
    event = JSON.parse(data)
  } catch {
    return
  }
  switch (event.type) {
    case 'message_start':
      Object.assign(result.usage, event.message?.usage ?? {})
      break
    case 'content_block_start': {
      const b = event.content_block ?? {}
      result.blocks[event.index] =
        b.type === 'text'
          ? { type: 'text', text: b.text ?? '' }
          : b.type === 'thinking'
            ? {
                type: 'thinking',
                thinking: b.thinking ?? '',
                signature: b.signature ?? '',
                done: false
              }
            : b.type === 'redacted_thinking'
              ? { type: 'redacted_thinking', data: b.data }
              : { type: b.type }
      break
    }
    case 'content_block_delta': {
      const b = result.blocks[event.index]
      const d = event.delta ?? {}
      if (b?.type === 'text' && d.type === 'text_delta' && d.text) {
        b.text += d.text
        result.firstMs ??= now() - started
        hear?.(d.text)
      } else if (b?.type === 'thinking' && d.type === 'thinking_delta') {
        b.thinking += d.thinking ?? ''
      } else if (b?.type === 'thinking' && d.type === 'signature_delta') {
        b.signature += d.signature ?? ''
      }
      break
    }
    case 'content_block_stop':
      if (result.blocks[event.index]) {
        result.blocks[event.index].done = true
      }
      break
    case 'message_delta':
      result.stop = event.delta?.stop_reason ?? result.stop
      result.stopDetails = event.delta?.stop_details ?? result.stopDetails
      Object.assign(result.usage, event.usage ?? {})
      break
    case 'error':
      throw new Fault(classify(0, { error: event.error }))
    default:
      break // ping and kinds that do not exist yet
  }
}
