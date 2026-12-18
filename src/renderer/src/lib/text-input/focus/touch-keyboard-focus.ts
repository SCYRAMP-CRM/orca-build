/**
 * True on a phone or tablet whose main pointer is a finger. There, focusing a text field opens the
 * software keyboard, so code that focuses a field by itself (opening a chat, switching tabs, closing
 * a panel) must skip it: the keyboard opens only when the person taps the field. Desktop keeps the
 * automatic focus.
 */
export function isSoftKeyboardDevice(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true
}
