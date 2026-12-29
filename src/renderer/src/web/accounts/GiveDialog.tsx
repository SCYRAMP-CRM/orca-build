import { useEffect, useState } from 'react'
import { GiftIcon } from 'lucide-react'
import type { GiftRow, PersonRow } from '../../../../shared/accounts-page/accounts-gifts-types'
import {
  GIFT_DEFAULT_DAYS,
  GIFT_MAX_DAYS
} from '../../../../shared/accounts-page/accounts-gifts-types'
import type { TabsSubset } from '../../../../shared/accounts-tabs/codebase-tabs'
import { dateWords } from '../../../../shared/accounts-tabs/accounts-table'
import { loadTabs } from './codebase-tabs-data'
import { giveSetup, loadGifts, loadPeople, takeBackGift } from './gifts-data'
import { useGiftAddress } from './gifts-context'
import { Button } from './ui/button'
import { ConfirmDialog } from './ui/confirm-dialog'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from './ui/dialog'
import { Input } from './ui/input'
import { toast } from './ui/sonner'

// "Give to a person": one codebase, some of its environment sets, a person of the CRM and for how many days (7 to start with). Under it, who has this codebase and until when, with Take back.
// Only while the server says giving is on (gifts-context.ts).

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const selectClass =
  'h-9 w-full min-w-0 rounded-md border border-hairline-control bg-surface-card px-2 text-body-sm text-body-strong pointer-coarse:h-11 pointer-coarse:text-body-md'
const STATE_WORDS = { active: 'Active', expired: 'Ended', 'taken-back': 'Taken back' } as const

