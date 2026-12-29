import type { YearlyPercentileBand } from "types/independence"

/** One projected year, as every projection of svc-retire gives it. */
export interface ProjectedYear {
  age?: number
  year: number
  startingBalance: number
  endingBalance: number
  /** What is locked at the year's end. */
  housingValue?: number
  cpfNonLiquidValue?: number
  annuitizedValue?: number
}

/** One point of a chart of the balance against the FI target. */
export interface FiPoint {
  age: number
  balance: number
  /** Null when not known. */
  target: number | null
  /** The year whose end this point shows, for figures given at a year's end. */
  closedYear?: number
}

/**
 * The FI number at each age: today's, risen with prices. svc-retire finds the
 * age of independence by it, so that a flat line would cross at another age.
 */
export const targetByAge =
  (
    fiNumber: number | null | undefined,
    inflationRate: number | undefined,
    currentAge: number | undefined,
  ) =>
  (age: number): number | null =>
    !fiNumber || inflationRate == null || currentAge == null
      ? null
      : fiNumber * (1 + inflationRate) ** (age - currentAge)

/**
 * The years as they open, which is when svc-retire compares the balance with
 * the target. On an age axis, that is the day this age is reached.
 */
export const yearsOpening = (
  years: ProjectedYear[],
  target: (age: number) => number | null,
): FiPoint[] =>
  years.map(({ age = 0, startingBalance }, index) => ({
    age,
    balance: startingBalance,
    target: target(age),
    closedYear: years[index - 1]?.year,
  }))

/**
 * The working years, then those of retirement. The year of retirement can be
 * in both; it is then taken from retirement.
 */
export function yearsOf({
  accumulationProjections: working = [],
  yearlyProjections: retired = [],
}: {
  accumulationProjections?: ProjectedYear[]
  yearlyProjections?: ProjectedYear[]
}): ProjectedYear[] {
  const isTwice =
    retired.length > 0 && working.at(-1)?.age === (retired[0].age ?? 0)
  return [...(isTwice ? working.slice(0, -1) : working), ...retired]
}

/**
 * When the balance falls back under the target after `reachedAge`, and when it
 * is back over it. Null for what does not happen.
 */
export function dipBelowTarget(
  points: FiPoint[],
  reachedAge: number | null,
): { dipBelowAge: number | null; recoveryAge: number | null } {
  if (reachedAge === null) return { dipBelowAge: null, recoveryAge: null }
  const isUnder = ({ balance, target }: FiPoint): boolean =>
    target !== null && balance < target
  const dip = points.find((p) => p.age > reachedAge && isUnder(p))
  const recovery = dip && points.find((p) => p.age > dip.age && !isUnder(p))
  return { dipBelowAge: dip?.age ?? null, recoveryAge: recovery?.age ?? null }
}

/** A point with the simulated range, stacked as `monteCarloBands` draws it. */
export interface FiChartRow {
  age: number
  balance: number
  target: number | null
  p10Base?: number
  outerWidth?: number
  p25Base?: number
  innerWidth?: number
  p50?: number
}

/** The points of the chart, with the range simulated for the end of each year. */
export function fiChartRows(
  points: FiPoint[],
  bands: YearlyPercentileBand[] = [],
): FiChartRow[] {
  const bandByYear = new Map(bands.map((band) => [band.year, band]))
  return points.map(({ closedYear, ...point }) => {
    const band =
      closedYear === undefined ? undefined : bandByYear.get(closedYear)
    if (!band) return point
    return {
      ...point,
      p10Base: band.p10,
      outerWidth: Math.max(0, band.p90 - band.p10),
      p25Base: band.p25,
      innerWidth: Math.max(0, band.p75 - band.p25),
      p50: band.p50,
    }
  })
}

/** The top of the money axis: room above all that is drawn. */
export const fiChartTop = (rows: FiChartRow[]): number =>
  Math.max(
    0,
    ...rows.map((row) =>
      Math.max(
        row.balance,
        row.target ?? 0,
        (row.p10Base ?? 0) + (row.outerWidth ?? 0),
        row.p50 ?? 0,
      ),
    ),
  ) * 1.1 || 1
