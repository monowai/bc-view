import { useMemo } from "react"
import { HoldingContract, Position, ValueInOption } from "types/beancounter"
import type { RetirementProjection } from "types/independence"
import { knownPart } from "@lib/leftOut"
import { lacksValuation } from "@lib/independence/compositeOutlook"

/** Whether anything is held; an amount that is not known is something held. */
export const holdsAssets = (
  liquid: number | null,
  nonSpendable: number | null,
): boolean =>
  [liquid, nonSpendable].some((amount) => amount === null || amount > 0)

/** Default non-spendable categories (property typically can't be easily liquidated) */
export const DEFAULT_NON_SPENDABLE_CATEGORIES = ["Property", "Real Estate"]

/**
 * Categories whose balance feeds the Independence projection as a
 * scheduled income stream (CPF LIFE annuity, policy maturity) rather
 * than as drawable principal. NOTE: calculateAssetBreakdown itself does
 * not filter these out — they currently fall into the liquid bucket.
 * Display consumers (e.g. AssetsBreakdown.tsx, plans/[id].tsx) are the
 * ones that exclude them from the spendable pool so the value isn't
 * double-counted against the income column.
 */
export const INCOME_STREAM_CATEGORIES = ["Policies", "Pension"]

/** Each amount is the known part; null when something is held in it and none of it has a value. */
export interface AssetBreakdown {
  /** Liquid/spendable assets (everything except property) */
  liquidAssets: number | null
  /** Non-spendable/illiquid assets (property, real estate) */
  nonSpendableAssets: number | null
  /** Total assets (liquid + non-spendable) */
  totalAssets: number | null
  /** Whether holdings data is available */
  hasAssets: boolean
  /** Whether holdings data has been received (true even when portfolio is empty) */
  isLoaded: boolean
}

/**
 * Calculates liquid vs non-spendable asset breakdown from holdings data.
 * Property/Real Estate is considered non-spendable by default, everything else is liquid.
 *
 * @param holdingsData - Aggregated holdings from svc-position
 * @param valueIn - Which currency value to use (PORTFOLIO, BASE, or TRADE). Defaults to PORTFOLIO.
 * @param nonSpendableCategories - Categories to consider non-spendable. Defaults to DEFAULT_NON_SPENDABLE_CATEGORIES.
 * @returns Asset breakdown with liquid, non-spendable, and total values
 */
export function useAssetBreakdown(
  holdingsData: HoldingContract | undefined | null,
  valueIn: ValueInOption = "PORTFOLIO",
  nonSpendableCategories: string[] = DEFAULT_NON_SPENDABLE_CATEGORIES,
): AssetBreakdown {
  return useMemo(() => {
    return calculateAssetBreakdown(
      holdingsData,
      valueIn,
      nonSpendableCategories,
    )
  }, [holdingsData, valueIn, nonSpendableCategories])
}

/**
 * Pure function version for use outside of React components.
 *
 * @param holdingsData - Aggregated holdings from svc-position
 * @param valueIn - Which currency value to use (PORTFOLIO, BASE, or TRADE). Defaults to PORTFOLIO.
 * @param nonSpendableCategories - Categories to consider non-spendable. Defaults to DEFAULT_NON_SPENDABLE_CATEGORIES.
 */
function calculateAssetBreakdown(
  holdingsData: HoldingContract | undefined | null,
  valueIn: ValueInOption = "PORTFOLIO",
  nonSpendableCategories: string[] = DEFAULT_NON_SPENDABLE_CATEGORIES,
): AssetBreakdown {
  if (holdingsData == null) {
    return {
      liquidAssets: 0,
      nonSpendableAssets: 0,
      totalAssets: 0,
      hasAssets: false,
      isLoaded: false,
    }
  }

  if (!holdingsData.positions) {
    return {
      liquidAssets: 0,
      nonSpendableAssets: 0,
      totalAssets: 0,
      hasAssets: false,
      isLoaded: true,
    }
  }

  const positions = Object.values(holdingsData.positions)
  const isNonSpendable = ({ asset }: Position): boolean =>
    nonSpendableCategories.includes(
      asset?.assetCategory?.name || "Uncategorised",
    )
  const valueOf = (held: Position[]): number | null =>
    knownPart(
      held,
      valueIn,
      ({ moneyValues }) => moneyValues?.[valueIn]?.marketValue ?? null,
    ).value
  const liquid = valueOf(positions.filter((p) => !isNonSpendable(p)))
  const nonSpendable = valueOf(positions.filter(isNonSpendable))

  return {
    liquidAssets: liquid,
    nonSpendableAssets: nonSpendable,
    totalAssets: valueOf(positions),
    hasAssets: holdsAssets(liquid, nonSpendable),
    isLoaded: true,
  }
}

const NOT_KNOWN: AssetBreakdown = {
  liquidAssets: null,
  nonSpendableAssets: null,
  totalAssets: null,
  hasAssets: false,
  isLoaded: false,
}

/**
 * What svc-retire counted as held, in the plan's own currency: the form in
 * which a request states it. Not known without a projection.
 */
export function projectedAssets(
  projection: RetirementProjection | null | undefined,
): AssetBreakdown {
  if (!projection || lacksValuation(projection)) return NOT_KNOWN
  const inPlanCurrency = (amount: number): number =>
    amount / (projection.displayFxRate || 1)
  const asked = inPlanCurrency(projection.liquidAssets)
  const nonSpendableAssets = inPlanCurrency(projection.totalAssets) - asked
  // A what-if amount is no answer to what is held.
  const liquidAssets = projection.liquidAssetsWhatIf?.actual ?? asked
  const totalAssets = liquidAssets + nonSpendableAssets
  return {
    liquidAssets,
    nonSpendableAssets,
    totalAssets,
    hasAssets: holdsAssets(liquidAssets, nonSpendableAssets),
    isLoaded: true,
  }
}
