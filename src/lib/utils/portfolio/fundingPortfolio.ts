import type { Portfolio } from "types/beancounter"

/**
 * The portfolio set to pay for the trades of [portfolio]: its own setting, else its owner's.
 * A trade's own cashPortfolioId comes before it. Undefined when none is set.
 */
export const fundingPortfolioId = (
  portfolio: Portfolio | undefined,
): string | undefined =>
  portfolio?.cashPortfolioId ?? portfolio?.owner?.cashPortfolioId
