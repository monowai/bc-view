import type { IndependencePlan, RetirementPlan } from "types/independence"
import type { Portfolio } from "types/beancounter"
import {
  isJourneyPhased,
  journeyPhasePlans,
  landingPlan,
  parseJourneyPhases,
  planJourney,
  portfoliosForJourney,
  primaryJourney,
  unlinkedPlanChoice,
} from "./journeyPhases"

function makeJourney(
  overrides: Partial<IndependencePlan> & { id: string },
): IndependencePlan {
  return {
    ownerId: "owner-1",
    name: "With Property",
    isPrimary: false,
    createdDate: "2026-01-01",
    updatedDate: "2026-01-01",
    ...overrides,
  }
}

function makePlan(
  overrides: Partial<RetirementPlan> & { id: string },
): RetirementPlan {
  return {
    name: `Plan ${overrides.id}`,
    ownerId: "owner-1",
    isPrimary: false,
    ...overrides,
  } as RetirementPlan
}

describe("parseJourneyPhases", () => {
  it("reads a well-formed timeline", () => {
    const journey = makeJourney({
      id: "j1",
      phases: JSON.stringify([
        { planId: "p1", fromAge: 60, toAge: 70 },
        { planId: "p2", fromAge: 70 },
      ]),
    })

    expect(parseJourneyPhases(journey)).toEqual([
      { planId: "p1", fromAge: 60, toAge: 70 },
      { planId: "p2", fromAge: 70 },
    ])
  })

  it.each([
    ["no journey", undefined],
    ["a journey that was never phased", makeJourney({ id: "j1" })],
    ["unparseable JSON", makeJourney({ id: "j1", phases: "{oops" })],
    ["JSON that isn't an array", makeJourney({ id: "j1", phases: '{"a":1}' })],
  ])("reads %s as not phased", (_label, journey) => {
    expect(parseJourneyPhases(journey)).toEqual([])
    expect(isJourneyPhased(journey)).toBe(false)
  })

  it("drops a phase naming no plan", () => {
    const journey = makeJourney({
      id: "j1",
      phases: JSON.stringify([{ planId: "", fromAge: 60 }, { fromAge: 70 }]),
    })

    expect(parseJourneyPhases(journey)).toEqual([])
  })

  // The timeline is *ordered* by fromAge, so a phase without a usable one is
  // not a phase — it would sort on NaN and scramble its neighbours.
  it.each([
    ["absent", { planId: "p1" }],
    ["null", { planId: "p1", fromAge: null }],
    ["a string", { planId: "p1", fromAge: "60" }],
    ["NaN", { planId: "p1", fromAge: Number.NaN }],
  ])("drops a phase whose fromAge is %s", (_label, phase) => {
    const journey = makeJourney({
      id: "j1",
      phases: JSON.stringify([phase, { planId: "p2", fromAge: 70 }]),
    })

    expect(parseJourneyPhases(journey)).toEqual([{ planId: "p2", fromAge: 70 }])
  })
})

