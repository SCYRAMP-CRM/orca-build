export type DockEasing = 'in' | 'out' | null
export interface DockRoom {
  /** The right margin the page is given, in px. */
  room: number
  easing: DockEasing
}

const NO_ROOM: DockRoom = { room: 0, easing: null }

export function useDockRoom(): DockRoom {
  return NO_ROOM
}
