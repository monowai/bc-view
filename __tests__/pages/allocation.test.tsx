import React from "react"
import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import useSwr from "swr"
import Allocation from "@pages/allocation"
import { forgetFxRates } from "@hooks/useFxRate"

const Page = Allocation as React.ComponentType<any>

const routerState: { query: Record<string, string> } = { query: {} }
jest.mock("next/router", () => ({ useRouter: () => routerState }))
jest.mock("swr")
const mockUseSwr = useSwr as unknown as jest.Mock

const mockPostFx = jest.fn()
jest.mock("@utils/api/client/fx", () => ({
  postFxRates: (...a: unknown[]) => mockPostFx(...a),
}))
const mockTransform = jest.fn()
jest.mock("@lib/allocation/aggregateHoldings", () => ({
  ...jest.requireActual("@lib/allocation/aggregateHoldings"),
  transformToAllocationSlices: (...a: unknown[]) => mockTransform(...a),
}))
jest.mock("@components/features/allocation/AllocationChart", () => ({
  __esModule: true,
  default: (p: {
    data: { name: string; value: number }[]
    totalValue: number
    currencySymbol: string
  }) => (
    <div>
      {`chart:${p.currencySymbol}:${p.totalValue}:`}
      {p.data.map((d) => `${d.name}=${d.value}`).join(",")}
    </div>
  ),
}))
jest.mock("@components/features/allocation/AllocationControls", () => ({
  __esModule: true,
  default: (p: {
    groupBy: string
    valueIn: string
    onGroupByChange: (g: string) => void
    onValueInChange: (v: string) => void
  }) => (
    <div>
      <span>{`controls:${p.groupBy}:${p.valueIn}`}</span>
      <button onClick={() => p.onGroupByChange("market")}>group-market</button>
      <button onClick={() => p.onValueInChange("TRADE")}>value-trade</button>
    </div>
  ),
}))

const usd = { id: "USD", code: "USD", symbol: "$" }
const sgd = { id: "SGD", code: "SGD", symbol: "S$" }

function setSwr(opts: {
  holdings?: unknown
  error?: Error
  loading?: boolean
}): void {
  mockUseSwr.mockImplementation((key: unknown) => {
    if (String(key).endsWith("/currencies"))
      return { data: { data: [usd, sgd] } }
    return { data: opts.holdings, error: opts.error, isLoading: opts.loading }
  })
}

const holdings = {
  data: {
    portfolio: { currency: usd },
    totals: { PORTFOLIO: { currency: usd }, TRADE: { currency: usd } },
  },
}

