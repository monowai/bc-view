import React from "react"
import { renderHook, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"
import type { IndependencePlan } from "types/independence"
import {
  makeCompositeProjection,
  makeJourney,
  makePlan,
} from "@test-fixtures/independence"
import { compositeProjectionUrl } from "@utils/api/client/independence"
import { journeyWorkingBasis } from "@lib/independence/workingBasis"
import { useJourneyProjection } from "../useJourneyProjection"

const wrapper = ({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
)

const phases = [
  { planId: "plan-go", fromAge: 60, toAge: 75 },
  { planId: "plan-slow", fromAge: 75 },
]

const phased = (overrides: Partial<IndependencePlan> = {}): IndependencePlan =>
  makeJourney({
    id: "jrn-1",
    displayCurrency: "NZD",
    phases: JSON.stringify(phases),
    ...overrides,
  })

const answer = (body: unknown, ok = true): void => {
  ;(global.fetch as jest.Mock).mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(body),
  })
}

describe("useJourneyProjection", () => {
  beforeEach(() => {
    ;(global.fetch as jest.Mock).mockClear()
  })

  it("projects the journey's own phases in its display currency", async () => {
    const projection = makeCompositeProjection({
      displayCurrency: "NZD",
      liquidAssets: 900_000,
    })
    answer({ data: projection })

    const { result } = renderHook(
      () => useJourneyProjection(phased({ workScenarioId: "ws-1" })),
      { wrapper },
    )

    await waitFor(() => expect(result.current.projection).toEqual(projection))
    expect(result.current.isLoading).toBe(false)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(url).toBe(compositeProjectionUrl)
    expect(JSON.parse(init.body)).toEqual({
      displayCurrency: "NZD",
      phases,
      workScenarioId: "ws-1",
    })
  })

  // Neither is a sum of the stages' own pay: 80% of 8,000 less 6,000 is 1,600.
  it.each([
    ["the current work scenario's saving", 2_400],
    ["the saving left after insurance premiums", 1_200],
  ])("shows %s, as svc-retire works it out", async (_, saving) => {
    answer({ data: makeCompositeProjection({ monthlyContribution: saving }) })

    const { result } = renderHook(() => useJourneyProjection(phased()), {
      wrapper,
    })

    await waitFor(() => expect(result.current.projection).not.toBeNull())
    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(JSON.parse(init.body)).not.toHaveProperty("monthlyContribution")
    const basis = journeyWorkingBasis(result.current.projection!)
    expect(basis.monthlyContribution).toBe(saving)
  })

  it("projects in the landing plan's currency when the journey has none saved", async () => {
    answer({ data: makeCompositeProjection({ displayCurrency: "SGD" }) })

    const { result } = renderHook(
      () =>
        useJourneyProjection(
          phased({ displayCurrency: undefined }),
          makePlan({ expensesCurrency: "SGD" }),
        ),
      { wrapper },
    )

    await waitFor(() => expect(result.current.projection).not.toBeNull())
    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(JSON.parse(init.body).displayCurrency).toBe("SGD")
  })

  it("is loading until the projection lands", () => {
    ;(global.fetch as jest.Mock).mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useJourneyProjection(phased()), {
      wrapper,
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.projection).toBeNull()
  })

  it("reports the server's reason, and no projection, when the request fails", async () => {
    answer({ message: "boom" }, false)
    const { result } = renderHook(() => useJourneyProjection(phased()), {
      wrapper,
    })
    await waitFor(() => expect(result.current.error).toBeDefined())
    expect(result.current.error?.message).toBe("boom")
    expect(result.current.projection).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  it("does not fetch without a journey", () => {
    const { result } = renderHook(() => useJourneyProjection(undefined), {
      wrapper,
    })
    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current).toEqual({
      projection: null,
      isLoading: false,
      error: undefined,
    })
  })

  it("does not fetch for a journey with no phases", () => {
    const { result } = renderHook(
      () => useJourneyProjection(phased({ phases: undefined })),
      { wrapper },
    )
    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.projection).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })
})
