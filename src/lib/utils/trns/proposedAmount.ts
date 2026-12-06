import { ProposedTransaction } from "types/proposed"
import { calculateTradeAmount } from "./tradeUtils"

/** The amount a proposed trade carries after its review edits, net of its own tax. */
export const editedTradeAmount = (t: ProposedTransaction): number =>
  calculateTradeAmount(
    t.quantity,
    t.editedPrice ?? t.price,
    t.tax,
    t.editedFees ?? t.fees ?? 0,
    t.trnType,
  )

/** A dividend edited down to nothing records no income, so it is not saved. */
export const isWorthlessDividend = (t: ProposedTransaction): boolean =>
  t.trnType === "DIVI" && editedTradeAmount(t) <= 0
