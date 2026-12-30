import type {
  MonteCarloResult,
  PropertySale,
  PropertySaleReason,
} from "types/independence"

/** The part of a projected year that tells of property. */
export interface PropertyYear {
  age?: number
  housingValue?: number
  propertySales?: PropertySale[]
  propertyLiquidated?: boolean
}

/** The part of a plan's or a journey's projection that tells of property. */
export interface PropertyProjection {
  accumulationProjections?: PropertyYear[]
  /** Absent until svc-retire has worked the plan out. */
  yearlyProjections?: PropertyYear[]
  liquidationAge?: number
  depletionAge?: number
}

/** The age property is sold at, and why. */
export interface PropertySaleAge {
  age: number
  reason: PropertySaleReason
}

/**
 * An older svc-retire sends no {@link PropertyYear.propertySales}. It marks
 * the forced sale only, and from then on every year.
 */
function flaggedSale(
  years: PropertyYear[],
  liquidationAge: number | undefined,
): PropertySaleAge[] {
  const age =
    years.find((year) => year.propertyLiquidated)?.age ?? liquidationAge
  return age == null ? [] : [{ age, reason: "OUT_OF_MONEY" }]
}

/** The reasons property is sold in one year, each named once. */
const saleReasons = (year: PropertyYear): PropertySaleReason[] => [
  ...new Set((year.propertySales ?? []).map(({ reason }) => reason)),
]

/** Every projected year, those before retirement first. */
const allYears = ({
  accumulationProjections = [],
  yearlyProjections = [],
}: PropertyProjection): PropertyYear[] => [
  ...accumulationProjections,
  ...yearlyProjections,
]

/** When svc-retire sells property, and why, in the order it happens. */
export function propertySales(
  projection: PropertyProjection,
): PropertySaleAge[] {
  const years = allYears(projection)
  if (!years.some((year) => year.propertySales)) {
    return flaggedSale(years, projection.liquidationAge)
  }
  return years.flatMap((year) => {
    const { age } = year
    return age == null
      ? []
      : saleReasons(year).map((reason) => ({ age, reason }))
  })
}

/** A sale in one line, the same words wherever it is told. */
export const propertySaleSentence = ({
  age,
  reason,
}: PropertySaleAge): string =>
  reason === "PLANNED"
    ? `Your home is sold at ${age}, as planned.`
    : `Your home is sold at ${age} to cover spending.`

/** A sale as a mark on a chart. */
export const propertySaleLabel = ({ age, reason }: PropertySaleAge): string =>
  reason === "PLANNED"
    ? `Home sold at ${age}, as planned`
    : `Home sold at ${age}`

/**
 * What the plan does with the owner's home, to follow the sentence that says
 * how long the money lasts. "Kept" is said only where money runs out with a
 * home still owned: that is what the owner chose over selling it.
 */
export function propertyNotes(
  projection: PropertyProjection,
  neverSell: boolean,
): string[] {
  const sales = propertySales(projection)
  if (sales.length > 0) return sales.map(propertySaleSentence)
  const { depletionAge } = projection
  const ownedAtDepletion = allYears(projection).some(
    ({ age, housingValue = 0 }) => age === depletionAge && housingValue > 0,
  )
  return neverSell && depletionAge != null && ownedAtDepletion
    ? ["Your home is kept."]
    : []
}

/** `sentence`, which says how long the money lasts, with its {@link propertyNotes}. */
export const withPropertyNotes = (
  sentence: string,
  projection: PropertyProjection,
  neverSell: boolean,
): string => [sentence, ...propertyNotes(projection, neverSell)].join(" ")

/** The {@link propertySaleSentence} of each year that has a sale, by age. */
export function saleSentencesByAge(
  projection: PropertyProjection,
): Map<number, string[]> {
  const byAge = new Map<number, string[]>()
  for (const sale of propertySales(projection)) {
    byAge.set(sale.age, [
      ...(byAge.get(sale.age) ?? []),
      propertySaleSentence(sale),
    ])
  }
  return byAge
}

const inRuns = (runs: number, result: MonteCarloResult): string =>
  `in ${runs.toLocaleString("en-US")} of ${result.iterations.toLocaleString("en-US")} runs`

/** The planned sales of a stress test, each with the runs that reached it. */
export const simulatedPlannedSales = (result: MonteCarloResult): string[] =>
  result.yearlyBands.flatMap(({ age, year, propertySales: sales = [] }) =>
    sales
      .filter(({ reason }) => reason === "PLANNED")
      .map(
        ({ runs }) =>
          `Your home is sold at ${age ?? year}, as planned, ${inRuns(runs, result)}.`,
      ),
  )

/** How often a stress test sold property for want of money; null when never. */
export function simulatedForcedSales(result: MonteCarloResult): string | null {
  const { liquidatedCount, medianLiquidationAge } = result
  if (liquidatedCount === 0) return null
  const when =
    medianLiquidationAge == null ? "" : `, typically at ${medianLiquidationAge}`
  return `Your home is sold to cover spending ${inRuns(liquidatedCount, result)}${when}.`
}
