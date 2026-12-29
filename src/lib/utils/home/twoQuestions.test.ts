import {
  independenceAnswer,
  oddsLine,
  PORTFOLIOS_PATH,
  stageBar,
  wealthAnswer,
  wealthSplit,
  type IndependenceAnswer,
  type WealthAnswer,
} from "./twoQuestions"
import { VALUATION_NOT_KNOWN } from "@lib/independence/compositeOutlook"
import type { PropertySaleReason } from "types/independence"
import { makeNetWorth } from "@test-fixtures/portfolio"
import { makeCompositeProjection } from "@test-fixtures/independence"

function readyWealth(
  answer: WealthAnswer,
): Extract<WealthAnswer, { kind: "ready" }> {
  if (answer.kind !== "ready") throw new Error("expected a wealth answer")
  return answer
}

function readyPlan(
  answer: IndependenceAnswer,
): Extract<IndependenceAnswer, { kind: "ready" }> {
  if (answer.kind !== "ready") throw new Error("expected a plan answer")
  return answer
}

const wealthOf = (
  overrides: Parameters<typeof makeNetWorth>[0],
  hidden = false,
): Extract<WealthAnswer, { kind: "ready" }> =>
  readyWealth(
    wealthAnswer({ netWorth: makeNetWorth(overrides), failed: false, hidden }),
  )

describe("wealthAnswer", () => {
  it("is loading until the net worth arrives", () => {
    expect(
      wealthAnswer({ netWorth: undefined, failed: false, hidden: false }),
    ).toEqual({ kind: "loading" })
  })

  it("says so when the net worth could not be read", () => {
    expect(
      wealthAnswer({ netWorth: undefined, failed: true, hidden: false }),
    ).toEqual({
      kind: "unavailable",
      message: "Your total could not be worked out just now.",
    })
  })

  it("carries the backend's total as it came", () => {
    expect(wealthOf({ totalValue: 1284300.42 }).total).toBe(1284300.42)
  })

  it("keeps a total that is not known unknown", () => {
    expect(wealthOf({ totalValue: null }).total).toBeNull()
  })

  it("shows a gain with an up arrow and the gain colour", () => {
    expect(wealthOf({ monthChange: 18420 }).change).toEqual({
      arrow: "▲",
      word: "Up",
      amount: 18420,
      tone: "text-gain",
    })
  })

  it("shows a loss with a down arrow, the loss colour and an unsigned amount", () => {
    expect(wealthOf({ monthChange: -5300.5 }).change).toEqual({
      arrow: "▼",
      word: "Down",
      amount: 5300.5,
      tone: "text-loss",
    })
  })

  it("shows no move with no arrow, no word and the flat colour", () => {
    expect(wealthOf({ monthChange: 0 }).change).toEqual({
      arrow: "",
      word: "",
      amount: 0,
      tone: "text-gray-900",
    })
  })

  it("leaves the change out when the backend does not know it", () => {
    expect(wealthOf({ monthChange: null }).change).toBeNull()
    expect(wealthOf({}).change).toBeNull()
  })

  it("leaves the change out in hide-values mode: its arrow and colour tell", () => {
    expect(wealthOf({ monthChange: 18420 }, true).change).toBeNull()
  })

  it("counts the portfolios after the change, linked when there are several", () => {
    expect(wealthOf({ monthChange: 18420, portfolioCount: 4 }).spread).toEqual({
      lead: "in the last 30 days, across",
      portfolios: "4 portfolios",
      href: PORTFOLIOS_PATH,
    })
  })

  it("links the portfolios from two up", () => {
    expect(wealthOf({ portfolioCount: 2 }).spread.href).toBe("/portfolios")
  })

  it("counts the portfolios alone without a change, singular and unlinked for one", () => {
    expect(wealthOf({ monthChange: null, portfolioCount: 1 }).spread).toEqual({
      lead: "Across",
      portfolios: "1 portfolio",
      href: null,
    })
  })

  it("leaves no portfolios unlinked", () => {
    expect(wealthOf({ portfolioCount: 0 }).spread.href).toBeNull()
  })
})