describe("journeyPhasePlans", () => {
  const p1 = makePlan({ id: "p1", independencePlanId: "j1" })
  const p2 = makePlan({ id: "p2", independencePlanId: "j1" })
  const p3 = makePlan({ id: "p3", independencePlanId: "j1" })

  it("orders by the journey's own timeline, not by the plans array", () => {
    const journey = makeJourney({
      id: "j1",
      phases: JSON.stringify([
        { planId: "p3", fromAge: 80 },
        { planId: "p1", fromAge: 60 },
        { planId: "p2", fromAge: 70 },
      ]),
    })

    expect(journeyPhasePlans(journey, [p1, p2, p3]).map((p) => p.id)).toEqual([
      "p1",
      "p2",
      "p3",
    ])
  })

  it("keeps a stable order when one phase carries no usable age", () => {
    // With the age unvalidated this sorted on NaN, and which of p1/p2 came
    // first depended on the engine's sort implementation.
    const journey = makeJourney({
      id: "j1",
      phases: JSON.stringify([
        { planId: "p2", fromAge: 70 },
        { planId: "p3" },
        { planId: "p1", fromAge: 60 },
      ]),
    })

    expect(journeyPhasePlans(journey, [p1, p2, p3]).map((p) => p.id)).toEqual([
      "p1",
      "p2",
    ])
  })

  it("falls back to the link column before the journey is phased", () => {
    const journey = makeJourney({ id: "j1" })
    const other = makePlan({ id: "px", independencePlanId: "j2" })

    expect(journeyPhasePlans(journey, [p1, other]).map((p) => p.id)).toEqual([
      "p1",
    ])
  })

  it("claims a lone unlinked legacy row, but never an ambiguous pair", () => {
    const journey = makeJourney({ id: "j1" })
    const legacyA = makePlan({ id: "legacy-a" })
    const legacyB = makePlan({ id: "legacy-b" })

    expect(journeyPhasePlans(journey, [legacyA]).map((p) => p.id)).toEqual([
      "legacy-a",
    ])
    expect(journeyPhasePlans(journey, [legacyA, legacyB])).toEqual([])
  })

  it("yields nothing without a journey", () => {
    expect(journeyPhasePlans(undefined, [p1, p2])).toEqual([])
  })
})

describe("primaryJourney", () => {
  it("prefers the journey flagged primary", () => {
    const journeys = [
      makeJourney({ id: "j1", name: "Auckland" }),
      makeJourney({ id: "j2", name: "Zurich", isPrimary: true }),
    ]

    expect(primaryJourney(journeys)?.id).toBe("j2")
  })

  it("falls back to the first by name, not the first in the array", () => {
    const journeys = [
      makeJourney({ id: "j1", name: "Zurich" }),
      makeJourney({ id: "j2", name: "Auckland" }),
    ]

    expect(primaryJourney(journeys)?.id).toBe("j2")
  })

  it("does not reorder the caller's array", () => {
    const journeys = [
      makeJourney({ id: "j1", name: "Zurich" }),
      makeJourney({ id: "j2", name: "Auckland" }),
    ]
    primaryJourney(journeys)

    expect(journeys.map((j) => j.id)).toEqual(["j1", "j2"])
  })

  it("yields nothing when the user owns none", () => {
    expect(primaryJourney([])).toBeUndefined()
  })
})

describe("landingPlan", () => {
  it("prefers the plan flagged primary", () => {
    const plans = [
      makePlan({ id: "slow-go" }),
      makePlan({ id: "go-go", isPrimary: true }),
    ]

    expect(landingPlan(plans)?.id).toBe("go-go")
  })

  it("falls back to the first plan in the list", () => {
    const plans = [makePlan({ id: "slow-go" }), makePlan({ id: "no-go" })]

    expect(landingPlan(plans)?.id).toBe("slow-go")
  })

  it("resolves within the list it is given, not across journeys", () => {
    // `isPrimary` is scoped per journey (svc-retire#248), so an account can
    // hold several primaries at once. Scoping is the caller's job: pass one
    // journey's phase plans and only that journey's default can win.
    const owning = makePlan({
      id: "own-go-go",
      isPrimary: true,
      independencePlanId: "j-own",
    })
    const renting = makePlan({
      id: "rent-go-go",
      isPrimary: true,
      independencePlanId: "j-rent",
    })

    expect(landingPlan([renting, owning])?.id).toBe("rent-go-go")
    expect(landingPlan([owning])?.id).toBe("own-go-go")
  })

  it("yields nothing for an empty list", () => {
    expect(landingPlan([])).toBeUndefined()
  })
})

