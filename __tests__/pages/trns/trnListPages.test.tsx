import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSWR, { mutate as globalMutate } from "swr"
import { deleteTrn } from "@utils/api/client/trns"
import PortfolioTrades from "@pages/portfolios/trades/[...trades]"
import Trades from "@pages/trns/trades/[...trades]"
import Events from "@pages/trns/events/[...events]"
import CashLadder from "@pages/trns/cash-ladder/[...params]"

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  query: {} as Record<string, unknown>,
  isReady: true,
}

jest.mock("next/router", () => ({ useRouter: () => mockRouter }))

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn(),
}))

jest.mock("@auth0/nextjs-auth0/client", () => ({
  withPageAuthRequired: (Component: React.ComponentType) => Component,
}))

jest.mock("@utils/api/client/trns", () => ({
  ...jest.requireActual("@utils/api/client/trns"),
  deleteTrn: jest.fn(),
}))

jest.mock("@components/features/transactions/FxEditModal", () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock("@components/features/transactions/SubAccountTrnEditModal", () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock("@components/features/transactions/TradeInputForm", () => ({
  __esModule: true,
  default: () => null,
}))

const swrMutate = jest.fn()

const asset = {
  id: "a1",
  code: "AAPL",
  displayCode: "AAPL",
  name: "Apple Inc",
  market: { code: "NASDAQ" },
  assetCategory: { id: "EQUITY", name: "Equity" },
}
const cashAsset = {
  id: "cash-usd",
  code: "USD",
  displayCode: "USD",
  name: "US Dollar",
  market: { code: "CASH" },
  assetCategory: { id: "CASH", name: "Cash" },
  priceSymbol: "USD",
}

const makeTrn = (overrides: Record<string, unknown>): object => ({
  id: "t1",
  trnType: "BUY",
  status: "SETTLED",
  tradeDate: "2026-02-03",
  quantity: 1234.5678,
  price: 12.3456,
  tradeAmount: 15241.3857,
  cashAmount: -15241.3857,
  tradeBaseRate: 1.23456,
  tradeCashRate: 0.98765,
  tradePortfolioRate: 1.11119,
  tax: 1.5,
  fees: 2.255,
  comments: "a note",
  cash: 0,
  balance: 0,
  tradeCurrency: { code: "USD" },
  portfolio: { id: "p1", code: "PF1" },
  asset,
  ...overrides,
})

const trades = [
  makeTrn({ broker: { id: "b1", name: "Saxo" } }),
  makeTrn({
    id: "t2",
    trnType: "INCOME",
    status: "PROPOSED",
    comments: undefined,
    fees: 0,
    tax: 0,
    cashAsset,
  }),
  makeTrn({
    id: "t3",
    trnType: "COST_ADJUST",
    status: "OTHER",
    cashAsset: { ...asset, name: "" },
  }),
  makeTrn({ id: "t4", trnType: "EXPENSE", cashCurrency: { code: "EUR" } }),
]

const events = [
  makeTrn({ trnType: "DIVI", quantity: 1000.6, cashAsset }),
  makeTrn({
    id: "t2",
    trnType: "SPLIT",
    status: "PROPOSED",
    cashAsset: { ...asset, name: "" },
  }),
  makeTrn({ id: "t3", trnType: "DIVI", cashCurrency: { code: "EUR" } }),
]

const ladder = [
  makeTrn({
    trnType: "DEPOSIT",
    asset: cashAsset,
    quantity: 1000.125,
    price: 1,
    comments: undefined,
    cash: 1000.125,
    balance: 815.875,
  }),
  makeTrn({
    id: "t2",
    trnType: "BUY",
    price: 0,
    cash: -250.5,
    balance: -184.25,
  }),
  makeTrn({
    id: "t3",
    trnType: "INCOME",
    asset: cashAsset,
    cash: 75.25,
    balance: 66.25,
    status: "PROPOSED",
  }),
  makeTrn({
    id: "t4",
    trnType: "EXPENSE",
    asset: cashAsset,
    cash: -9,
    balance: -9,
    status: "OTHER",
  }),
]

const stubSwr = (data: Record<string, unknown>): void => {
  ;(useSWR as unknown as jest.Mock).mockImplementation((key: string | null) => {
    const hit = key && Object.keys(data).find((k) => key.includes(k))
    return {
      data: hit ? data[hit] : undefined,
      error: undefined,
      isLoading: false,
      mutate: swrMutate,
    }
  })
}

const assetResponse = { data: asset }

const portfolioTradesView = (trns: object[]): void => {
  mockRouter.query = { trades: ["p1", "a1"] }
  stubSwr({ "/trns/": { data: trns }, "/assets/": assetResponse })
}
const tradesView = (trns: object[], query: object = {}): void => {
  mockRouter.query = { trades: ["p1", "a1"], ...query }
  stubSwr({ "/trns/": { data: trns }, "/assets/": assetResponse })
}
const eventsView = (trns: object[]): void => {
  mockRouter.query = { events: ["p1", "a1"] }
  stubSwr({ "/trns/": { data: trns }, "/assets/": assetResponse })
}
const ladderView = (trns: object[]): void => {
  mockRouter.query = { params: ["p1", "cash-usd"] }
  stubSwr({
    "cash-ladder": { data: trns },
    "/assets/": { data: cashAsset },
    "/portfolios/": { data: { id: "p1", code: "PF1" } },
  })
}

// A delete refreshes the list 1.5 s later: on the real clock, during a later test.
beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  Object.assign(navigator, { clipboard: { writeText: jest.fn() } })
  ;(deleteTrn as jest.Mock).mockResolvedValue({ ok: true })
})
afterEach(() => {
  jest.useRealTimers()
})