export function GiveButton({
  codebaseId,
  codebaseName
}: {
  codebaseId: string
  codebaseName: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-label="Give this codebase to a person"
        onClick={() => setOpen(true)}
      >
        <GiftIcon aria-hidden />
        Give
      </Button>
      {open && (
        <GiveDialog
          codebaseId={codebaseId}
          codebaseName={codebaseName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function GiveDialog({
  codebaseId,
  codebaseName,
  onClose
}: {
  codebaseId: string
  codebaseName: string
  onClose: () => void
}) {
  const address = useGiftAddress()
  const [subsets, setSubsets] = useState<TabsSubset[] | null>(null)
  const [people, setPeople] = useState<PersonRow[] | null>(null)
  const [gifts, setGifts] = useState<GiftRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [personId, setPersonId] = useState('')
  const [days, setDays] = useState(String(GIFT_DEFAULT_DAYS))
  const [working, setWorking] = useState(false)
  const [taking, setTaking] = useState<GiftRow | null>(null)

  const reloadGifts = () =>
    loadGifts().then((all) => setGifts(all.filter((g) => g.codebaseId === codebaseId)))
  useEffect(() => {
    let alive = true
    void Promise.all([loadTabs(codebaseId), loadPeople(), loadGifts()])
      .then(([tabs, who, all]) => {
        if (!alive) return
        setSubsets(tabs.subsets)
        setPeople(who)
        setGifts(all.filter((g) => g.codebaseId === codebaseId))
      })
      .catch((e) => alive && setError(message(e)))
    return () => {
      alive = false
    }
  }, [codebaseId])

  const n = Number(days)
  const daysOk = Number.isInteger(n) && n >= 1 && n <= GIFT_MAX_DAYS
  const ready = picked.length > 0 && personId !== '' && daysOk && !working
  const give = async () => {
    setWorking(true)
    try {
      const row = await giveSetup({ codebaseId, subsetIds: picked, personId, days: n })
      toast.success(`Given to ${row.personName}.`)
      setPicked([])
      await reloadGifts()
    } catch (e) {
      toast.error(message(e))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[560px] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Give {codebaseName} to a person</DialogTitle>
          <DialogDescription>
            Choose what this person may read, who they are, and for how long. They sign in with
            their CRM name and password at the address below. They can only read: they cannot change
            anything, and a value stays hidden until they press Show.
          </DialogDescription>
          {address ? (
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 rounded-md bg-surface-strong px-2 py-1 font-mono text-code-sm break-all text-ink">
                {address}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  void navigator.clipboard?.writeText(address).then(
                    () => toast.success('Address copied.'),
                    () =>
                      toast.error('Your browser would not copy. Select the address and copy it.')
                  )
                }
              >
                Copy address
              </Button>
            </div>
          ) : (
            <p role="status" className="text-body-sm text-body-strong">
              Only this computer's own address is known here, and nobody else can open that one. No
              outside name for this computer is set up yet, so there is no address to send. Ask
              whoever set it up to add one.
            </p>
          )}
        </DialogHeader>
        {error && (
          <p role="alert" className="text-body-sm text-error">
            {error}
          </p>
        )}
        {!error && (!subsets || !people) && <p className="text-body-sm text-body">Loading…</p>}
        {subsets && people && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (ready) void give()
            }}
          >
            <fieldset className="flex flex-col gap-2">
              <legend className="text-caption text-body">Environments to give</legend>
              {subsets.length === 0 && (
                <p className="text-body-sm text-body">This codebase has no environments yet.</p>
              )}
              {subsets.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-body-sm text-body-strong">
                  <input
                    type="checkbox"
                    checked={picked.includes(s.id)}
                    onChange={(e) =>
                      setPicked((p) =>
                        e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)
                      )
                    }
                  />
                  {s.name}
                  <span className="text-body">({s.vars.length})</span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1 text-caption text-body">
              Person
              <select
                className={selectClass}
                value={personId}
                onChange={(e) => setPersonId(e.target.value)}
              >
                <option value="">Choose a person</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.email ? `${p.name} (${p.email})` : p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              For how many days
              <Input
                type="number"
                min={1}
                max={GIFT_MAX_DAYS}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="h-9 w-28 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong"
              />
            </label>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="secondary">
                  Close
                </Button>
              </DialogClose>
              <Button type="submit" disabled={!ready}>
                {working ? 'Giving…' : 'Give'}
              </Button>
            </DialogFooter>
          </form>
        )}
        {gifts.length > 0 && (
          <section aria-label="Given" className="flex flex-col gap-2 border-t border-hairline pt-4">
            <h3 className="text-title-sm text-ink">Given</h3>
            <p className="text-caption text-body">
              Taking it back stops them opening it again. It does not erase copies they already
              made, so change the value as well if it matters.
            </p>
            <ul className="flex flex-col gap-2">
              {gifts.map((g) => (
                <li
                  key={g.id}
                  className="flex flex-col gap-1 rounded-md border border-hairline-soft bg-surface-card p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-body-sm font-medium text-ink">{g.personName}</span>
                    <span className="text-caption text-body">{STATE_WORDS[g.state]}</span>
                  </div>
                  <p className="text-caption text-body [overflow-wrap:anywhere]">
                    {g.setNames.join(', ')}
                  </p>
                  <p className="text-caption text-body">
                    Given {dateWords(g.givenAt)}, until {dateWords(g.expiresAt)}.{' '}
                    {g.opens
                      ? `Opened ${g.opens} time${g.opens === 1 ? '' : 's'}, last ${dateWords(g.lastOpenedAt)}.`
                      : 'Not opened yet.'}
                  </p>
                  {g.state === 'active' && (
                    <div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setTaking(g)}
                      >
                        Take back
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </DialogContent>
      <ConfirmDialog
        open={taking !== null}
        onOpenChange={(o) => !o && setTaking(null)}
        title={`Take back from ${taking?.personName ?? ''}?`}
        detail="They can no longer open it. Copies they already made stay with them, so change the value as well if it matters."
        action="Take back"
        onConfirm={async () => {
          if (!taking) return
          await takeBackGift(taking.id)
          toast.success('Taken back.')
          await reloadGifts()
        }}
      />
    </Dialog>
  )
}
