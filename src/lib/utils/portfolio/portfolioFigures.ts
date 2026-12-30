import type { Portfolio } from "types/beancounter"

/**
 * What the portfolio is worth, in its base currency. Not known when no
 * valuation has reached it: svc-data then sends 0, without a date.
 */
export const portfolioValue = ({
  marketValue,
  valuedAt,
}: Portfolio): number | null => (marketValue || valuedAt ? marketValue : null)

/** Its change on the day it was valued; not known without a value. */
export const portfolioChange = (portfolio: Portfolio): number | null =>
  portfolioValue(portfolio) === null ? null : (portfolio.gainOnDay ?? null)

/**
 * What that change is measured on: not a balance restated that day. A
 * portfolio last valued before that was stored is measured on its whole value.
 */
export const portfolioChangedValue = (portfolio: Portfolio): number | null =>
  portfolioChange(portfolio) === null
    ? null
    : (portfolio.gainOnDayValue ?? portfolioValue(portfolio))

/** Its return, as a fraction; not known without a value. */
export const portfolioIrr = (portfolio: Portfolio): number | null =>
  portfolioValue(portfolio) === null ? null : portfolio.irr
