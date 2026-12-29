import React from "react"
import LeftOutNote from "@components/ui/LeftOutNote"
import type { LeftOut } from "types/beancounter"

/**
 * Whether all that is held is in `leftOut`: svc-position then knows neither
 * growth nor what was paid in, on any day.
 */
export const hasNoGrowth = (
  series: { growthOf1000: number | null; netContributions: number | null }[],
  leftOut: LeftOut[] | undefined,
): boolean =>
  (leftOut ?? []).length > 0 &&
  series.every(
    (point) => point.growthOf1000 === null && point.netContributions === null,
  )

/** In place of a performance chart that {@link hasNoGrowth}: why. */
export default function NoGrowth({
  leftOut,
}: {
  leftOut: LeftOut[] | undefined
}): React.ReactElement {
  return (
    <div data-testid="no-growth" className="p-8 text-center text-gray-500">
      <p className="mb-1">No growth to show</p>
      <LeftOutNote leftOut={leftOut} />
    </div>
  )
}
