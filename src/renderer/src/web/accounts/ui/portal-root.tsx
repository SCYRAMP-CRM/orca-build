import { createContext, useContext } from 'react'

// A dialog, a menu, a popover and a tooltip are drawn by Radix in a portal. In the original app that is the page's body; here the page's styles are scoped to its own root element (class
// accounts-orig), so they are drawn inside it. The page's root provides itself here.
export const PortalRootContext = createContext<HTMLElement | null>(null)

export const usePortalRoot = (): HTMLElement | undefined =>
  useContext(PortalRootContext) ?? undefined