describe("Allocation page", () => {
  beforeEach(() => {
    forgetFxRates()
    jest.clearAllMocks()
    routerState.query = {}
    mockTransform.mockReturnValue([
      { name: "Equity", value: 100 },
      { name: "Cash", value: 50 },
    ])
    setSwr({ holdings })
    jest.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => jest.restoreAllMocks())

  it("shows loader and error states", () => {
    setSwr({ loading: true })
    const a = render(<Page />)
    expect(screen.getByTestId("loading")).toBeInTheDocument()
    a.unmount()
    setSwr({ error: new Error("x") })
    render(<Page />)
    expect(
      screen.getByText(/Failed to load allocation data/),
    ).toBeInTheDocument()
  })

  it.each([
    [undefined, "Showing allocation across all portfolios"],
    ["ABC", "Showing allocation for ABC"],
    ["A,B", "Showing allocation for 2 portfolios: A,B"],
  ])("subtitle for codes=%s", (codes, expected) => {
    routerState.query = codes ? { codes } : {}
    render(<Page />)
    expect(screen.getByText(expected)).toBeInTheDocument()
  })

  it("charts the slices in the portfolio currency with their total", () => {
    render(<Page />)
    expect(
      screen.getByText("chart:$:150:Equity=100,Cash=50"),
    ).toBeInTheDocument()
    expect(screen.getByText("controls:category:PORTFOLIO")).toBeInTheDocument()
    expect(mockPostFx).not.toHaveBeenCalled()
  })

  it("shows svc-position's total for the same holdings, converted like the slices", async () => {
    setSwr({
      holdings: {
        data: {
          ...holdings.data,
          totals: { PORTFOLIO: { currency: usd, marketValue: 151 } },
        },
      },
    })
    mockPostFx.mockResolvedValue({
      json: () =>
        Promise.resolve({ data: { rates: { "USD:SGD": { rate: 2 } } } }),
    })
    const user = userEvent.setup()
    render(<Page />)
    expect(
      screen.getByText("chart:$:151:Equity=100,Cash=50"),
    ).toBeInTheDocument()
    await user.selectOptions(screen.getByTitle("Display Currency"), "SGD")
    expect(
      await screen.findByText("chart:S$:302:Equity=200,Cash=100"),
    ).toBeInTheDocument()
  })

  it("passes grouping and value-basis changes to the aggregation", async () => {
    const user = userEvent.setup()
    render(<Page />)
    await user.click(screen.getByText("group-market"))
    await user.click(screen.getByText("value-trade"))
    const last = mockTransform.mock.calls[mockTransform.mock.calls.length - 1]
    expect(last[1]).toBe("market")
    expect(last[2]).toBe("TRADE")
  })

  it("converts values with the FX rate when another display currency is chosen", async () => {
    mockPostFx.mockResolvedValue({
      json: () =>
        Promise.resolve({ data: { rates: { "USD:SGD": { rate: 2 } } } }),
    })
    const user = userEvent.setup()
    render(<Page />)
    await user.selectOptions(screen.getByTitle("Display Currency"), "SGD")
    expect(
      await screen.findByText("chart:S$:300:Equity=200,Cash=100"),
    ).toBeInTheDocument()
    expect(mockPostFx).toHaveBeenCalledWith({
      rateDate: "today",
      pairs: [{ from: "USD", to: "SGD" }],
    })
  })

  it("charts nothing under the new currency until the rate is in", async () => {
    let answer: (value: unknown) => void = () => {}
    mockPostFx.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    const user = userEvent.setup()
    render(<Page />)
    await user.selectOptions(screen.getByTitle("Display Currency"), "SGD")
    expect(screen.queryByText(/chart:/)).not.toBeInTheDocument()
    expect(screen.getByText("Loading...")).toBeInTheDocument()
    await act(() => {
      answer({
        json: () =>
          Promise.resolve({ data: { rates: { "USD:SGD": { rate: 2 } } } }),
      })
      return Promise.resolve()
    })
    expect(
      screen.getByText("chart:S$:300:Equity=200,Cash=100"),
    ).toBeInTheDocument()
  })

  it("converts trade values from the currency they are in", async () => {
    mockPostFx.mockResolvedValue({
      json: () =>
        Promise.resolve({ data: { rates: { "SGD:USD": { rate: 0.5 } } } }),
    })
    setSwr({
      holdings: {
        data: {
          ...holdings.data,
          totals: { PORTFOLIO: { currency: usd }, TRADE: { currency: sgd } },
        },
      },
    })
    const user = userEvent.setup()
    render(<Page />)
    await user.click(screen.getByText("value-trade"))
    expect(
      await screen.findByText("chart:$:75:Equity=50,Cash=25"),
    ).toBeInTheDocument()
  })

  it("never shows unconverted values under another currency when no rate is found", async () => {
    for (const answer of [
      () => mockPostFx.mockRejectedValue(new Error("fx down")),
      () =>
        mockPostFx.mockResolvedValue({
          json: () => Promise.resolve({ data: { rates: {} } }),
        }),
    ]) {
      answer()
      const user = userEvent.setup()
      const { unmount } = render(<Page />)
      await user.selectOptions(screen.getByTitle("Display Currency"), "SGD")
      expect(
        await screen.findByText("chart:S$:null:Equity=null,Cash=null"),
      ).toBeInTheDocument()
      unmount()
    }
  })

  it("shows an empty chart before holdings carry a currency", () => {
    setSwr({ holdings: { data: undefined } })
    render(<Page />)
    expect(screen.getByText("chart:$:0:")).toBeInTheDocument()
    expect(screen.queryByTitle("Display Currency")).not.toBeInTheDocument()
  })
})
