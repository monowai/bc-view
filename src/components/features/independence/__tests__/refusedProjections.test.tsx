import React from "react"
import { act, renderHook, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"
import {
  makeJourney,
  makeIndependenceSettings,
  makePlan,
  retirementAgeMissing,
} from "@test-fixtures/independence"
import { useSeededMonteCarlo } from "@components/features/wealth/useSeededMonteCarlo"
import { useCompositeMonteCarloSimulation } from "../useCompositeMonteCarloSimulation"
import { useCompositeProjection } from "../useCompositeProjection"
import { useMonteCarloSimulation } from "../useMonteCarloSimulation"
import {
  useFiProjectionSimple,
  useUnifiedProjection,
} from "../useUnifiedProjection"

const mockJourneys = [makeJourney()]
jest.mock("@hooks/useIndependencePlans", () => ({
  useIndependencePlans: () => ({
    plans: mockJourneys,
    isLoading: false,
    update: jest.fn().mockResolvedValue(undefined),
  }),
}))

const plan = makePlan({ workingIncomeMonthly: 8000 })
const plans = [plan]
const settings = makeIndependenceSettings({ yearOfBirth: 1980 })
const assets = {
  liquidAssets: 100000,
  nonSpendableAssets: 0,
  totalAssets: 100000,
  hasAssets: true,
  isLoaded: true,
}
const phases = [{ planId: "plan-1", fromAge: 60 }]
const simulation = { key: ["test"], run: () => fetch("/test") }

const wrapper = ({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
)

interface Asked {
  error: unknown
  run?: () => void
}

const usePlan = (): Asked => useUnifiedProjection({ plan, assets })
const usePlanCard = (): Asked => useFiProjectionSimple({ plan, assets })
const usePlanTest = (): Asked => {
  const { error, runSimulation } = useMonteCarloSimulation({ plan, assets })
  return { error, run: () => void runSimulation() }
}
const useJourneyProjected = (): Asked => useCompositeProjection(plans, settings)
const useJourneyTest = (): Asked => {
  const { error, runSimulation } = useCompositeMonteCarloSimulation()
  const run = (): void =>
    void runSimulation({
      iterations: 1000,
      phases: phases as never,
      displayCurrency: "SGD",
    })
  return { error, run }
}
const useDashboardTest = (): Asked => useSeededMonteCarlo(simulation)

describe("a projection svc-retire refuses", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined)
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve(retirementAgeMissing),
    })
  })
  afterEach(() => jest.restoreAllMocks())

  it.each([
    ["a plan", usePlan],
    ["a plan's card", usePlanCard],
    ["a plan's stress test", usePlanTest],
    ["a journey", useJourneyProjected],
    ["a journey's stress test", useJourneyTest],
    ["the dashboard's stress test", useDashboardTest],
  ])("keeps the reason and its code for %s", async (_, useProjection) => {
    const { result } = renderHook(useProjection, { wrapper })
    act(() => result.current.run?.())
    await waitFor(() =>
      expect(result.current.error).toMatchObject(retirementAgeMissing),
    )
  })
})