describe("wealthSplit", () => {
  const breakdown = [
    { classification: "Investment", value: 580, percentage: 57.6 },
    { classification: "Property", value: 270, percentage: 27.2 },
    { classification: "Mystery", value: 3, percentage: 0.3 },
  ]

  it("is nothing without a breakdown", () => {
    expect(wealthSplit([])).toBeNull()
  })

  it("draws a segment per group, in the wealth page's colours", () => {
    expect(wealthSplit(breakdown)?.segments).toEqual([
      { weight: 57.6, color: "#3B82F6" },
      { weight: 27.2, color: "#F59E0B" },
      // An unknown group is gray; a sliver keeps a visible width.
      { weight: 1, color: "#6B7280" },
    ])
  })

  it("gives an overdraft no segment, and names its share below zero", () => {
    const split = wealthSplit([
      { classification: "Investment", value: 1100, percentage: 110 },
      { classification: "Cash", value: -100, percentage: -10 },
    ])
    expect(split?.segments).toEqual([
      { weight: 110, color: "#3B82F6" },
      { weight: 0, color: "#10B981" },
    ])
    expect(split?.legend[1]).toEqual({ text: "Cash", figure: "-10.0%" })
  })

  it("gives the shares to one place, as the wealth page does, so that together they read as 100%", () => {
    expect(wealthSplit(breakdown)?.legend).toEqual([
      { text: "Investment", figure: "57.6%" },
      { text: "Property", figure: "27.2%" },
      { text: "Mystery", figure: "0.3%" },
    ])
  })

  it("labels the bar in words", () => {
    expect(wealthSplit(breakdown)?.label).toBe(
      "Investment 57.6 percent, Property 27.2 percent, Mystery 0.3 percent",
    )
  })
})

const WORKING = makeCompositeProjection({
  isSustainable: true,
  currentAge: 49,
  retirementAge: 58,
  yearlyProjections: [{ age: 95 }] as never,
  phases: [
    {
      planId: "p-2",
      planName: "Slow-Go",
      fromAge: 70,
      toAge: 95,
      expensesCurrency: "SGD",
    },
    {
      planId: "p-1",
      planName: "Go-Go",
      fromAge: 58,
      toAge: 70,
      expensesCurrency: "SGD",
    },
  ],
})
const RETIRED = { ...WORKING, currentAge: 61 }

const planOf = (
  projection: typeof WORKING,
  hidden = false,
  neverSell = false,
): Extract<IndependenceAnswer, { kind: "ready" }> =>
  readyPlan(
    independenceAnswer({ projection, neverSell, failed: false, hidden }),
  )

