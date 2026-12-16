import type { Portfolio } from "types/beancounter"
import { solePortfolio } from "@lib/user/zenMode"
import { holdingsHref } from "./holdingsHref"

/** Every portfolio's holdings in one view, with what they pay. */
export const AGGREGATED_HOLDINGS_PATH = "/holdings/aggregated"

/**
 * Where a net worth figure drills in to: the holdings that add up to it.
 *  - A single (active) portfolio: straight to that portfolio's holdings;
 *    aggregating one portfolio is pointless. Keyed off `solePortfolio`, the
 *    shared notion of "the one portfolio": drilling needs a concrete target,
 *    which only exists when there is exactly one.
 *  - Otherwise: the aggregated holdings of exactly those portfolios. The codes
 *    are passed explicitly so the drill-down matches the total even if the
 *    backend's notion of "all portfolios" ever diverges from this set.
 */
export function netWorthHoldingsHref(portfolios: Portfolio[]): string {
  const sole = solePortfolio(portfolios)
  if (sole) return holdingsHref(sole.code)
  if (portfolios.length === 0) return AGGREGATED_HOLDINGS_PATH
  return `${AGGREGATED_HOLDINGS_PATH}?codes=${encodeURIComponent(
    portfolios.map((p) => p.code).join(","),
  )}`
}
