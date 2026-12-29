import {
  createElement,
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentPropsWithoutRef,
  type ElementType,
  type ForwardedRef,
  type ReactNode
} from 'react'

// The original page animates with the `motion` library, which Orca does not carry (and takes no new package for). This module has the few names the page uses (motion.div, AnimatePresence, LayoutGroup,
// useReducedMotion, the Transition type) with the same props, and does the part that can be seen at rest the same way: a thing that enters fades and moves in over CSS transitions to the values in
// `animate`. What leaves does so at once (no exit animation), and a shared "layout" indicator (the sliding underline of a tab) simply sits under the chosen item.

export type Transition = {
  type?: string
  duration?: number
  ease?: readonly number[] | string
  visualDuration?: number
  bounce?: number
  delay?: number
}

type Values = {
  opacity?: number
  scale?: number
  scaleX?: number
  x?: number
  y?: number
  pointerEvents?: string
  transition?: Transition
}
type MotionProps = {
  initial?: Values | boolean
  animate?: Values
  exit?: Values
  transition?: Transition
  layout?: boolean | string
  layoutId?: string
  variants?: unknown
  whileTap?: unknown
  whileHover?: unknown
  custom?: unknown
  style?: CSSProperties
}

const transform = (v: Values): string =>
  `translate(${v.x ?? 0}px, ${v.y ?? 0}px) scale(${v.scaleX ?? v.scale ?? 1}, ${v.scale ?? 1})`

function curve(ease: Transition['ease']): string {
  return Array.isArray(ease) && ease.length === 4
    ? `cubic-bezier(${ease.join(',')})`
    : typeof ease === 'string'
      ? ease
      : 'cubic-bezier(0.2, 0, 0, 1)'
}

function seconds(t: Transition | undefined): number {
  if (!t) return 0.2
  if (typeof t.duration === 'number') return t.duration
  if (typeof t.visualDuration === 'number') return t.visualDuration
  return 0.2
}

const STRIP = [
  'initial',
  'animate',
  'exit',
  'transition',
  'layout',
  'layoutId',
  'variants',
  'whileTap',
  'whileHover',
  'custom'
] as const

function make(tag: string) {
  const Component = forwardRef(function MotionElement(
    props: MotionProps & Record<string, unknown>,
    ref: ForwardedRef<HTMLElement>
  ) {
    const { initial, animate, style, ...rest } = props
    for (const k of STRIP) delete rest[k]
    const entering =
      typeof initial === 'object' &&
      initial !== null &&
      typeof animate === 'object' &&
      animate !== null
    const [arrived, setArrived] = useState(!entering)
    useLayoutEffect(() => {
      if (!entering) return
      const frame = requestAnimationFrame(() => setArrived(true))
      return () => cancelAnimationFrame(frame)
    }, [entering])
    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    let motionStyle: CSSProperties = {}
    if (entering) {
      const from = initial as Values
      const to = animate as Values
      const values = arrived ? to : from
      const t = to.transition ?? (props.transition as Transition | undefined)
      motionStyle = {
        opacity: values.opacity ?? 1,
        transform:
          values.scale !== undefined || values.x !== undefined || values.y !== undefined
            ? transform({ ...to, ...values })
            : undefined,
        transition: reduced
          ? 'none'
          : `opacity ${seconds(t)}s ${curve(t?.ease)}, transform ${seconds(t)}s ${curve(t?.ease)}`
      }
    } else if (typeof animate === 'object' && animate !== null) {
      // At rest: the values of `animate`, with no animation to them.
      motionStyle = {
        opacity: animate.opacity,
        transform:
          animate.scaleX !== undefined ||
          animate.scale !== undefined ||
          animate.x !== undefined ||
          animate.y !== undefined
            ? transform(animate)
            : undefined,
        transformOrigin: undefined
      }
    }
    return createElement(tag, { ...rest, ref, style: { ...motionStyle, ...style } })
  })
  return Component
}

type MotionFactory = {
  [
    K in 'div' | 'span' | 'p' | 'li' | 'ul' | 'section' | 'button' | 'a' | 'svg' | 'path' | 'circle'
  ]: React.ForwardRefExoticComponent<
    MotionProps & ComponentPropsWithoutRef<K> & React.RefAttributes<unknown>
  >
}
const cache = new Map<string, unknown>()
export const motion = new Proxy({} as MotionFactory, {
  get(_, tag: string) {
    if (!cache.has(tag)) cache.set(tag, make(tag))
    return cache.get(tag)
  }
})

/** Children are drawn while they are there; one that goes is gone at once. */
export function AnimatePresence({
  children
}: {
  children?: ReactNode
  initial?: boolean
  mode?: string
  onExitComplete?: () => void
}) {
  return <>{children}</>
}

export function LayoutGroup({ children }: { children?: ReactNode; id?: string }) {
  return <>{children}</>
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

export type { ElementType }
void useRef
