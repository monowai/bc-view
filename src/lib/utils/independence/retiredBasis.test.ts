import { journeyMonteCarlo } from "./retiredBasis"
import { compositeMonteCarloUrl } from "@utils/api/client/independence"
import {
  makeCompositeProjection,
  makeJourney,
} from "@test-fixtures/independence"

describe("journeyMonteCarlo", () => {
  const phases = [{ planId: "plan-1", fromAge: 60 }]
  // Still working: the simulation is the journey's, retired or not.
  const projection = makeCompositeProjection({
    displayCurrency: "SGD",
    liquidAssets: 500_000,
    currentAge: 46,
    retirementAge: 60,
  })

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true })
  })

  it("asks for the journey's phases in the projection's currency, seeded", async () => {
    const journey = makeJourney({
      phases: JSON.stringify(phases),
      workScenarioId: "ws-1",
    })

    await journeyMonteCarlo(journey, projection).run(7)

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(url).toBe(compositeMonteCarloUrl)
    expect(JSON.parse(init.body)).toEqual({
      displayCurrency: "SGD",
      phases,
      workScenarioId: "ws-1",
      seed: 7,
    })
  })

  it("tests with the journey's property choice", async () => {
    const journey = makeJourney({
      phases: JSON.stringify(phases),
      neverSellIlliquid: false,
    })
    await journeyMonteCarlo(journey, projection).run(7)

    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(JSON.parse(init.body).neverSellIlliquid).toBe(false)
  })

  it("names no work scenario for a journey without one", async () => {
    const journey = makeJourney({ phases: JSON.stringify(phases) })

    await journeyMonteCarlo(journey, projection).run(7)

    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(JSON.parse(init.body)).toEqual({
      displayCurrency: "SGD",
      phases,
      seed: 7,
    })
  })

  it("keys the run on what the request is built from", () => {
    const journey = makeJourney({
      id: "j-1",
      phases: JSON.stringify(phases),
      neverSellIlliquid: true,
    })

    expect(journeyMonteCarlo(journey, projection).key).toEqual([
      compositeMonteCarloUrl,
      "j-1",
      journey.phases,
      "SGD",
      undefined,
      true,
      500_000,
    ])
  })
})
