import React from "react"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import type { Currency } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { postFxRates } from "@utils/api/client/fx"
import { forgetFxRates } from "@hooks/useFxRate"
import { ccyKey } from "@utils/api/fetchHelper"
import {
  makeAsset,
  makeHoldingGroup,
  makeHoldings,
  makePortfolio,
  makePosition,
} from "@test-fixtures/beancounter"
import HoldingsHeader from "../HoldingsHeader"
import HoldingsTable, { useHoldingsGrid } from "../HoldingsTable"

jest.mock("next/router", () => ({
  useRouter: () => ({ query: {}, push: jest.fn() }),
}))
jest.mock("@utils/api/client/fx", () => ({ postFxRates: jest.fn() }))
jest.mock("@lib/holdings/holdingState", () => ({
  useHoldingState: () => ({
    asAt: "today",
    setAsAt: jest.fn(),
    displayCurrency: { mode: "CUSTOM", customCode: "NZD" },
  }),
}))

let mockHideValues = false
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: mockHideValues }),
}))

const mockPost = postFxRates as jest.Mock
const USD: Currency = { code: "USD", name: "US Dollar", symbol: "$" }
const SGD: Currency = { code: "SGD", name: "Singapore Dollar", symbol: "S$" }
const NZD: Currency = { code: "NZD", name: "NZ Dollar", symbol: "NZ$" }

const answerWith = (rates: Record<string, number>): void => {
  mockPost.mockImplementation(
    ({ pairs }: { pairs: { from: string; to: string }[] }) =>
      Promise.resolve({
        json: () =>
          Promise.resolve({
            data: {
              rates: Object.fromEntries(
                pairs
                  .map(({ from, to }) => `${from}:${to}`)
                  .filter((pair) => pair in rates)
                  .map((pair) => [pair, { rate: rates[pair] }]),
              ),
            },
          }),
      }),
  )
}

const portfolio = makePortfolio({ currency: USD, base: USD })
const trade = (
  code: string,
  currency: Currency,
): ReturnType<typeof makePosition> =>
  makePosition({
    asset: makeAsset({ id: code, code, name: code }),
    moneyValues: { currency, marketValue: 700, costValue: 300 },
    buckets: [ValueIn.TRADE],
  })

function Page({ valueIn }: { valueIn: ValueIn }): React.ReactElement {
  const holdings = makeHoldings({
    portfolio,
    totals: { marketValue: 1000, purchases: 400, gain: 600, irr: 0.09 },
    viewTotals: { marketValue: 1000, costValue: 400, irr: 0.09 },
    holdingGroups: {
      Equity: makeHoldingGroup({
        positions:
          valueIn === ValueIn.TRADE
            ? [trade("ACME", USD), trade("BETA", SGD)]
            : [makePosition(), makePosition()],
        subTotals: { currency: USD, marketValue: 1000, costValue: 400 },
        buckets: [valueIn],
      }),
    },
  })
  return (
    <SWRConfig
      value={{
        provider: () => new Map(),
        fallback: { [ccyKey]: { data: [USD, SGD, NZD] } },
        revalidateOnMount: false,
      }}
    >
      <HoldingsHeader
        portfolio={portfolio}
        holdings={holdings}
        viewMode="table"
        onViewModeChange={jest.fn()}
      />
      <HoldingsTable
        {...useHoldingsGrid()}
        holdings={holdings}
        portfolio={portfolio}
        valueIn={valueIn}
        groupBy="ASSET_CLASS"
        sortConfig={{ key: "assetName", direction: "asc" }}
        onSort={jest.fn()}
        rowActions={{ onColumnsChange: jest.fn() }}
      />
    </SWRConfig>
  )
}

const show = async (valueIn: ValueIn = ValueIn.PORTFOLIO): Promise<void> => {
  render(<Page valueIn={valueIn} />)
  await act(() => Promise.resolve())
}

const rowOf = (text: string | RegExp): HTMLElement =>
  screen.getByText(text).closest("tr") as HTMLElement

describe("the totals of a holdings table in another display currency", () => {
  beforeEach(() => {
    forgetFxRates()
    mockPost.mockReset()
    mockHideValues = false
  })

  it("are converted wherever they carry its label", async () => {
    answerWith({ "USD:NZD": 1.5 })
    await show()
    // Header, on a wide screen and a narrow one.
    const labels = screen.getAllByText("NZD")
    expect(labels).toHaveLength(2)
    expect(labels[0].parentElement).toHaveTextContent("1,500.00")
    expect(labels[1].closest("tr")).toHaveTextContent("1,500.00")
    expect(labels[1].closest("tr")).toHaveTextContent("600.00")
    expect(labels[1].closest("tr")).toHaveTextContent("9.00%")
    expect(rowOf("Value in NZD")).toHaveTextContent("1,500.00")
    expect(rowOf(/^Sub Total - NZD/)).toHaveTextContent("1,500.00")

    fireEvent.click(screen.getByRole("button", { name: "Collapse section" }))
    const bar = rowOf("Equity")
    expect(within(bar).getByText("NZD")).toBeInTheDocument()
    expect(bar).toHaveTextContent("1,500.00")
  })

  it("are hidden with the values, the return on a narrow screen too", async () => {
    mockHideValues = true
    answerWith({ "USD:NZD": 1.5 })
    await show()
    const [narrow, wide] = screen
      .getAllByText("NZD")
      .map((label) => label.closest("tr, .grid") as HTMLElement)
    expect(narrow).not.toHaveTextContent("9.00%")
    for (const row of [
      narrow,
      wide,
      rowOf("Value in NZD"),
      rowOf(/^Sub Total - NZD/),
    ]) {
      expect(row).toHaveTextContent("****")
      expect(row).not.toHaveTextContent(/\d,\d{3}|600/)
    }
  })

  it("keep their own label with their own amount until the rate is in", async () => {
    mockPost.mockReturnValue(new Promise(() => {}))
    await show()
    expect(screen.queryByText(/NZD/)).not.toBeInTheDocument()
    expect(rowOf("Value in USD")).toHaveTextContent("1,000.00")
    expect(rowOf(/^Sub Total - USD/)).toHaveTextContent("1,000.00")
    expect(screen.getAllByText("USD")[1].closest("tr")).toHaveTextContent(
      "1,000.00",
    )
  })

  it("are not known without a rate", async () => {
    answerWith({})
    await show()
    expect(rowOf("Value in NZD")).not.toHaveTextContent("1,000.00")
    expect(rowOf("Value in NZD")).toHaveTextContent("–")
  })

  it("convert each holding from its own currency", async () => {
    answerWith({ "USD:NZD": 1.5, "SGD:NZD": 1.2 })
    await show(ValueIn.TRADE)
    expect(document.getElementById("asset-ACME")).toHaveTextContent("1,050.00")
    expect(document.getElementById("asset-BETA")).toHaveTextContent("840.00")
  })
})
