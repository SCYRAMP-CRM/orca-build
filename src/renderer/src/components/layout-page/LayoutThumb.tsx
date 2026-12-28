import type { LayoutSnapshot } from './layout-model'

/** A small drawing of a layout: one box per screen, one bar per tab, the open tab filled. Grays only, no text. */
export function LayoutThumb({ snapshot }: { snapshot: LayoutSnapshot }): React.JSX.Element {
  return (
    <div
      aria-hidden
      data-layout-thumb=""
      className="flex h-12 w-20 shrink-0 gap-0.5 rounded-sm border border-border bg-muted/40 p-0.5"
    >
      {snapshot.screens.map((screen, screenIndex) => (
        <div
          key={screenIndex}
          className="flex min-w-0 flex-1 flex-col gap-px rounded-[2px] border border-border/70 bg-background p-px"
        >
          <div className="flex h-1.5 shrink-0 gap-px">
            {screen.tabs.slice(0, 6).map((_, tabIndex) => (
              <span
                key={tabIndex}
                className={
                  tabIndex === screen.activeIndex
                    ? 'min-w-0 flex-1 rounded-[1px] bg-foreground/60'
                    : 'min-w-0 flex-1 rounded-[1px] bg-foreground/20'
                }
              />
            ))}
          </div>
          <div className="min-h-0 flex-1 rounded-[1px] bg-foreground/10" />
        </div>
      ))}
    </div>
  )
}
