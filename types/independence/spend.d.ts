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
  /** `YYYY-MM-DD`: the day this category was withdrawn on its own; null when it went with the rest. */
  paidOn?: string | null
}

/** A private bank account to debit, and the portfolio that holds it. */
export interface SpendAccountRef {
  portfolioId: string
  cashAssetId: string
}

/** The spend log over a window (`GET /spend`), as the dashboard summary reads it. */
export interface SpendResponse {
  data: SpendEntry[]
}

export interface SpendRequest {
  currency: string
  entries: Array<
    Pick<SpendEntry, "categoryLabelId" | "categoryName" | "actual" | "paidOn">
  >
  /**
   * The account to debit: an entry with [paidOn] is withdrawn on its own that
   * day, the rest together. Null debits nothing.
   */
  debit: SpendAccountRef | null
}

/**
 * One category on a month's spend form. [budget] is null when there is none to
 * compare; [seeded] marks an actual started at the budget because the month
 * has nothing recorded yet.
 */
export interface SpendSheetRow {
  categoryLabelId: string
  categoryName: string
  budget: number | null
  actual: number | null
  /** Filled by svc-retire from the budget for a past month the user left unrecorded. */
  estimated: boolean
  seeded: boolean
  /**
   * `YYYY-MM-DD`, always in [month]: the day the category is withdrawn on its
   * own; null when it goes with the rest. svc-retire seeds an empty month from
   * the day last used, already moved into this month.
   */
  paidOn?: string | null
  /**
   * Manual spend: what the user entered by hand, not on a card (such as cash), and
   * withdrawn from the bank. Null when nothing was (seeded, estimated, or card only).
   */
  typed: number | null
  /**
   * The card statements' total so far: read-only. [actual] is [typed] plus
   * this; only [typed] is withdrawn.
   */
  cardTotal: number | null
}

/** A month's spend form, as svc-retire serves it (`GET /spend/{month}/sheet`). */
export interface SpendSheetResponse {
  /** YYYY-MM */
  month: string
  /** The log's currency once anything is recorded, else the budget's, else the user's base currency; null only when svc-retire could not tell. */
  currency: string | null
  /** The budget plan's expenses currency; null without a budget plan. */
  budgetCurrency: string | null
  /** Listed categories in order, then the plan's own, then recorded-but-unlisted. */
  rows: SpendSheetRow[]
  /** The month's withdrawals as one: their account and total; null when none. */
  debit: (SpendAccountRef & { amount: number; currency: string }) | null
  /** The account the user last chose to debit; null when none. */
  account: SpendAccountRef | null
}

/** A recorded category of a month; [budget] null when there is none to compare. */
export interface SpendMonthCategory {
  categoryLabelId: string
  categoryName: string
  actual: number
  budget: number | null
  estimated: boolean
  /**
   * Manual spend: what the user entered by hand, not on a card (such as cash), and
   * withdrawn from the bank. Null when nothing was (seeded, estimated, or card only).
   */
  typed: number | null
  /**
   * The card statements' total so far: read-only. [actual] is [typed] plus
   * this; only [typed] is withdrawn.
   */
  cardTotal: number | null
}

/** How a month's actual spend stands against its budget; NONE when the budget is zero. */
export type BudgetBand = "UNDER" | "ON_BUDGET" | "OVER" | "NONE"

/**
 * A month with at least one actual. [budget] sums the budgets of the recorded
 * categories only: a blank category is unrecorded, not unspent.
 */
export interface SpendMonthSummary {
  /** YYYY-MM */
  month: string
  actual: number
  budget: number
  /** [budget] less [actual], from svc-retire: positive is under budget. Absent from older svc-retire. */
  variance?: number
  /** [actual] as a percentage of [budget], 1dp; zero when the budget is. Absent from older svc-retire. */
  percentOfBudget?: number
  /** Absent from older svc-retire. */
  band?: BudgetBand
  /** Every actual this month was estimated by svc-retire. */
  estimated: boolean
  /** The first of [debitedAccounts]; null when none. */
  debitedFrom: SpendAccountRef | null
  /** The accounts the spend left, by its withdrawals or its bank statements. Absent from older svc-retire. */
  debitedAccounts?: SpendAccountRef[]
  /** The recorded categories, largest actual first. */
  categories: SpendMonthCategory[]
}

/** The recorded months, newest first (`GET /spend/sheets`). */
export interface SpendSheetsResponse {
  currency: string | null
  data: SpendMonthSummary[]
}

/**
 * The budget spend is measured against, as svc-retire decides it
 * (`GET /spend/budget`): the work plan's WORKING expenses while the user
 * works, else the current stage plan's RETIREMENT expenses.
 */
export interface CurrentBudget {
  kind: "WORK_PLAN" | "PLAN"
  /** The work plan's id for WORK_PLAN, the stage plan's for PLAN. */
  id: string
  name: string
  currency: string
  expensePhase: "WORKING" | "RETIREMENT"
}

/** [data] is null when the user has no work plan or plan to budget from. */
export interface CurrentBudgetResponse {
  data: CurrentBudget | null
}
