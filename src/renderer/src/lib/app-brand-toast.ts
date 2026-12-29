// Why: toasts are called from about nine hundred files, many with plain English that says "Orca". Rather than touch every call,
// the app builds (renderer and web client) load this file in place of 'sonner' (config/build-plugins/app-brand.ts);
// it puts the app name (shared/app-brand) into the texts a person reads and passes everything else through unchanged.
// Tests and type checks still see the real 'sonner'.
import { toast as sonnerToast } from 'sonner'
import type { ExternalToast } from 'sonner'
import { brandText } from '../../../shared/app-brand/app-brand'

export * from 'sonner'

type Text = Parameters<typeof sonnerToast>[0]

const brandValue = <T>(value: T): T => (typeof value === 'string' ? (brandText(value) as T) : value)

function brandOptions<T extends ExternalToast | undefined>(options: T): T {
  if (!options || typeof options !== 'object') {
    return options
  }
  const next: Record<string, unknown> = { ...options }
  next.description = brandValue(next.description)
  for (const key of ['action', 'cancel'] as const) {
    const part = next[key]
    if (part && typeof part === 'object' && 'label' in part) {
      next[key] = { ...part, label: brandValue((part as { label: unknown }).label) }
    }
  }
  return next as T
}

function brandPromiseMessages(messages: unknown): unknown {
  if (!messages || typeof messages !== 'object') {
    return messages
  }
  const next: Record<string, unknown> = { ...messages }
  for (const key of ['loading', 'success', 'error', 'description']) {
    next[key] = brandValue(next[key])
  }
  return next
}

const TEXT_METHODS = new Set(['success', 'error', 'info', 'warning', 'message', 'loading'])

export const toast: typeof sonnerToast = new Proxy(sonnerToast, {
  apply: (target, thisArg, args: unknown[]) =>
    Reflect.apply(target, thisArg, [brandValue(args[0]), brandOptions(args[1] as never), ...args.slice(2)]),
  get: (target, property, receiver) => {
    const value = Reflect.get(target, property, receiver)
    if (typeof property === 'string' && TEXT_METHODS.has(property) && typeof value === 'function') {
      return (message: Text, options?: ExternalToast) =>
        (value as (m: Text, o?: ExternalToast) => string | number)(brandValue(message), brandOptions(options))
    }
    if (property === 'promise' && typeof value === 'function') {
      return (promise: unknown, messages?: unknown) =>
        (value as (p: unknown, m?: unknown) => unknown)(promise, brandPromiseMessages(messages))
    }
    return value
  }
})
