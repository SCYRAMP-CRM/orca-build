import { useState, type ReactNode } from 'react'
import './accounts-scope.css'
import { PortalRootContext } from './ui/portal-root'
import { Toaster } from './ui/sonner'
import { TooltipProvider } from './ui/tooltip'

/**
 * The Accounts page's own root: every style of the page is scoped to this element (class accounts-orig, see accounts-scope.css), and what Radix draws in a portal (dialogs, menus, tooltips)
 * is drawn inside it. It fills the area Orca gives the page and scrolls with it.
 */
export function AccountsRoot({ children }: { children: ReactNode }) {
  const [root, setRoot] = useState<HTMLElement | null>(null)
  return (
    <div ref={setRoot} className="accounts-orig">
      <PortalRootContext value={root}>
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </PortalRootContext>
    </div>
  )
}
