import type { CompositeYearlyProjection } from "types/independence"
import type { ProjectedYear } from "./fiTrajectory"

type RowWithLockedBuckets = Pick<
  ProjectedYear,
  "housingValue" | "cpfNonLiquidValue"
>

// svc-retire's RetirementPhaseProjector can leave a sub-cent housingValue
// residue (BigDecimal scale artefacts) even for users with no real estate,
// which makes a `housingValue > 0` gate render a phantom Housing legend
// entry. Netting cpfNonLiquidValue out + max(0, ...) collapses that
// residue to zero while leaving real-property scenarios untouched.
export function netHousingValue(row: RowWithLockedBuckets): number {
  const cpfNonLiquid = row.cpfNonLiquidValue ?? 0
  const rawHousing = row.housingValue ?? 0
  return Math.max(0, rawHousing - cpfNonLiquid)
}

/** What is held at an age; nothing when a part of it is not known. */
export interface WealthLayers {
  age: number
  liquidValue?: number
  housingValue?: number
  annuitizedValue?: number
}

export interface WealthJourneyChartRow extends WealthLayers {
  planName: string
}

export interface WealthJourneyChartData {
  chartData: WealthJourneyChartRow[]
  hasHousingLayer: boolean
  hasAnnuitizedLayer: boolean
}

// svc-retire's PlanAllocationService folds CPF MA (composite non-liquid) into
// `housingValue` upstream. For users with no real estate but a CPF MA balance,
// the raw `housingValue` is non-zero even though the chart's Housing layer is
// supposed to mean Property only. [netHousingValue] recovers the pure property
// share; if it's zero, the Housing legend entry is dropped so the user isn't
// told they own real estate they don't have.
export function buildWealthJourneyChartData(
  yearlyProjections: CompositeYearlyProjection[],
  atYearStart = false,
): WealthJourneyChartData {
  const chartData = wealthLayers(yearlyProjections, atYearStart).map(
    (layers, index) => ({
      ...layers,
      planName: yearlyProjections[index].planName,
    }),
  )
  return { chartData, ...lockedLayers(chartData) }
}

/**
 * What is held at the end of each year, or as it opens. svc-retire answers the
 * locked parts for the end only: a year opens with those of the year before.
 * That leaves the first year out when there are any.
 */
export function wealthLayers(
  years: ProjectedYear[],
  atYearStart: boolean,
): WealthLayers[] {
  const ends = years.map((year) => ({
    age: year.age ?? 0,
    liquidValue: year.endingBalance,
    housingValue: netHousingValue(year),
    annuitizedValue: year.annuitizedValue ?? 0,
  }))
  if (!atYearStart) return ends
  const { hasHousingLayer, hasAnnuitizedLayer } = lockedLayers(ends)
  const isAllLiquid = !hasHousingLayer && !hasAnnuitizedLayer
  return ends.map(({ age }, index) => {
    const liquidValue = years[index].startingBalance
    if (index > 0) return { ...ends[index - 1], age, liquidValue }
    return isAllLiquid ? { age, liquidValue } : { age }
  })
}

/** Which locked parts there are to draw. */
export const lockedLayers = (
  layers: WealthLayers[],
): { hasHousingLayer: boolean; hasAnnuitizedLayer: boolean } => ({
  hasHousingLayer: layers.some((p) => (p.housingValue ?? 0) > 0),
  hasAnnuitizedLayer: layers.some((p) => (p.annuitizedValue ?? 0) > 0),
})