// Each page's rendered DOM is pinned: classes, text and every number's scale.
describe("transaction list pages DOM", () => {
  it("renders the portfolio trades table", () => {
    portfolioTradesView(trades)
    const { container } = render(<PortfolioTrades />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the trades list grouped by broker", () => {
    tradesView(trades)
    const { container } = render(<Trades />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the aggregated trades list without tabs", () => {
    tradesView(trades, { trades: ["a1"], portfolios: "p1,p2" })
    const { container } = render(<Trades />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the trades empty state", () => {
    tradesView([])
    const { container } = render(<Trades />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the events list", () => {
    eventsView(events)
    const { container } = render(<Events />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the events empty state", () => {
    eventsView([])
    const { container } = render(<Events />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the cash ladder", () => {
    ladderView(ladder)
    const { container } = render(<CashLadder />)
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the cash ladder empty state", () => {
    ladderView([])
    const { container } = render(<CashLadder />)
    expect(container.innerHTML).toMatchSnapshot()
  })
})

describe("transaction list scales", () => {
  it("shows a portfolio trade amount at zero decimals and rates at four", () => {
    portfolioTradesView([makeTrn({})])
    render(<PortfolioTrades />)
    expect(screen.getByText("15,241")).toBeInTheDocument()
    expect(screen.getByText("1.2346")).toBeInTheDocument()
    expect(screen.getByText("1,234.57")).toBeInTheDocument()
  })

  it("rounds event quantity to whole units", () => {
    eventsView([makeTrn({ quantity: 1000.6 })])
    render(<Events />)
    expect(screen.getAllByText("1,001")).toHaveLength(2)
  })

  it("leaves Tax off the event cards when no event was taxed", () => {
    eventsView([makeTrn({ trnType: "DIVI", tax: 0 })])
    render(<Events />)
    expect(screen.queryByText("Tax:")).not.toBeInTheDocument()
  })

  it("shows no price column on the cash ladder", () => {
    ladderView(ladder)
    render(<CashLadder />)
    expect(
      screen.queryByRole("columnheader", { name: "Price" }),
    ).not.toBeInTheDocument()
  })

  it("offers delete on a bank account's rows, not on trades", () => {
    const bank = {
      id: "dbs",
      code: "DBS",
      name: "DBS Current Account",
      market: { code: "PRIVATE" },
      assetCategory: { id: "ACCOUNT", name: "Bank Account" },
      priceSymbol: "SGD",
    }
    ladderView([
      makeTrn({ trnType: "WITHDRAWAL", asset: bank, quantity: 88, price: 1 }),
      makeTrn({ id: "t2", trnType: "BUY", cashAmount: -250.5, price: 0 }),
    ])
    render(<CashLadder />)
    expect(screen.getAllByTitle("Delete")).toHaveLength(1)
  })

  it("shows the cash and balance the server sends, not its own sums", () => {
    ladderView([
      makeTrn({ trnType: "INCOME", tradeAmount: 50, cash: 67.5, balance: 460 }),
    ])
    const { container } = render(<CashLadder />)

    const cells = Array.from(
      container.querySelectorAll('tr[data-trn-id="t1"] td.text-right'),
    ).map((cell) => cell.textContent)
    expect(cells).toEqual(["+67.50", "460.00"])
  })

  it("signs cash ladder credits", () => {
    ladderView(ladder.slice(0, 1))
    render(<CashLadder />)
    expect(screen.getAllByText("+1,000.13")).toHaveLength(2)
  })
})

const doubt = "Trade t1 may already have cash legs; no cash was changed"
const warned = {
  ok: true,
  json: () => Promise.resolve({ data: [], warnings: [doubt] }),
}

describe("what a delete did to cash", () => {
  beforeEach(() => (deleteTrn as jest.Mock).mockResolvedValue(warned))

  const confirmDelete = async (): Promise<void> => {
    fireEvent.click(screen.getByText("Delete"))
    await act(() => jest.advanceTimersByTimeAsync(0))
  }

  it.each<[string, () => void, React.ComponentType]>([
    ["trades", (): void => tradesView(trades), Trades],
    ["events", (): void => eventsView(events), Events],
    ["cash ladder", (): void => ladderView(ladder), CashLadder],
  ])("is said on the %s list until dismissed", async (_n, view, Page) => {
    view()
    render(<Page />)
    fireEvent.click(screen.getAllByTitle("Delete")[0])
    await confirmDelete()

    expect(screen.getByRole("status")).toHaveTextContent(doubt)
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    expect(screen.queryByText(doubt)).not.toBeInTheDocument()
  })

  it("is still said when the last trade is gone", async () => {
    tradesView(trades)
    const { rerender } = render(<Trades />)
    fireEvent.click(screen.getAllByTitle("Delete")[0])
    await confirmDelete()

    tradesView([])
    rerender(<Trades />)

    expect(screen.getByText(doubt)).toBeInTheDocument()
  })

  it("is said on the portfolio's trades", async () => {
    portfolioTradesView(trades)
    const { container } = render(<PortfolioTrades />)
    fireEvent.click(container.querySelector(".fa-trash-can") as Element)
    await confirmDelete()

    expect(screen.getByText(doubt)).toBeInTheDocument()
  })
})

describe("transaction list row actions", () => {
  const pages: [string, () => void, React.ComponentType][] = [
    ["trades", (): void => tradesView(trades), Trades],
    ["events", (): void => eventsView(events), Events],
    ["cash ladder", (): void => ladderView(ladder), CashLadder],
  ]

  it.each(pages)("edits from the %s row once", (_name, view, Page) => {
    view()
    render(<Page />)
    fireEvent.click(screen.getAllByTitle("Edit")[0])
    expect(mockRouter.push).toHaveBeenCalledTimes(1)
    expect(mockRouter.push).toHaveBeenCalledWith("/trns/trades/edit/p1/t1")
  })

  it.each(pages)("edits a %s row on double click", (_name, view, Page) => {
    view()
    render(<Page />)
    fireEvent.doubleClick(screen.getAllByTitle("Double-click to edit")[0])
    expect(mockRouter.push).toHaveBeenCalledWith("/trns/trades/edit/p1/t1")
  })

  it.each(pages)("copies a %s row", (_name, view, Page) => {
    view()
    render(<Page />)
    fireEvent.click(screen.getAllByTitle("Copy row")[0])
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1)
  })

  it.each(pages)("deletes a %s row then refreshes", async (_n, view, Page) => {
    view()
    render(<Page />)
    fireEvent.click(screen.getAllByTitle("Delete")[0])
    fireEvent.click(screen.getByText("Delete"))
    await act(() => Promise.resolve())
    expect(deleteTrn).toHaveBeenCalledWith("t1")
    expect(screen.queryByText("Delete Transaction")).not.toBeInTheDocument()
    act(() => {
      jest.advanceTimersByTime(1500)
    })
    expect(globalMutate).toHaveBeenCalledTimes(1)
    expect(swrMutate).toHaveBeenCalledTimes(1)
  })

  it.each(pages)("keeps quiet when %s delete fails", async (_n, view, Page) => {
    const consoleError = jest.spyOn(console, "error").mockImplementation()
    ;(deleteTrn as jest.Mock).mockRejectedValue(new Error("boom"))
    view()
    render(<Page />)
    fireEvent.click(screen.getAllByTitle("Delete")[0])
    fireEvent.click(screen.getByText("Delete"))
    await act(() => Promise.resolve())
    expect(swrMutate).not.toHaveBeenCalled()
    expect(screen.queryByText("Delete Transaction")).not.toBeInTheDocument()
    consoleError.mockRestore()
  })

  it("offers delete on cash ladder rows only for cash assets", () => {
    ladderView(ladder)
    render(<CashLadder />)
    expect(screen.getAllByTitle("Delete")).toHaveLength(3)
  })

  const lists: [
    string,
    (rows: object[]) => void,
    object[],
    React.ComponentType,
  ][] = [
    ["trades", (rows): void => tradesView(rows), trades, Trades],
    ["events", eventsView, events, Events],
    ["cash ladder", ladderView, ladder, CashLadder],
  ]

  // svc-data refuses a payslip leg's delete: the payslip is deleted whole. A bank statement's
  // balance and expenses go with the statement.
  it.each(
    ["PAYSLIP", "STATEMENT"].flatMap((provider) =>
      lists.map((list) => [provider, ...list] as const),
    ),
  )(
    "offers no delete on a %s entry in the %s list",
    (provider, _n, view, rows, Page) => {
      view(rows)
      const { unmount } = render(<Page />)
      const deletable = screen.getAllByTitle("Delete").length
      unmount()

      const owned = {
        callerRef: {
          provider,
          batch: "ps-1",
          callerId: "2026-02-03-1",
        },
      }
      view(rows.map((r, i) => (i === 0 ? { ...r, ...owned } : r)))
      render(<Page />)
      expect(screen.queryAllByTitle("Delete")).toHaveLength(deletable - 1)
    },
  )

  it("goes back from the header", () => {
    eventsView(events)
    render(<Events />)
    fireEvent.click(screen.getByText("Back"))
    expect(mockRouter.back).toHaveBeenCalledTimes(1)
  })

  it("switches between the trades and events tabs", () => {
    eventsView(events)
    render(<Events />)
    fireEvent.click(screen.getByRole("tab", { name: /Trades/ }))
    expect(mockRouter.replace).toHaveBeenCalledWith("/trns/trades/p1/a1")
  })
})