describe("independenceAnswer", () => {
  it("is loading until the projection arrives", () => {
    expect(
      independenceAnswer({
        projection: null,
        neverSell: false,
        failed: false,
        hidden: false,
      }),
    ).toEqual({ kind: "loading" })
  })

  it("keeps the question and says so when the plan could not be projected", () => {
    expect(
      independenceAnswer({
        projection: null,
        neverSell: false,
        failed: true,
        hidden: false,
      }),
    ).toEqual({
      kind: "unavailable",
      question: "Can I stop working?",
      message: "Your plan could not be worked out just now.",
    })
  })

  it("says why when the service gave a reason", () => {
    expect(
      independenceAnswer({
        projection: null,
        neverSell: false,
        failed: true,
        reason: "No FX rate available for AUD->USD",
        hidden: false,
      }),
    ).toMatchObject({
      message:
        "Your plan could not be worked out: No FX rate available for AUD->USD",
    })
  })

  it("gives no verdict on a plan worked out without what is held", () => {
    expect(
      independenceAnswer({
        projection: makeCompositeProjection({
          warnings: ["VALUATION_UNAVAILABLE"],
        }),
        neverSell: false,
        failed: false,
        hidden: false,
      }),
    ).toEqual({
      kind: "unavailable",
      question: "Can I stop working?",
      message: VALUATION_NOT_KNOWN,
    })
  })

  it("names with the verdict what the plan was worked out without", () => {
    const answer = planOf({
      ...WORKING,
      leftOut: [
        { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
      ],
    })
    expect(answer.sentence).toBe(
      "Your money lasts to age 95. Worked out without Acme, as its value is not known.",
    )
  })

  it("says with the verdict when the home is sold, and why", () => {
    const [year] = WORKING.yearlyProjections
    const soldFor = (reason: PropertySaleReason): string =>
      planOf({
        ...WORKING,
        yearlyProjections: [
          { ...year, propertySales: [{ reason, amount: 1 }] },
        ],
      }).sentence
    expect(soldFor("OUT_OF_MONEY")).toBe(
      `Your money lasts to age ${year.age}. Your home is sold at ${year.age} to cover spending.`,
    )
    expect(soldFor("PLANNED")).toBe(
      `Your money lasts to age ${year.age}. Your home is sold at ${year.age}, as planned.`,
    )
  })

  it("says the home is kept when money runs out and it is never sold", () => {
    const [year] = WORKING.yearlyProjections
    const { age } = year
    expect(
      planOf(
        {
          ...WORKING,
          isSustainable: false,
          depletionAge: age,
          yearlyProjections: [
            { ...year, housingValue: 500_000, propertySales: [] },
          ],
        },
        false,
        true,
      ).sentence,
    ).toBe(`Your money runs out at age ${age}. Your home is kept.`)
  })

  it("says with the verdict that the pension settings are left out", () => {
    const answer = planOf({
      ...WORKING,
      warnings: ["PENSION_CONFIGS_UNAVAILABLE"],
    })
    expect(answer.sentence).toBe(
      "Your money lasts to age 95. Your pension settings could not be loaded, so this plan leaves them out.",
    )
  })

  it("answers a working user whose money lasts with the retirement age", () => {
    const answer = planOf(WORKING)
    expect(answer.question).toBe("Can I stop working?")
    expect(answer.headline).toBe("Yes, at 58")
    expect(answer.sentence).toBe("Your money lasts to age 95.")
  })

  it("answers yes alone when the retirement age is not known", () => {
    expect(planOf({ ...WORKING, retirementAge: undefined }).headline).toBe(
      "Yes",
    )
  })

  it("answers a working user whose money runs out with not yet", () => {
    const answer = planOf({
      ...WORKING,
      isSustainable: false,
      depletionAge: 81,
    })
    expect(answer.headline).toBe("Not yet")
    expect(answer.sentence).toBe("Your money runs out at age 81.")
  })

  it("uses the no-age sentences when the ages are not known", () => {
    expect(planOf({ ...WORKING, yearlyProjections: [] }).sentence).toBe(
      "Your money lasts the whole plan.",
    )
    expect(planOf({ ...WORKING, isSustainable: false }).sentence).toBe(
      "Your money runs out before the plan ends.",
    )
  })

  it("asks a retired user whether the money lasts, and answers yes", () => {
    const answer = planOf(RETIRED)
    expect(answer.question).toBe("Will my money last?")
    expect(answer.headline).toBe("Yes")
  })

  it("tells a retired user whose money runs out: not as planned", () => {
    const answer = planOf({
      ...RETIRED,
      isSustainable: false,
      depletionAge: 81,
    })
    expect(answer.question).toBe("Will my money last?")
    expect(answer.headline).toBe("Not as planned")
  })

  it("carries the stages of the plan", () => {
    expect(planOf(WORKING).stages?.legend).toEqual([
      { text: "Go-Go to", figure: "70" },
      { text: "Slow-Go to", figure: "95" },
    ])
  })

  it("hides the verdict, its ages and the stages in hide-values mode", () => {
    expect(planOf(WORKING, true)).toEqual({
      kind: "ready",
      question: "Can I stop working?",
      headline: "Your plan is hidden.",
      sentence: "Turn off privacy mode to see where this plan lands.",
      stages: null,
    })
  })
})

describe("stageBar", () => {
  it("is nothing for a plan with no stages", () => {
    expect(stageBar([])).toBeNull()
  })

  it("sizes each stage by its years, in age order", () => {
    expect(stageBar(WORKING.phases)?.segments).toEqual([
      { weight: 12 },
      { weight: 25 },
    ])
  })

  it("keeps a stage of no years visible, as its legend is", () => {
    expect(
      stageBar([
        { planName: "Go-Go", fromAge: 60, toAge: 60 },
        { planName: "Slow-Go", fromAge: 60, toAge: 90 },
      ])?.segments,
    ).toEqual([{ weight: 1 }, { weight: 30 }])
  })

  it("labels the bar in words", () => {
    expect(stageBar(WORKING.phases)?.label).toBe(
      "Plan stages: Go-Go to 70, Slow-Go to 95",
    )
  })
})

describe("oddsLine", () => {
  it("is nothing before the test has anything to run on", () => {
    expect(oddsLine(null)).toBeNull()
  })

  it("says the test is running", () => {
    expect(oddsLine({ successRate: undefined, failed: false })).toEqual({
      text: "Testing against bad markets…",
      tone: null,
    })
  })

  it("is nothing when the test failed: the verdict stands alone", () => {
    expect(oddsLine({ successRate: undefined, failed: true })).toBeNull()
  })

  it.each([
    [100, "Lasts in 100 of 100 simulated markets", "positive"],
    [99.9, "Lasts in 99 of 100 simulated markets", "positive"],
    [99.4, "Lasts in 99 of 100 simulated markets", "positive"],
    [86.4, "Lasts in 86 of 100 simulated markets", "positive"],
    [80, "Lasts in 80 of 100 simulated markets", "positive"],
    [79.4, "Lasts in 79 of 100 simulated markets", "warning"],
    [60, "Lasts in 60 of 100 simulated markets", "warning"],
    [59.4, "Lasts in 59 of 100 simulated markets", "negative"],
    [0, "Lasts in 0 of 100 simulated markets", "negative"],
  ])("reads a success rate of %s as %s (%s)", (successRate, text, tone) => {
    expect(oddsLine({ successRate, failed: false })).toEqual({ text, tone })
  })
})

describe("wealthSplit with a share that is not known", () => {
  it("says so and draws no bar", () => {
    const [first, second] = makeNetWorth().classificationBreakdown
    const split = wealthSplit([
      { ...first, percentage: null },
      { ...second, percentage: 40 },
    ])
    expect(split?.segments).toEqual([])
    expect(split?.legend.map((item) => item.figure)).toEqual(["–", "40.0%"])
    expect(split?.label).toContain(`${first.classification} without a share`)
  })
})