describe("portfoliosForJourney", () => {
  const owned = [
    { id: "p1" },
    { id: "p2" },
    { id: "p3" },
  ] as unknown as Portfolio[]
  const journey = (
    overrides: Partial<IndependencePlan> & { id: string },
  ): IndependencePlan =>
    ({
      ownerId: "u1",
      name: "Life owning",
      isPrimary: true,
      createdDate: "2026-01-01",
      updatedDate: "2026-01-01",
      ...overrides,
    }) as IndependencePlan

  it("drops the journey's excluded portfolios", () => {
    const ids = portfoliosForJourney({
      portfolios: owned,
      journeys: [journey({ id: "j1", excludedPortfolioIds: '["p2"]' })],
      journeyId: "j1",
      journeysLoading: false,
    })
    expect(ids).toEqual(["p1", "p3"])
  })

  it("waits for the journeys request rather than seeding from everything", () => {
    // The two SWR requests resolve independently. Answering "all portfolios"
    // while the journeys are still in flight lets AssumptionsStep seed the
    // allocation from the unfiltered set and latch, so the corrected list
    // never gets applied.
    expect(
      portfoliosForJourney({
        portfolios: owned,
        journeys: [],
        journeyId: "j1",
        journeysLoading: true,
      }),
    ).toEqual([])
  })

  it("declines to guess when the named journey cannot be found", () => {
    // A stale or deleted id. Seeding from every portfolio would silently
    // describe wealth the journey does not claim.
    expect(
      portfoliosForJourney({
        portfolios: owned,
        journeys: [journey({ id: "other" })],
        journeyId: "j1",
        journeysLoading: false,
      }),
    ).toEqual([])
  })

  it("uses every portfolio when no journey is named at all", () => {
    expect(
      portfoliosForJourney({
        portfolios: owned,
        journeys: [],
        journeyId: undefined,
        journeysLoading: false,
      }),
    ).toEqual(["p1", "p2", "p3"])
  })

  it("treats a journey that defines no exclusions as excluding nothing", () => {
    expect(
      portfoliosForJourney({
        portfolios: owned,
        journeys: [journey({ id: "j1" })],
        journeyId: "j1",
        journeysLoading: false,
      }),
    ).toEqual(["p1", "p2", "p3"])
  })

  it("is empty until the portfolios themselves arrive", () => {
    expect(
      portfoliosForJourney({
        portfolios: [],
        journeys: [journey({ id: "j1" })],
        journeyId: "j1",
        journeysLoading: false,
      }),
    ).toEqual([])
  })
})

describe("planJourney", () => {
  const journeyWith = (
    id: string,
    planIds: string[] = [],
  ): IndependencePlan => ({
    ...makeJourney({ id }),
    phases: JSON.stringify(planIds.map((planId) => ({ planId, fromAge: 60 }))),
  })
  const legacy = { id: "p1", independencePlanId: undefined }

  it("is the journey the plan is linked to", () => {
    const linked = { id: "p1", independencePlanId: "j2" }
    expect(
      planJourney(linked, [journeyWith("j1", ["p1"]), journeyWith("j2")])?.id,
    ).toBe("j2")
    expect(planJourney(linked, [journeyWith("j1")])).toBeUndefined()
  })

  it("is the only journey for a plan with no link", () => {
    expect(planJourney(legacy, [journeyWith("j1")])?.id).toBe("j1")
    expect(planJourney(legacy, [])).toBeUndefined()
  })

  it("is the one whose timeline names a plan with no link", () => {
    expect(
      planJourney(legacy, [journeyWith("j1"), journeyWith("j2", ["p1"])])?.id,
    ).toBe("j2")
  })

  it("does not choose between several", () => {
    expect(
      planJourney(legacy, [journeyWith("j1"), journeyWith("j2")]),
    ).toBeUndefined()
  })
})

describe("unlinkedPlanChoice", () => {
  const journey = makeJourney({ id: "j1", neverSellIlliquid: true })

  it("is the journey's choice for a plan with no link to it", () => {
    expect(unlinkedPlanChoice({}, journey)).toBe(true)
  })

  it("is left to svc-retire for a linked plan, and without a journey", () => {
    expect(
      unlinkedPlanChoice({ independencePlanId: journey.id }, journey),
    ).toBeUndefined()
    expect(unlinkedPlanChoice({}, undefined)).toBeUndefined()
  })
})
