import type { Position } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { DEFAULT_NON_SPENDABLE_CATEGORIES } from "@components/features/independence/useAssetBreakdown"
import { partOf, timesKnown } from "@lib/known"
import { knownPart } from "@lib/leftOut"

/** Expected return of an asset without one of its own (3%). */
export const DEFAULT_EXPECTED_RETURN = 0.03

const isSpendable = ({ asset }: Position): boolean =>
  !DEFAULT_NON_SPENDABLE_CATEGORIES.includes(
    asset.effectiveReportCategory || asset.assetCategory?.name || "Equity",
  )

/**
 * The return expected of what is held, property aside: each holding's own,
 * weighed by its value. Null when none of them has a value; the default stands
 * for no holdings, not for ones that could not be weighed.
 */
export function blendedReturn(positions: Position[]): number | null {
  const known = knownPart(
    positions.filter((p) => isSpendable(p) && p.moneyValues[ValueIn.PORTFOLIO]),
    ValueIn.PORTFOLIO,
  )
  if (known.value === 0) return DEFAULT_EXPECTED_RETURN
  const weighed = known.sum(({ asset, moneyValues }) =>
    timesKnown(
      moneyValues[ValueIn.PORTFOLIO].marketValue,
      asset.expectedReturnRate ?? DEFAULT_EXPECTED_RETURN,
    ),
  )
  return partOf(weighed, known.value)
}
