import { Suspense, lazy } from 'react'
import { ErrorBoundary } from './ui/error-boundary'
import { Button } from './ui/button'
import { Skeleton } from './ui/skeleton'

// Accounts loads on first use: whatever it grows into stays out of every other page.
const Accounts = lazy(() => import('./Accounts').then((m) => ({ default: m.Accounts })))

// A loading line while it loads, and a plain message with two ways on when it fails: try again, or reload the page (a reload fetches the code again).
export function AccountsRoute() {
  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <div role="alert" className="mx-auto flex max-w-[640px] flex-col gap-3 px-4 py-10 sm:px-6">
          <h1 className="text-display-md text-ink">Accounts could not be shown</h1>
          <p className="text-body-sm text-body">
            {error.message || 'Something went wrong while the page loaded.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={reset}>
              Try again
            </Button>
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Reload the page
            </Button>
          </div>
        </div>
      )}
    >
      <Suspense
        fallback={
          <Skeleton
            role="status"
            aria-label="Loading Accounts"
            className="mx-4 mt-8 h-40 rounded-lg sm:mx-6"
          />
        }
      >
        <Accounts />
      </Suspense>
    </ErrorBoundary>
  )
}
