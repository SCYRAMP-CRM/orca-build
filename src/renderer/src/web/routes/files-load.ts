import { useCallback, useEffect, useState } from 'react'
import { FilesError } from './files-client'

export type Load<T> =
  | { kind: 'loading' }
  | { kind: 'ready'; data: T }
  | { kind: 'error'; error: FilesError }

/** Loads again when `key` changes or `reload` is called; a slower older answer is dropped. */
export function useLoad<T>(
  key: string,
  loader: (signal: AbortSignal) => Promise<T>
): [Load<T>, () => void] {
  const [state, setState] = useState<{ key: string; load: Load<T> }>()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void loader(controller.signal).then(
      (data) =>
        !controller.signal.aborted &&
        setState({ key: `${key}#${tick}`, load: { kind: 'ready', data } }),
      (error: unknown) =>
        !controller.signal.aborted &&
        setState({
          key: `${key}#${tick}`,
          load: {
            kind: 'error',
            error: error instanceof FilesError ? error : new FilesError(0, 'unknown', '')
          }
        })
    )
    return () => controller.abort()
    // The loader is rebuilt on every render by design; `key` says when it means something else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  const current = state?.key === `${key}#${tick}` ? state.load : undefined
  return [current ?? (state?.key.startsWith(`${key}#`) ? state.load : { kind: 'loading' }), reload]
}
