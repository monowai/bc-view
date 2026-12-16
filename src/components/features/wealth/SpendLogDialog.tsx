import React from "react"
import { useSWRConfig } from "swr"
import { portfoliosKey } from "@utils/api/client/portfolios"
import { isHoldingsKey, isNetWorthKey } from "@utils/api/client/holdings"
import { isSpendKey } from "@utils/api/client/independence"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import SpendDialog, {
  type SpendTab,
} from "@components/features/wealth/SpendDialog"
import { useSpendLog } from "@components/features/wealth/useSpendLog"
import { monthOf } from "@lib/independence/spendSummary"
import type { StatementRef } from "@lib/home/homeState"

/**
 * The spend log, loading its own data so it opens from anywhere: the Plan
 * menu, the dashboard card or Records. Each month's form is svc-retire's
 * sheet, budgeted from the plan phase the user is in, if any. A save refreshes every
 * view of the log and leaves the dialog open.
 */
export default function SpendLogDialog({
  onClose,
  initialMonth,
  initialTab,
  initialStatement,
}: {
  onClose: () => void
  /** `YYYY-MM` to open on; defaults to the current month. */
  initialMonth?: string
  /** The view to open on; the month's form when not given. */
  initialTab?: SpendTab
  /** A recorded statement the Statement view opens on the review of. */
  initialStatement?: StatementRef
}): React.ReactElement {
  const log = useSpendLog()
  const { mutate } = useSWRConfig()

  // Without the log its currency, and so the accounts it may debit, are unknown.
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
  return (
    <SpendDialog
      initialMonth={initialMonth ?? monthOf(new Date())}
      initialTab={initialTab}
      initialStatement={initialStatement}
      sheets={log.sheets}
      historyMonths={log.historyMonths}
      accounts={log.accounts}
      onClose={onClose}
      onSaved={() => {
        // The month's sheet, the recorded months and the dashboard's history.
        void mutate(isSpendKey)
        // A save can post, move or remove a bank withdrawal, which moves net worth.
        void mutate(portfoliosKey)
        void mutate(isHoldingsKey)
        void mutate(isNetWorthKey)
      }}
    />
  )
}
