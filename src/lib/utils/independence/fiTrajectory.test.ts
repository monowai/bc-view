import {
  dipBelowTarget,
  targetByAge,
  yearsOf,
  yearsOpening,
} from "@lib/independence/fiTrajectory"

const year = (
  age: number,
  startingBalance: number,
  endingBalance: number,
): {
  age: number
  year: number
  startingBalance: number
  endingBalance: number
} => ({
  age,
  year: 1966 + age,
  startingBalance,
  endingBalance,
})

describe("targetByAge", () => {
  it("raises today's number with prices from today's age on", () => {
    const target = targetByAge(1_000_000, 0.1, 60)
    expect(target(60)).toBe(1_000_000)
    expect(target(62)).toBeCloseTo(1_210_000)
  })

  it("is not known without the inflation or the age it rises from", () => {
    expect(targetByAge(1_000_000, undefined, 60)(62)).toBeNull()
    expect(targetByAge(1_000_000, 0.1, undefined)(62)).toBeNull()
    expect(targetByAge(null, 0.1, 60)(62)).toBeNull()
  })
})

describe("yearsOpening", () => {
  it("puts each balance at the age the year opens with, beside the number then", () => {
    const points = yearsOpening(
      [year(60, 900_000, 1_100_000), year(61, 1_100_000, 1_250_000)],
      targetByAge(1_000_000, 0.1, 60),
    )
    expect(points.map(({ age, balance }) => [age, balance])).toEqual([
      [60, 900_000],
      [61, 1_100_000],
    ])
    expect(points[1].target).toBeCloseTo(1_100_000)
  })

  it("takes the year before for figures given at a year's end", () => {
    const points = yearsOpening(
      [year(60, 1, 2), year(61, 2, 3)],
      targetByAge(null, 0, 60),
    )
    expect(points.map(({ closedYear }) => closedYear)).toEqual([
      undefined,
      2026,
    ])
  })
})

describe("yearsOf", () => {
  it("gives the years there are when one of the two is missing", () => {
    const only = [year(60, 1, 2)]
    expect(yearsOf({})).toEqual([])
    expect(yearsOf({ yearlyProjections: only })).toEqual(only)
    expect(
      yearsOf({ accumulationProjections: only, yearlyProjections: [] }),
    ).toEqual(only)
  })

  it("has the retirement year once, as retirement counts it", () => {
    const rows = yearsOf({
      accumulationProjections: [year(59, 1, 2), year(60, 2, 9)],
      yearlyProjections: [year(60, 2, 3), year(61, 3, 4)],
    })
    expect(rows.map(({ age, endingBalance }) => [age, endingBalance])).toEqual([
      [59, 2],
      [60, 3],
      [61, 4],
    ])
  })
})

describe("dipBelowTarget", () => {
  const points = [
    { age: 60, balance: 80, target: 100 },
    { age: 61, balance: 120, target: 110 },
    { age: 62, balance: 115, target: 120 },
    { age: 63, balance: 140, target: 130 },
  ]

  it("finds the fall under the target after it was reached, and the way back", () => {
    expect(dipBelowTarget(points, 61)).toEqual({
      dipBelowAge: 62,
      recoveryAge: 63,
    })
  })

  it("finds none while the target is not reached or not known", () => {
    const none = { dipBelowAge: null, recoveryAge: null }
    expect(dipBelowTarget(points, null)).toEqual(none)
    expect(
      dipBelowTarget(
        points.map((p) => ({ ...p, target: null })),
        61,
      ),
    ).toEqual(none)
  })
})
