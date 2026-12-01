import React from "react"
import { useSWRConfig } from "swr"
import { portfoliosKey } from "@utils/api/client/portfolios"
import { isHoldingsKey, isNetWorthKey } from "@utils/api/client/holdings"
import { isSpendSheetKey } from "@utils/api/client/independence"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import SpendDialog from "@components/features/wealth/SpendDialog"
import { useSpendLog } from "@components/features/wealth/useSpendLog"
import { monthOf } from "@lib/independence/spendSummary"

/**
 * The spend log, loading its own data so it opens from anywhere: the Plan
 * menu or the dashboard card. Needs no plan; the primary plan, if any, only
 * adds a budget. A save refreshes every view of the log.
 */
export default function SpendLogDialog({
  onClose,
  initialMonth,
}: {
  onClose: () => void
  /** `YYYY-MM` to open on; defaults to the current month. */
  initialMonth?: string
}): React.ReactElement {
  const log = useSpendLog()
  const { mutate } = useSWRConfig()

  // A save replaces the whole month, so a form opened over an unloaded log
  // would wipe what is already recorded.
  if (log.spendUnavailable) {
    return (
      <Dialog title="Monthly Spend" onClose={onClose}>
        <p className="text-sm text-loss">
          Could not load your spend. Try again later.
        </p>
      </Dialog>
    )
  }
  if (log.isLoading) {
    return (
      <Dialog title="Monthly Spend" onClose={onClose}>
        <Spinner label="Loading…" />
      </Dialog>
    )
  }
  const currency = log.currency ?? ""
  return (
    <SpendDialog
      budgets={log.budgets}
      entries={log.entries}
      currency={currency}
      // Several currencies share "$"; the code says which one.
      currencySymbol={`${currency} `}
      initialMonth={initialMonth ?? monthOf(new Date())}
      historyMonths={log.historyMonths}
      planCurrency={log.planCurrency}
      accounts={log.accounts}
      onClose={onClose}
      onSaved={() => {
        log.refresh()
        // A save can post, move or remove a bank withdrawal, which moves net worth.
        void mutate(portfoliosKey)
        void mutate(isHoldingsKey)
        void mutate(isNetWorthKey)
        // Drop every cached month sheet: a save moves its seeding and account.
        void mutate(isSpendSheetKey, undefined, { revalidate: false })
        onClose()
      }}
    />
  )
}
