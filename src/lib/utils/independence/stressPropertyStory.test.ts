import { stressPropertyStory } from "@lib/independence/stressPropertyStory"
import { fixtureMonteCarloResult } from "@components/features/independence/__fixtures__/monteCarloResult"
import type {
  CompositeProjectionResult,
  MonteCarloResult,
} from "types/independence"

const owning = (housingValue: number): CompositeProjectionResult =>
  ({
    yearlyProjections: [{ age: 61, endingBalance: 0, housingValue }],
  }) as never

const result = (
  depletedCount: number,
  liquidatedCount = 0,
  medianLiquidationAge?: number,
): MonteCarloResult => ({
  ...fixtureMonteCarloResult,
  iterations: 1000,
  liquidatedCount,
  medianLiquidationAge,
  depletionAgeDistribution: {
    ...fixtureMonteCarloResult.depletionAgeDistribution,
    depletedCount,
    survivedCount: 1000 - depletedCount,
  },
})

describe("stressPropertyStory", () => {
  it("says nothing about a property the owner does not have", () => {
    expect(
      stressPropertyStory(result(170), {
        neverSell: true,
        projection: owning(0),
      }),
    ).toEqual({ ranOutLabel: "Ran out", note: null })
  })

  it("takes a sale as proof of a property the projection did not value", () => {
    expect(
      stressPropertyStory(result(0, 170, 86), {
        neverSell: false,
        projection: owning(0),
      }).note,
    ).toMatch(/^Property sold/)
  })

  it("calls a run that kept the property one where savings ran out", () => {
    // Under "never sell" a market counts as run out when savings hit zero
    // with the property still owned. "Ran out" alone read as broke.
    expect(
      stressPropertyStory(result(170), {
        neverSell: true,
        projection: owning(800_000),
      }),
    ).toEqual({
      ranOutLabel: "Savings ran out",
      note: "Your property was kept in every market. Where savings ran out, you still own it — this test did not sell it to keep going.",
    })
  })

  it("says the property was kept and savings covered every market", () => {
    expect(
      stressPropertyStory(result(0), {
        neverSell: true,
        projection: owning(800_000),
      }).note,
    ).toBe(
      "Your property was kept in every market, and savings covered spending in all of them.",
    )
  })

  it("says how often and when the property was sold", () => {
    expect(
      stressPropertyStory(result(0, 170, 86), {
        neverSell: false,
        projection: owning(800_000),
      }),
    ).toEqual({
      ranOutLabel: "Ran out",
      note: "Property sold to cover spending in 17% of markets, typically around age 86.",
    })
  })

  it("counts running out after the sale when markets still ran out", () => {
    expect(
      stressPropertyStory(result(90, 170, 86), {
        neverSell: false,
        projection: owning(800_000),
      }).note,
    ).toBe(
      'Property sold to cover spending in 17% of markets, typically around age 86. "Ran out" counts markets where the money ran out even after the sale.',
    )
  })

  it("says the property was never needed when no market sold it", () => {
    expect(
      stressPropertyStory(result(0), {
        neverSell: false,
        projection: owning(800_000),
      }).note,
    ).toBe(
      "Your property was never sold — savings covered spending in every market.",
    )
  })
})
