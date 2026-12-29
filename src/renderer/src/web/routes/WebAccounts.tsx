import { Suspense, useState } from 'react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { WebCrmSignIn } from '../direct-entry/WebCrmSignIn'

// The Accounts page of the web app: a port of an existing page (src/renderer/src/web/accounts), drawn inside its own scoped root.
const AccountsPage = lazyWithRetry(() => import('../accounts/AccountsPage'))

export default function WebAccounts(): React.JSX.Element {
  const [signedIn, setSignedIn] = useState(0)
  return (
    <Suspense fallback={null}>
      <AccountsPage
        key={signedIn}
        signIn={() => <WebCrmSignIn onSignedIn={() => setSignedIn((n) => n + 1)} />}
      />
    </Suspense>
  )
}
