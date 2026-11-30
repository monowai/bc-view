import {
  compositeOutlook,
  trajectoryStatement,
} from "@lib/independence/compositeOutlook"
import type { CompositeProjectionResult } from "types/independence"

const projection = (
  overrides: Partial<CompositeProjectionResult> = {},
): CompositeProjectionResult =>
  ({
    asOfDate: "2026-07-28",
    displayCurrency: "SGD",
    phases: [],
    totalAssets: 0,
    liquidAssets: 0,
    runwayYears: 30,
    isSustainable: true,
    yearlyProjections: [{ age: 88 }, { age: 89 }, { age: 90 }],
    warnings: [],
    ...overrides,
  }) as CompositeProjectionResult

describe("compositeOutlook", () => {
  it("reads the end age off the last projected year", () => {
    const outlook = compositeOutlook(projection())!
    expect(outlook.sustainable).toBe(true)
    expect(outlook.age).toBe(90)
    expect(outlook.badge).toBe("Sustainable to age 90")
    expect(outlook.statement).toBe(
      "Your phases hold together — the money lasts to age 90.",
    )
  })

  it("names the age the money runs out", () => {
    const outlook = compositeOutlook(
      projection({ isSustainable: false, depletionAge: 78 }),
    )!
    expect(outlook.sustainable).toBe(false)
    expect(outlook.age).toBe(78)
    expect(outlook.badge).toBe("Savings deplete at age 78")
    expect(outlook.statement).toBe("These phases run out of money at age 78.")
  })

  it("still says something useful without an age", () => {
    const sustainable = compositeOutlook(projection({ yearlyProjections: [] }))!
    expect(sustainable.badge).toBe("Sustainable to age ?")
    expect(sustainable.statement).toBe("Your phases hold together.")

    const depleting = compositeOutlook(
      projection({ isSustainable: false, depletionAge: undefined }),
    )!
    expect(depleting.statement).toBe(
      "These phases run out of money before the end of the plan.",
    )
  })

  describe("headline", () => {
    // The page leads with this line at display size, so it has to read as an
    // answer on its own — no "phases", no plan vocabulary, just the money and
    // the age. `statement` stays the explanatory second line.
    it("answers in the user's own terms when the money lasts", () => {
      expect(compositeOutlook(projection())!.headline).toBe(
        "Your money lasts to age 90.",
      )
    })

    it("answers in the user's own terms when it doesn't", () => {
      expect(
        compositeOutlook(
          projection({ isSustainable: false, depletionAge: 78 }),
        )!.headline,
      ).toBe("Your money runs out at age 78.")
    })

    it("drops the age rather than printing a question mark", () => {
      // "Your money lasts to age ?." is worse than saying less.
      expect(
        compositeOutlook(projection({ yearlyProjections: [] }))!.headline,
      ).toBe("Your money lasts the whole plan.")
      expect(
        compositeOutlook(
          projection({ isSustainable: false, depletionAge: undefined }),
        )!.headline,
      ).toBe("Your money runs out before the plan ends.")
    })
  })

  it("says nothing without a projection", () => {
    expect(compositeOutlook(undefined)).toBeNull()
  })

  it("keeps the badge and the statement agreeing", () => {
    // They render in two places — the tab bar and the Summary header — and a
    // second copy of this logic would eventually contradict the first.
    for (const sustainable of [true, false]) {
      const outlook = compositeOutlook(
        projection({ isSustainable: sustainable, depletionAge: 78 }),
      )!
      expect(outlook.sustainable).toBe(sustainable)
      expect(outlook.badge.includes("Sustainable")).toBe(sustainable)
    }
  })
})

describe("trajectoryStatement", () => {
  const lasts = compositeOutlook(projection())!
  const runsOut = compositeOutlook(
    projection({ isSustainable: false, depletionAge: 82 }),
  )!
  const path = (
    dipBelowAge: number | null,
    recoveryAge: number | null = null,
    liquidationAge?: number,
  ): Parameters<typeof trajectoryStatement>[1] => ({
    dipBelowAge,
    recoveryAge,
    liquidationAge,
  })

  it("says nothing when the balance holds and nothing is sold", () => {
    expect(trajectoryStatement(lasts, path(null))).toBeNull()
  })

  it("explains a late dip as drawdown, not trouble, when the money lasts", () => {
    // "Your balance does dip back below the target later on" read as a
    // warning with no age attached. Below 25x late in a plan that still
    // lasts is the spend-down working: fewer years are left to fund.
    expect(trajectoryStatement(lasts, path(74))).toBe(
      "From age 74 your balance sits below the target. That's expected this late on — there are fewer years left to fund, and the money still lasts.",
    )
  })

  it("marks the dip as the start of the slide when the money runs out", () => {
    expect(trajectoryStatement(runsOut, path(74))).toBe(
      "The slide starts at age 74, when your balance falls back below the target.",
    )
  })

  it("says when a temporary dip climbs back over the target", () => {
    expect(trajectoryStatement(lasts, path(66, 71))).toBe(
      "Your balance dips under the target at age 66 and is back above it by 71.",
    )
    expect(trajectoryStatement(runsOut, path(66, 71))).toBe(
      "Your balance dips under the target at age 66 and is back above it by 71.",
    )
  })

  describe("property sale", () => {
    // A plan that only lasts because the house is sold has to say so: the
    // owner is agreeing to move, not just to spend down.
    it("credits the sale when it lifts a dip back over the target", () => {
      expect(trajectoryStatement(lasts, path(66, 71, 70))).toBe(
        "Your balance dips under the target at age 66; selling your property at 70 lifts it back above by 71.",
      )
    })

    it("names the sale the money leans on when it lasts", () => {
      expect(trajectoryStatement(lasts, path(74, null, 80))).toBe(
        "From age 74 your balance sits below the target. That's expected this late on — there are fewer years left to fund, and the money still lasts. The plan sells your property at age 80 to keep it going.",
      )
    })

    it("names the sale even when the balance never dips", () => {
      expect(trajectoryStatement(lasts, path(null, null, 80))).toBe(
        "The plan sells your property at age 80 to keep it going.",
      )
    })

    it("says the sale is not enough when the money still runs out", () => {
      expect(trajectoryStatement(runsOut, path(74, null, 79))).toBe(
        "The slide starts at age 74, when your balance falls back below the target. Even selling your property at 79 doesn't stop it running out.",
      )
    })
  })
})
