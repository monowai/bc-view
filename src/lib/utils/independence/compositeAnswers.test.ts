import { compositeAnswers } from "@lib/independence/compositeAnswers"
import type { CompositeProjectionResult } from "types/independence"

const row = (age: number, endingBalance: number): { age: number } =>
  ({ age, endingBalance }) as never

const projection = (
  overrides: Partial<CompositeProjectionResult> = {},
): CompositeProjectionResult =>
  ({
    asOfDate: "2026-09-17",
    displayCurrency: "SGD",
    phases: [],
    totalAssets: 0,
    liquidAssets: 500_000,
    fiNumber: 1_000_000,
    runwayYears: 30,
    isSustainable: true,
    yearlyProjections: [
      row(61, 600_000),
      row(62, 900_000),
      row(63, 1_100_000),
      row(64, 1_300_000),
    ],
    warnings: [],
    ...overrides,
  }) as CompositeProjectionResult

describe("compositeAnswers", () => {
  it("says nothing without a projection", () => {
    expect(compositeAnswers(undefined, 60)).toBeNull()
  })

  it("finds the first age the balance reaches the FI number", () => {
    const a = compositeAnswers(projection(), 60)!
    expect(a.fiCrossingAge).toBe(63)
    expect(a.yearsToFi).toBe(3)
  })

  it("reports the gap to FI, and a surplus as a negative gap", () => {
    expect(compositeAnswers(projection(), 60)!.gap).toBe(500_000)
    expect(compositeAnswers(projection(), 60)!.isAchieved).toBe(false)

    const rich = compositeAnswers(projection({ liquidAssets: 1_200_000 }), 60)!
    expect(rich.gap).toBe(-200_000)
    expect(rich.isAchieved).toBe(true)
  })

  it("gives the service's gap where the difference here is another", () => {
    const a = compositeAnswers(projection({ gapToFi: 480_000 }), 60)!
    expect(a.gap).toBe(480_000)
  })

  it("is achieved when income pays for everything and nothing is needed", () => {
    const a = compositeAnswers(
      projection({ fiNumber: 0, fiProgress: 100, gapToFi: -500_000 }),
      60,
    )!
    expect(a.fiNumber).toBe(0)
    expect(a.isAchieved).toBe(true)
  })

  it("flags a trajectory that falls back under the FI line", () => {
    // "FI at 63" on its own would be a half-truth if the money dips back
    // below the target later — the page has to be able to say so.
    const a = compositeAnswers(
      projection({
        yearlyProjections: [
          row(61, 600_000),
          row(62, 1_100_000),
          row(63, 800_000),
        ] as never,
      }),
      60,
    )!
    expect(a.fiCrossingAge).toBe(62)
    expect(a.dipBelowAge).toBe(63)
    expect(a.recoveryAge).toBeNull()
  })

  it("names the age a dip climbs back over the FI line", () => {
    const a = compositeAnswers(
      projection({
        yearlyProjections: [
          row(61, 1_100_000),
          row(62, 900_000),
          row(63, 950_000),
          row(64, 1_050_000),
        ] as never,
      }),
      60,
    )!
    expect(a.dipBelowAge).toBe(62)
    expect(a.recoveryAge).toBe(64)
  })

  it("reports no dip while the balance stays over the FI line", () => {
    const a = compositeAnswers(projection(), 60)!
    expect(a.dipBelowAge).toBeNull()
    expect(a.recoveryAge).toBeNull()
  })

  it("does not claim a crossing when the balance never gets there", () => {
    const a = compositeAnswers(
      projection({
        yearlyProjections: [row(61, 100), row(62, 200)] as never,
      }),
      60,
    )!
    expect(a.fiCrossingAge).toBeNull()
    expect(a.yearsToFi).toBeNull()
    expect(a.dipBelowAge).toBeNull()
  })

  it("stays quiet when the backend sent no FI number", () => {
    // Older svc-retire responses omit fiNumber. Deriving a crossing against
    // zero would mark age 61 as "FI achieved" on every plan.
    const a = compositeAnswers(projection({ fiNumber: undefined }), 60)!
    expect(a.fiNumber).toBeNull()
    expect(a.gap).toBeNull()
    expect(a.fiCrossingAge).toBeNull()
    expect(a.isAchieved).toBe(false)
  })

  it("has no years-to-FI without a current age", () => {
    const a = compositeAnswers(projection(), undefined)!
    expect(a.fiCrossingAge).toBe(63)
    expect(a.yearsToFi).toBeNull()
  })
})

describe("compositeAnswers retired", () => {
  it("is retired once the owner's age reaches the retirement age", () => {
    const a = compositeAnswers(
      projection({ currentAge: 60, retirementAge: 58 }),
      60,
    )!
    expect(a.retired).toBe(true)
  })

  it("is not retired while the owner is short of the retirement age", () => {
    const a = compositeAnswers(
      projection({ currentAge: 59, retirementAge: 65 }),
      59,
    )!
    expect(a.retired).toBe(false)
  })

  it("is not retired when the projection carries no retirement age", () => {
    expect(compositeAnswers(projection(), 60)!.retired).toBe(false)
  })
})

describe("compositeAnswers with svc-retire's own age", () => {
  const year = (age: number, startingBalance: number): never =>
    ({ age, year: 1966 + age, startingBalance, endingBalance: 0 }) as never

  // Today's number is passed at 61, the number risen with prices at 62.
  const answered = (
    overrides: Partial<CompositeProjectionResult> = {},
  ): CompositeProjectionResult =>
    projection({
      currentAge: 60,
      fiAchievementAge: 62,
      realYearsToFi: 2,
      phases: [{ assumptions: { inflationRate: 0.1 } }] as never,
      accumulationProjections: [year(60, 500_000), year(61, 1_050_000)],
      yearlyProjections: [
        year(62, 1_300_000),
        year(63, 1_300_000),
        year(64, 1_500_000),
      ],
      ...overrides,
    })

  it("takes the age and the years from svc-retire", () => {
    const a = compositeAnswers(answered(), 60)!
    expect(a.fiCrossingAge).toBe(62)
    expect(a.yearsToFi).toBe(2)
  })

  it("draws from today, and the lines cross at that age", () => {
    const { points } = compositeAnswers(answered(), 60)!
    expect(points.map(({ age }) => age)).toEqual([60, 61, 62, 63, 64])
    const crossed = points.find((p) => p.balance >= p.target!)
    expect(crossed?.age).toBe(62)
  })

  it("raises the number by the rate svc-retire names", () => {
    const { points } = compositeAnswers(
      answered({ fiInflationRate: 0.05 }),
      60,
    )!
    expect(points[1].target).toBeCloseTo(1_050_000)
  })

  it("finds the dip against the number risen with prices", () => {
    const a = compositeAnswers(answered(), 60)!
    expect(a.dipBelowAge).toBe(63)
    expect(a.recoveryAge).toBe(64)
  })

  it("names no age when svc-retire finds none", () => {
    const a = compositeAnswers(
      answered({ fiAchievementAge: null, realYearsToFi: null }),
      60,
    )!
    expect(a.fiCrossingAge).toBeNull()
    expect(a.yearsToFi).toBeNull()
    expect(a.dipBelowAge).toBeNull()
  })

  it("does not know the years when they contradict the age", () => {
    const a = compositeAnswers(answered({ realYearsToFi: 9 }), 60)!
    expect(a.fiCrossingAge).toBe(62)
    expect(a.yearsToFi).toBeNull()
  })
})
