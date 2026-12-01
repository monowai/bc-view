// ============ Monthly Spend Log ============

/** One category's actual spend for one month (svc-retire monthly_spend; the user's, shared by all their plans). */
export interface SpendEntry {
  /** YYYY-MM */
  month: string
  categoryLabelId: string
  categoryName: string
  actual: number | null
  currency: string
  /** Filled by svc-retire from the budget for a past month the user left unrecorded. */
  estimated: boolean
}

/** The bank withdrawal svc-retire posted for one month's actual spend. */
export interface SpendDebit {
  /** YYYY-MM */
  month: string
  portfolioId: string
  /** The private bank account debited. */
  cashAssetId: string
  trnId: string
  amount: number
  currency: string
}

/** A bank account to debit, and the portfolio that holds it. */
export type SpendAccountRef = Pick<SpendDebit, "portfolioId" | "cashAssetId">

export interface SpendResponse {
  data: SpendEntry[]
  debits?: SpendDebit[]
  /** The account the user last chose to debit; null when none. */
  account?: SpendAccountRef | null
}

export interface SpendRequest {
  currency: string
  entries: Array<
    Pick<SpendEntry, "categoryLabelId" | "categoryName" | "actual">
  >
  /** The account to debit for the month's actual total; null debits nothing. */
  debit: SpendAccountRef | null
}

/** One category on a month's spend form (svc-retire `GET /spend/{month}/sheet`). */
export interface SpendSheetRow {
  categoryLabelId: string
  categoryName: string
  /** The budget plan's monthly budget; null when there is none to compare. */
  budget: number | null
  /** Recorded (or estimated); starts at [budget] when the month has none, see [seeded]. */
  actual: number | null
  estimated: boolean
  /** [actual] is the budget, offered because the month has no actual yet. */
  seeded: boolean
}

/**
 * One month's spend form, built by svc-retire: rows in display order (the
 * owner's categories, then the budget plan's custom ones), the budget of the
 * phase covering today, the month's withdrawal and the remembered account.
 */
export interface SpendSheetResponse {
  /** YYYY-MM */
  month: string
  /** The log's currency, else the budget plan's; null with neither. */
  currency: string | null
  /** The budget plan's expenses currency; null without one. Every budget is null when it differs from [currency]. */
  budgetCurrency: string | null
  rows: SpendSheetRow[]
  /** The withdrawal posted for the month; null when none. */
  debit: (SpendAccountRef & { amount: number; currency: string }) | null
  /** The account the user last chose to debit; null when none. */
  account: SpendAccountRef | null
}
