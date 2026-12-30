/** VALUE: what is worth; GAIN: cost, gain and return; INCOME: what it paid; CHANGE: that on the day. */
export type LeftOutFigure = "VALUE" | "GAIN" | "INCOME" | "CHANGE"

/** An asset that a total leaves out, because a figure of it is not known. */
export interface LeftOut {
  assetId: string
  code: string
  name: string | null
  /**
   * NO_PRICE: it is held and has no price. NO_RATE: there is no rate to the
   * total's currency. Nothing of either is in the total.
   *
   * NO_COST: what was paid in is not known. Its value is in the total; its
   * cost, gain and return are not.
   *
   * NO_CHANGE: its value and its gain are in the total; what it changed on the
   * day is not known, as its price is too old.
   *
   * NOT_MEASURED: its owner keeps it out of performance. Only the charts send
   * it; nothing is missing.
   *
   * NO_VALUE: of a portfolio, there is no figure to show. bc-view's own.
   *
   * A later service may send another; read it as NO_PRICE.
   */
  reason:
    | "NO_PRICE"
    | "NO_RATE"
    | "NO_COST"
    | "NO_CHANGE"
    | "NOT_MEASURED"
    | "NO_VALUE"
  /**
   * Whether it is a debt, as an overdrawn account is. A value that leaves one
   * out is not shown at all. Missing when an older service does not say.
   */
  debt?: boolean
  /**
   * The figures it is not in: a reason does not tell its gain from its change
   * on the day. Absent where a service names it for one figure alone.
   */
  figures?: LeftOutFigure[]
}
