import { act, renderHook, waitFor } from "@testing-library/react"
import { useIndependencePlanProjections } from "../useIndependencePlanProjections"

// Stable empty array reference to avoid infinite re-render loop in useEffect
const EMPTY_ASSETS: never[] = []

describe("useIndependencePlanProjections", () => {
  beforeEach(() => {
    global.fetch = jest.fn()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("returns empty projections when no lump sum assets", () => {
    const { result } = renderHook(() =>
      useIndependencePlanProjections(EMPTY_ASSETS, undefined, "NZD", 0.03, 60),
    )

    expect(result.current.pensionProjections).toEqual([])
  })

  it("returns empty projections when currentAge is undefined", () => {
    const lumpSumAssets = [
      {
        config: {
          assetId: "a1",
          isPension: true,
          lumpSum: true,
          payoutAge: 65,
          expectedReturnRate: 0.05,
          monthlyContribution: 500,
          rentalCurrency: undefined,
        },
        assetName: "Pension Fund",
        currentValue: 100000,
        category: "Policy",
      },
    ]

    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, undefined, "NZD", 0.03, 60),
    )

    expect(result.current.pensionProjections).toEqual([])
  })

  it("fetches FV projections for lump sum assets", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { projectedPayout: 150000 } }),
    })

    const lumpSumAssets = [
      {
        config: {
          assetId: "a1",
          isPension: true,
          lumpSum: true,
          payoutAge: 65,
          expectedReturnRate: 0.05,
          monthlyContribution: 500,
          rentalCurrency: undefined,
        },
        assetName: "Pension Fund",
        currentValue: 100000,
        category: "Policy",
      },
    ]

    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 40, "NZD", 0.03, 60),
    )

    await waitFor(() => {
      expect(result.current.pensionProjections.length).toBe(1)
    })

    const proj = result.current.pensionProjections[0]
    expect(proj.assetId).toBe("a1")
    expect(proj.assetName).toBe("Pension Fund")
    expect(proj.currentValue).toBe(100000)
    // 100000 grown at 5% for 25 years, and what the premiums come to.
    expect(proj.projectedValue).toBeCloseTo(
      100000 * Math.pow(1.05, 25) + 150000,
      2,
    )
    expect(proj.payoutAge).toBe(65)
    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(JSON.parse(init.body)).toEqual({
      monthlyContribution: 500,
      expectedReturnRate: 0.05,
      currentAge: 40,
      payoutAge: 65,
      inflationRate: 0.03,
      retirementAge: 60,
      startingBalance: 100000,
    })
  })

  it("shows the service's payout as it is when the balance is counted in it", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: {
            projectedPayout: 480000,
            totalContributions: 150000,
            interestEarned: 230000,
          },
        }),
    })
    const lumpSumAssets = [
      {
        config: { assetId: "a1", payoutAge: 65, expectedReturnRate: 0.05 },
        assetName: "Pension Fund",
        currentValue: 100000,
        category: "Policy",
      },
    ]
    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 40, "NZD", 0.03, 60),
    )
    await waitFor(() =>
      expect(result.current.pensionProjections).toMatchObject([
        { projectedValue: 480000 },
      ]),
    )
  })

  it("spreads a yearly premium over its months", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { projectedPayout: 1 } }),
    })
    const lumpSumAssets = [
      {
        config: {
          assetId: "a1",
          payoutAge: 65,
          expectedReturnRate: 0.05,
          monthlyContribution: 1200,
          contributionFrequency: "ANNUAL" as const,
        },
        assetName: "Pension Fund",
        currentValue: 100000,
        category: "Policy",
      },
    ]
    renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 40, "NZD", 0.03, 60),
    )
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(JSON.parse(init.body).monthlyContribution).toBe(100)
  })

  it("does not know a payout that could not be projected, and says why", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ message: "The return is too high" }),
    })
    const lumpSumAssets = [
      {
        config: { assetId: "a1", payoutAge: 65, expectedReturnRate: 0.05 },
        assetName: "Pension Fund",
        currentValue: 100000,
        category: "Policy",
      },
    ]
    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 40, "NZD", 0.03, 60),
    )
    await waitFor(() =>
      expect(result.current.pensionProjections).toMatchObject([
        {
          currentValue: 100000,
          projectedValue: null,
          notProjected: "The return is too high",
        },
      ]),
    )
  })

  it("handles already-past-payout-age assets", async () => {
    const lumpSumAssets = [
      {
        config: {
          assetId: "a2",
          isPension: true,
          lumpSum: true,
          payoutAge: 60,
          expectedReturnRate: 0.05,
          monthlyContribution: 0,
          rentalCurrency: "NZD",
        },
        assetName: "Matured Policy",
        currentValue: 200000,
        category: "Policy",
      },
    ]

    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 65, "NZD", 0.03, 60),
    )

    await waitFor(() => {
      expect(result.current.pensionProjections.length).toBe(1)
    })

    // currentAge >= payoutAge, so projectedValue = currentValue
    expect(result.current.pensionProjections[0].projectedValue).toBe(200000)
    // Should NOT have called fetch
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("skips assets missing payoutAge or expectedReturnRate", async () => {
    const lumpSumAssets = [
      {
        config: {
          assetId: "a3",
          isPension: true,
          lumpSum: true,
          payoutAge: undefined,
          expectedReturnRate: undefined,
          monthlyContribution: 0,
          rentalCurrency: undefined,
        },
        assetName: "Incomplete Config",
        currentValue: 50000,
        category: "Policy",
      },
    ]

    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 40, "NZD", 0.03, 60),
    )

    await waitFor(() => {
      expect(result.current.pensionProjections).toEqual([])
    })
  })

  it("asks for nothing before the plan's inflation is known", () => {
    const lumpSumAssets = [
      {
        config: { assetId: "a1", payoutAge: 65, expectedReturnRate: 0.05 },
        assetName: "Pension Fund",
        currentValue: 100000,
        category: "Policy",
      },
    ]
    const { result } = renderHook(() =>
      useIndependencePlanProjections(lumpSumAssets, 40, "NZD", undefined, 60),
    )
    expect(result.current.pensionProjections).toEqual([])
    expect(global.fetch).not.toHaveBeenCalled()
  })

  describe("several policies", () => {
    const policy = (
      assetId: string,
      payoutAge: number,
    ): Parameters<typeof useIndependencePlanProjections>[0][number] => ({
      config: { assetId, payoutAge, expectedReturnRate: 0 },
      assetName: assetId,
      currentValue: 0,
      category: "Policy",
    })
    let answers: ((projectedPayout: number) => Promise<void>)[]

    beforeEach(() => {
      answers = []
      ;(global.fetch as jest.Mock).mockImplementation(
        () =>
          new Promise((resolve) =>
            answers.push((projectedPayout) =>
              act(async () => {
                resolve({
                  ok: true,
                  json: () => Promise.resolve({ data: { projectedPayout } }),
                })
                await Promise.resolve()
              }),
            ),
          ),
      )
    })

    it("asks for all at once and keeps their order", async () => {
      const policies = [policy("first", 65), policy("second", 70)]
      const { result } = renderHook(() =>
        useIndependencePlanProjections(policies, 40, "NZD", 0.03, 60),
      )
      expect(answers).toHaveLength(2)
      await answers[1](200)
      await answers[0](100)
      expect(
        result.current.pensionProjections.map((p) => [
          p.assetId,
          p.projectedValue,
        ]),
      ).toEqual([
        ["first", 100],
        ["second", 200],
      ])
    })

    it("ignores the answer to an older question", async () => {
      const policies = [policy("first", 65)]
      const { result, rerender } = renderHook(
        ({ inflation }) =>
          useIndependencePlanProjections(policies, 40, "NZD", inflation, 60),
        { initialProps: { inflation: 0.03 } },
      )
      rerender({ inflation: 0.05 })
      await answers[1](500)
      await answers[0](300)
      expect(result.current.pensionProjections[0].projectedValue).toBe(500)
    })
  })
})
