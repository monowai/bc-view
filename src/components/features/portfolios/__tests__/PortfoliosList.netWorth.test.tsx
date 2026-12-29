import React from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { NetWorth, Portfolio } from "types/beancounter"
import PortfoliosList from "../PortfoliosList"
import NetWorthToday from "@components/features/wealth/NetWorthToday"
import { toTodayChange } from "@lib/wealth/wealthSummary"
import { formatDate, todayIso } from "@lib/formatters"
import {
  makeNetWorth,
  makePortfolio,
  NZD,
  USD,
} from "@test-fixtures/beancounter"

jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ canUseAi: false }),
}))
jest.mock("@components/features/portfolios/usePortfolioReview", () => ({
  usePortfolioReview: () => ({ popup: null, showReview: jest.fn() }),
}))

// Stored on two earlier days, and worth 10,000 + 20,000 x 0.6 = 22,000 at the
// rate here; svc-position has them at 23,000 today.
const alpha = makePortfolio({
  id: "a",
  code: "ALPHA",
  name: "Alpha",
  marketValue: 10_000,
  gainOnDay: 100,
  valuedAt: "2024-03-14",
})
const beta = makePortfolio({
  id: "b",
  code: "BETA",
  name: "Beta",
  base: NZD,
  marketValue: 20_000,
  gainOnDay: 0,
  valuedAt: "2024-03-20",
})
const netWorth = makeNetWorth({
  totalValue: 23_000,
  holdingsValue: 23_000,
  gainOnDay: 230,
  gainOnDayValue: 23_000,
  gainOnDayPercent: 1.01,
  portfolios: [
    {
      id: "a",
      code: "ALPHA",
      name: "Alpha",
      value: 10_500,
      percentage: 45.65,
      irr: 0.1,
      gainOnDay: 100,
      gainOnDayValue: 10_000,
    },
    {
      id: "b",
      code: "BETA",
      name: "Beta",
      value: 12_500,
      percentage: 54.35,
      irr: 0.1,
      gainOnDay: 0,
      gainOnDayValue: 12_000,
    },
  ],
})

function renderList(
  sent: NetWorth | undefined,
  portfolios: Portfolio[] = [alpha, beta],
  isTotalPending = false,
): HTMLElement {
  window.localStorage.clear()
  render(
    <PortfoliosList
      portfolios={portfolios}
      displayCurrency={USD}
      currencies={[USD, NZD]}
      fxRates={{ USD: 1, NZD: 0.6 }}
      netWorth={sent}
      isTotalPending={isTotalPending}
      onCurrencyChange={jest.fn()}
      onImportClick={jest.fn()}
      onShareClick={jest.fn()}
      onCorporateActions={jest.fn()}
      onDelete={jest.fn()}
    />,
  )
  return screen.getByTestId("portfolios-summary")
}

const totalRow = (): HTMLElement => screen.getByRole("row", { name: /^Total/ })
const day = (iso: string): string => formatDate(iso)

describe("PortfoliosList beside the net worth", () => {
  it("shows svc-position's total, change and rows of the same portfolios", () => {
    const summary = renderList(netWorth)
    expect(summary).toHaveTextContent(/^\$23,000\.00\+1\.01%today2 portfolios$/)
    expect(totalRow()).toHaveTextContent("23,000.00")
    expect(screen.getByRole("row", { name: /ALPHA/ })).toHaveTextContent(
      "10,500.00",
    )
    expect(screen.getByRole("row", { name: /BETA/ })).toHaveTextContent(
      /12,500\.0054\.3%/,
    )
    expect(document.body).not.toHaveTextContent("22,000.00")
  })

  it("shows the change that the wealth page shows", () => {
    const summary = renderList(netWorth)
    render(<NetWorthToday change={toTodayChange(netWorth)} symbol="$" />)
    expect(summary).toHaveTextContent("+1.01%")
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent("+1.01%")
  })

  it("says what of the net worth is in no portfolio, and measures without it", () => {
    const summary = renderList({
      ...netWorth,
      totalValue: 53_000,
      standaloneCompositeValue: 30_000,
      gainOnDayValue: 53_000,
      gainOnDayPercent: 0.44,
    })
    // 230 of the 22,770 before it.
    expect(summary).toHaveTextContent(
      /^\$23,000\.00\+1\.01%of portfolios today/,
    )
    expect(totalRow()).toHaveTextContent("+1.01%of portfolios")
    expect(screen.getByText(/^Not in the total/)).toHaveTextContent(
      "Not in the total: $30,000 in accounts outside your portfolios",
    )
  })

  it("shows the rows while the total is awaited, and no total in its place", () => {
    const summary = renderList(undefined, undefined, true)
    expect(screen.getByRole("row", { name: /ALPHA/ })).toHaveTextContent(
      "10,000.00",
    )
    // No share before the day's change: it would be of the total.
    expect(screen.getByRole("row", { name: /BETA/ })).toHaveTextContent(
      /12,000\.00–/,
    )
    expect(summary).toHaveTextContent(/^Loading2 portfolios$/)
    expect(totalRow()).toHaveTextContent(/^Total: USDLoadingLoading$/)
    expect(document.body).not.toHaveTextContent("22,000.00")
  })

  it("names what svc-position leaves out", () => {
    const leftOut = [
      { assetId: "x", code: "X", name: "Acme", reason: "NO_PRICE" as const },
    ]
    const [first, second] = netWorth.portfolios
    const summary = renderList({
      ...netWorth,
      leftOut,
      portfolios: [{ ...first, leftOut }, second],
    })
    expect(summary).toHaveTextContent("23,000.00without Acme+1.01%")
  })

  it("adds up the rows it shows when some are selected", () => {
    renderList(netWorth)
    fireEvent.click(screen.getAllByLabelText("Select BETA")[1])
    expect(
      screen.getByRole("region", { name: "Selected portfolios" }),
    ).toHaveTextContent(/12,500\.00 Clear/)
  })

  it.each<[string, NetWorth | undefined, Portfolio[]]>([
    ["it cannot be had", undefined, [alpha, beta]],
    [
      "it is of more portfolios",
      {
        ...netWorth,
        portfolios: [
          ...netWorth.portfolios,
          { ...netWorth.portfolios[0], id: "c" },
        ],
      },
      [alpha, beta],
    ],
    [
      "it is of fewer",
      { ...netWorth, portfolios: netWorth.portfolios.slice(0, 1) },
      [alpha, beta],
    ],
  ])(
    "adds up the stored values, and says of which days, when %s",
    (_why, sent, portfolios) => {
      const summary = renderList(sent, portfolios)
      expect(summary).toHaveTextContent("22,000.00")
      expect(summary).toHaveTextContent(
        `valued ${day("2024-03-14")} to ${day("2024-03-20")}`,
      )
    },
  )

  it("names the day once when it is the same, and today as such", () => {
    renderList(undefined, [{ ...alpha, valuedAt: todayIso() }])
    expect(screen.getByTestId("portfolios-summary")).toHaveTextContent(
      /valued today$/,
    )
  })

  it("names the days of the selected ones alone", () => {
    renderList(undefined)
    fireEvent.click(screen.getAllByLabelText("Select BETA")[1])
    expect(
      screen.getByRole("region", { name: "Selected portfolios" }),
    ).toHaveTextContent(`12,000.00 valued ${day("2024-03-20")}`)
  })
})
