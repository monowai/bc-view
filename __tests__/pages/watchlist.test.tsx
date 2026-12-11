import React from "react"
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import WatchlistPageDefault from "@pages/watchlist"
import {
  makeAsset,
  makePortfolio,
  makeWatchlist,
  makeWatchlistAlert,
  makeWatchlistItem,
} from "@test-fixtures/beancounter"
import { Watchlist, WatchlistAlert } from "types/beancounter"
import { formatDate } from "@lib/formatters"

let mockCanRunAi = false
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({
    ai: mockCanRunAi,
    preview: false,
    canUseAi: mockCanRunAi,
    admin: false,
    isLoading: false,
  }),
}))

// The popup has its own tests; here it only needs to show which asset it opened for.
jest.mock("@components/features/assets/AssetReviewPopup", () => {
  return function AssetReviewPopup(props: {
    ticker: string
    market?: string
    assetName?: string
  }) {
    return (
      <div>{`review of ${props.ticker} on ${props.market} (${props.assetName})`}</div>
    )
  }
})

// The chart modals have their own tests; here they only show what they opened for.
jest.mock("@components/features/fx/RateChartModal", () => {
  return function RateChartModal(props: { from: string; to: string }) {
    return <div>{`rate chart ${props.from}/${props.to}`}</div>
  }
})
jest.mock("@components/features/assets/PriceChartPopup", () => {
  return function PriceChartPopup(props: {
    asset: { code: string }
    currencySymbol?: string
    limitPrice?: number
    limitLabel?: string
  }) {
    return (
      <div>
        <div>{`price chart ${props.asset.code} in ${props.currencySymbol}`}</div>
        {props.limitPrice !== undefined && (
          <div>{`line ${props.limitLabel} ${props.limitPrice}`}</div>
        )}
      </div>
    )
  }
})

// One portfolio, so Trade goes straight to the form without a picker.
jest.mock("@hooks/usePortfolios", () => ({
  usePortfolios: () => ({
    portfolios: [makePortfolio({ id: "pf-1", code: "MAIN" })],
  }),
}))
jest.mock("@components/features/transactions/TradeInputForm", () => {
  return function TradeInputForm(props: {
    portfolio: { code: string }
    initialValues?: { asset: string; market: string; type: string }
  }) {
    const v = props.initialValues
    return (
      <div>{`trade ${v?.type} ${v?.asset} on ${v?.market} into ${props.portfolio.code}`}</div>
    )
  }
})
jest.mock("@components/features/assets/NewsSentimentPopup", () => {
  return function NewsSentimentPopup(props: {
    ticker: string
    market?: string
  }) {
    return <div>{`news of ${props.ticker} on ${props.market}`}</div>
  }
})

// withPageAuthRequired HOC strips prop types in v4
const WatchlistPage = WatchlistPageDefault as React.ComponentType<any>

interface Call {
  url: string
  method: string
  body: unknown
}
let calls: Call[] = []
let watchlist: Watchlist
let alerts: WatchlistAlert[]

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response
}

// Values chosen so a client-side recomputation would visibly disagree with
// what the backend sent: rendering must echo these, not derive its own.
const priced = makeWatchlistItem({
  id: "wi-1",
  asset: makeAsset({ id: "asset-1", code: "AAA", name: "Alpha Corp" }),
  addedPrice: 80,
  addedOn: "2026-02-03",
  targetPrice: 99,
  price: 90,
  priceDate: "2026-03-04",
  changeOnDay: -1.5,
  changeOnDayPercent: -0.0123,
  changeSinceAdded: 7.77,
  changeSinceAddedPercent: 0.3333,
  toTarget: 0.4444,
})

const unpriced = makeWatchlistItem({
  id: "wi-2",
  asset: makeAsset({
    id: "asset-2",
    // Private assets carry an owner prefix that must never be shown.
    code: "abcdefghijklmnopqrstuv.MYFUND",
    displayCode: "MYFUND",
    name: "My Fund",
    market: { code: "PRIVATE", name: "Private", currency: undefined as never },
    watchable: false,
    hasNews: false,
  }),
  addedPrice: 10,
  addedOn: "2026-02-05",
  targetPrice: null,
  price: null,
  priceDate: null,
  changeOnDay: null,
  changeOnDayPercent: null,
  changeSinceAdded: null,
  changeSinceAddedPercent: null,
  toTarget: null,
})

// A currency pair is an ordinary asset: CURRENCY category on the FX market.
const fxPair = makeWatchlistItem({
  id: "wi-3",
  asset: makeAsset({
    id: "asset-3",
    code: "NZDSGD",
    name: "NZD/SGD",
    assetCategory: { id: "CURRENCY", name: "Currency" },
    market: { code: "FX", name: "FX", currency: undefined as never },
  }),
})

beforeEach(() => {
  mockCanRunAi = false
  calls = []
  watchlist = makeWatchlist({ items: [priced, unpriced] })
  alerts = []
  global.fetch = jest.fn((input: RequestInfo, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method || "GET"
    calls.push({
      url,
      method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    })
    if (url === "/api/watchlist" && method === "GET") {
      return Promise.resolve(jsonResponse(200, { data: watchlist }))
    }
    if (url === "/api/watchlist/alerts" && method === "GET") {
      return Promise.resolve(jsonResponse(200, { data: alerts }))
    }
    if (url.startsWith("/api/watchlist/alerts/") && method === "DELETE") {
      const id = url.split("/").pop()
      alerts = alerts.filter((a) => a.id !== id)
      return Promise.resolve(jsonResponse(200, { data: alerts }))
    }
    if (url.startsWith("/api/watchlist/items/")) {
      return Promise.resolve(
        jsonResponse(200, method === "DELETE" ? { deleted: "x" } : priced),
      )
    }
    return Promise.resolve(jsonResponse(200, { data: [] }))
  }) as unknown as typeof fetch
})

function renderPage(): void {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <WatchlistPage />
    </SWRConfig>,
  )
}

const row = (itemId: string): HTMLElement =>
  screen.getByTestId(`watchlist-item-${itemId}`)

describe("Watchlist page", () => {
  it("renders the backend's figures verbatim", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const r = within(row("wi-1"))
    expect(r.getByRole("link", { name: /AAA/ })).toHaveAttribute(
      "href",
      expect.stringContaining("assetId=asset-1"),
    )
    expect(r.getByText("Alpha Corp")).toBeInTheDocument()
    expect(r.getByTestId("price")).toHaveTextContent("90.00")
    expect(r.getByTestId("price")).toHaveTextContent("USD")
    expect(r.getByTestId("price")).toHaveAttribute(
      "title",
      expect.stringContaining("2026"),
    )
    // The day's move shows as a percent; the amount is on hover.
    expect(r.getByTestId("day-change")).toHaveTextContent(/^-1\.23%$/)
    expect(r.getByTestId("day-change")).toHaveAttribute(
      "title",
      "Change on day -1.50",
    )
    // The move since added is on hover over the added price.
    expect(r.getByTestId("added")).toHaveTextContent(/^80\.00$/)
    expect(r.getByTestId("added")).toHaveAttribute(
      "title",
      `Added ${formatDate("2026-02-03")} · +7.77 (+33.33%)`,
    )
    expect(r.getByTestId("target")).toHaveTextContent("99.00")
    expect(r.getByTestId("target")).toHaveTextContent(/44\.44%$/)
    expect(r.getByTestId("target-arrow")).toHaveTextContent("▲")
  })

  it("has no actions column and puts Target beside Price", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const headers = screen
      .getAllByRole("columnheader")
      .map((h) => h.textContent)
    expect(headers).toEqual(["Asset", "Price", "Target", "Day", "Added"])
  })

  it("groups the asset icons, a divider, then the row actions", async () => {
    mockCanRunAi = true
    watchlist = makeWatchlist({
      items: [
        { ...priced, asset: { ...priced.asset, hasNews: true } },
        unpriced,
      ],
    })
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const actions = within(row("wi-1")).getByTestId("row-actions")
    const names = within(actions)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"))
    expect(names).toEqual([
      "News AAA",
      "Asset Review AAA",
      "Show price chart for AAA",
      "Trade AAA",
      "Edit AAA",
      "Remove AAA",
    ])
    // The divider is the asset group's edge: News, review and chart sit
    // inside it, the row actions after it.
    const assetIcons = within(actions).getByTestId("asset-icons")
    expect(assetIcons).toHaveClass("border-r")
    expect(
      within(assetIcons)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["News AAA", "Asset Review AAA", "Show price chart for AAA"])
    // The actions sit under the asset's name, in the asset cell.
    const assetCell = within(row("wi-1"))
      .getByRole("link", { name: "AAA" })
      .closest("td") as HTMLElement
    expect(assetCell).toContainElement(actions)
  })

  it("shows a target below the price as a distance, not as a loss", async () => {
    watchlist = makeWatchlist({
      items: [{ ...priced, targetPrice: 75, toTarget: -0.1672 }, unpriced],
    })
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const r = within(row("wi-1"))
    expect(r.getByTestId("target")).toHaveTextContent(/16\.72%$/)
    expect(r.getByTestId("target")).not.toHaveTextContent("away")
    expect(r.getByTestId("target")).not.toHaveTextContent("-16.72%")
    expect(r.getByTestId("target-arrow")).toHaveTextContent("▼")
    expect(r.getByTestId("target-distance")).toHaveClass("text-gray-500")
    expect(r.getByTestId("target-distance")).not.toHaveClass("text-red-600")
  })

  it("quotes a currency pair's figures to 4 places", async () => {
    watchlist = makeWatchlist({
      items: [
        priced,
        {
          ...fxPair,
          price: 0.7254,
          addedPrice: 0.7123,
          targetPrice: 0.75,
          changeOnDay: 0.0012,
          changeSinceAdded: 0.0131,
        },
      ],
    })
    renderPage()
    await screen.findByTestId("watchlist-item-wi-3")

    const r = within(row("wi-3"))
    expect(r.getByTestId("price")).toHaveTextContent("0.7254")
    expect(r.getByTestId("added")).toHaveTextContent("0.7123")
    expect(r.getByTestId("target")).toHaveTextContent("0.7500")
    expect(r.getByTestId("day-change")).toHaveAttribute(
      "title",
      "Change on day +0.0012",
    )
    expect(r.getByTestId("added").getAttribute("title")).toContain("+0.0131")
    // An equity stays at 2 places.
    expect(within(row("wi-1")).getByTestId("price")).toHaveTextContent(
      /^90\.00/,
    )
  })

  it("shows the day's amount when the backend sent no percent", async () => {
    watchlist = makeWatchlist({
      items: [{ ...priced, changeOnDayPercent: null }, unpriced],
    })
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const day = within(row("wi-1")).getByTestId("day-change")
    expect(day).toHaveTextContent(/^-1\.50$/)
    expect(day).toHaveClass("text-red-600")
  })

  it("shows the move since added as text, visible when rows stack", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    // Touch screens and screen readers do not get the hover title, so the
    // percent is text: visible on cards, screen-reader-only on desktop.
    const since = within(row("wi-1")).getByTestId("since-added")
    expect(since).toHaveTextContent(/^\(\+33\.33%\)$/)
    expect(since).toHaveClass("md:sr-only")
    expect(
      within(row("wi-2")).queryByTestId("since-added"),
    ).not.toBeInTheDocument()
  })

  it("shows the since-added amount when the backend sent no percent", async () => {
    watchlist = makeWatchlist({
      items: [{ ...priced, changeSinceAddedPercent: null }, unpriced],
    })
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    expect(within(row("wi-1")).getByTestId("since-added")).toHaveTextContent(
      /^\(\+7\.77\)$/,
    )
  })

  it("shows a dash for every figure the backend left null", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const r = within(row("wi-2"))
    expect(r.getByTestId("price")).toHaveTextContent(/^–$/)
    expect(r.getByTestId("day-change")).toHaveTextContent(/^–$/)
    expect(r.getByTestId("added")).toHaveAttribute(
      "title",
      `Added ${formatDate(unpriced.addedOn)}`,
    )
    expect(r.getByTestId("target")).toHaveTextContent(/^–$/)
    expect(r.getByTestId("added")).toHaveTextContent("10.00")
  })

  it("shows a private asset without its owner prefix", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    const r = within(row("wi-2"))
    expect(r.getByText("MYFUND")).toBeInTheDocument()
    expect(r.queryByText(/abcdefghijklmnopqrstuv/)).not.toBeInTheDocument()
  })

  it("clears a target with clearTarget:true", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /edit AAA/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: /clear target/i }))
    expect(screen.getByLabelText(/target price/i)).toHaveValue("")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(
        calls.find(
          (c) => c.method === "PATCH" && c.url === "/api/watchlist/items/wi-1",
        )?.body,
      ).toEqual({ clearTarget: true }),
    )
  })

  it("edits the target and added price, sending only what changed", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /edit AAA/i }),
    )
    fireEvent.change(screen.getByLabelText(/target price/i), {
      target: { value: "120" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(
        calls.find(
          (c) => c.method === "PATCH" && c.url === "/api/watchlist/items/wi-1",
        )?.body,
      ).toEqual({ targetPrice: 120 }),
    )
  })

  it("removes an item", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /remove AAA/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))

    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.method === "DELETE" && c.url === "/api/watchlist/items/wi-1",
        ),
      ).toBe(true),
    )
  })

  it("explains an empty watchlist", async () => {
    watchlist = makeWatchlist({ items: [] })
    renderPage()

    expect(
      await screen.findByText(/nothing on your watchlist yet/i),
    ).toBeInTheDocument()
  })

  it("is titled Watchlist", async () => {
    renderPage()

    expect(
      await screen.findByRole("heading", { name: "Watchlist" }),
    ).toBeInTheDocument()
  })

  it("does not report a failed remove when only the refresh fails", async () => {
    const base = global.fetch as jest.Mock
    let removed = false
    global.fetch = jest.fn((input: RequestInfo, init?: RequestInit) => {
      if (init?.method === "DELETE") removed = true
      if (removed && (init?.method || "GET") === "GET") {
        return Promise.reject(new Error("network down"))
      }
      return base(input, init)
    }) as unknown as typeof fetch
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /remove AAA/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))

    await waitFor(() => expect(removed).toBe(true))
    expect(screen.queryByText(/network down|remove failed/i)).toBeNull()
  })

  it("clears an earlier error once a later action succeeds", async () => {
    const base = global.fetch as jest.Mock
    let deletes = 0
    global.fetch = jest.fn((input: RequestInfo, init?: RequestInit) => {
      if (init?.method === "DELETE" && ++deletes === 1) {
        return Promise.resolve(jsonResponse(500, { error: "Remove broke" }))
      }
      return base(input, init)
    }) as unknown as typeof fetch
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /remove AAA/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    expect(await screen.findByText("Remove broke")).toBeInTheDocument()

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /remove AAA/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))

    await waitFor(() => expect(deletes).toBe(2))
    await waitFor(() =>
      expect(screen.queryByText("Remove broke")).not.toBeInTheDocument(),
    )
  })

  it("keeps an edited added price when clearing the target", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /edit AAA/i }),
    )
    fireEvent.change(screen.getByLabelText(/added price/i), {
      target: { value: "85" },
    })
    fireEvent.click(screen.getByRole("button", { name: /clear target/i }))
    expect(screen.getByLabelText(/target price/i)).toHaveValue("")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(
        calls.find(
          (c) => c.method === "PATCH" && c.url === "/api/watchlist/items/wi-1",
        )?.body,
      ).toEqual({ clearTarget: true, addedPrice: 85 }),
    )
  })

  it("shows the empty state when the response carries no items", async () => {
    watchlist = {} as Watchlist
    renderPage()

    expect(
      await screen.findByText(/nothing on your watchlist yet/i),
    ).toBeInTheDocument()
  })

  it("names the currency on an unpriced row", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    expect(within(row("wi-2")).getByTestId("added")).toHaveTextContent("USD")
  })

  it("keeps a failed remove in its dialog until cancelled", async () => {
    const base = global.fetch as jest.Mock
    global.fetch = jest.fn((input: RequestInfo, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return Promise.resolve(jsonResponse(500, { error: "Remove broke" }))
      }
      return base(input, init)
    }) as unknown as typeof fetch
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: /remove AAA/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    expect(await screen.findByText("Remove broke")).toBeInTheDocument()
    expect(screen.getByText(/from your watchlist\?/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

    expect(screen.queryByText("Remove broke")).not.toBeInTheDocument()
    expect(screen.getByTestId("watchlist-item-wi-1")).toBeInTheDocument()
  })

  it("offers an Asset Review beside each eligible asset, for that asset", async () => {
    mockCanRunAi = true
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    fireEvent.click(
      within(row("wi-1")).getByRole("button", { name: "Asset Review AAA" }),
    )

    expect(
      screen.getByText("review of AAA on NASDAQ (Alpha Corp)"),
    ).toBeInTheDocument()
  })

  it("offers an Asset Review of a currency pair on the FX market", async () => {
    mockCanRunAi = true
    watchlist = makeWatchlist({ items: [priced, fxPair] })
    renderPage()
    await screen.findByTestId("watchlist-item-wi-3")

    fireEvent.click(
      within(row("wi-3")).getByRole("button", { name: "Asset Review NZDSGD" }),
    )

    expect(
      screen.getByText("review of NZDSGD on FX (NZD/SGD)"),
    ).toBeInTheDocument()
  })

  it("offers no Asset Review of a private asset", async () => {
    mockCanRunAi = true
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    expect(
      within(row("wi-2")).queryByRole("button", { name: /Asset Review/ }),
    ).not.toBeInTheDocument()
  })

  it("offers no Asset Review without AI access", async () => {
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    expect(
      screen.queryByRole("button", { name: /Asset Review/ }),
    ).not.toBeInTheDocument()
  })

  it("no longer offers a briefing of the whole watchlist", async () => {
    mockCanRunAi = true
    renderPage()
    await screen.findByTestId("watchlist-item-wi-1")

    expect(
      screen.queryByRole("button", { name: "Briefing" }),
    ).not.toBeInTheDocument()
  })

  describe("chart", () => {
    const cashItem = makeWatchlistItem({
      id: "wi-4",
      asset: makeAsset({
        id: "asset-4",
        code: "USD",
        assetCategory: { id: "CASH", name: "Cash" },
        chartable: false,
      }),
    })

    beforeEach(() => {
      watchlist = makeWatchlist({ items: [priced, fxPair, cashItem] })
    })

    it("opens the FX rate chart, base to quote, for a currency pair", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-3")

      fireEvent.click(
        within(row("wi-3")).getByRole("button", {
          name: /price chart for NZDSGD/i,
        }),
      )

      expect(screen.getByText("rate chart NZD/SGD")).toBeInTheDocument()
      expect(screen.queryByText(/^price chart/)).not.toBeInTheDocument()
    })

    it("opens the price chart for an equity", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-1")

      fireEvent.click(
        within(row("wi-1")).getByRole("button", {
          name: /price chart for AAA/i,
        }),
      )

      expect(screen.getByText("price chart AAA in $")).toBeInTheDocument()
      expect(screen.queryByText(/rate chart/)).not.toBeInTheDocument()
    })

    it("leaves the watch target to the chart, which reads the watchlist itself", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-1")

      fireEvent.click(
        within(row("wi-1")).getByRole("button", { name: /price chart/i }),
      )

      expect(screen.getByText(/^price chart/)).toBeInTheDocument()
      expect(screen.queryByText(/^line /)).not.toBeInTheDocument()
    })

    it("offers no chart for a category that cannot be charted", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-4")

      expect(
        within(row("wi-4")).queryByRole("button", { name: /price chart/i }),
      ).not.toBeInTheDocument()
    })
  })

  describe("actions", () => {
    const cashItem = makeWatchlistItem({
      id: "wi-4",
      asset: makeAsset({
        id: "asset-4",
        code: "USD",
        assetCategory: { id: "CASH", name: "Cash" },
        market: { code: "CASH", name: "Cash", currency: undefined as never },
      }),
    })

    beforeEach(() => {
      watchlist = makeWatchlist({ items: [priced, fxPair, cashItem] })
    })

    it("opens the holdings news popup for the row's asset", async () => {
      mockCanRunAi = true
      renderPage()
      await screen.findByTestId("watchlist-item-wi-1")

      fireEvent.click(
        within(row("wi-1")).getByRole("button", { name: "News AAA" }),
      )

      expect(screen.getByText("news of AAA on NASDAQ")).toBeInTheDocument()
    })

    it("offers no news without AI or preview access", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-1")

      expect(
        within(row("wi-1")).queryByRole("button", { name: /^News/ }),
      ).not.toBeInTheDocument()
    })

    it("opens the trade form prefilled as a BUY of the row's asset", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-1")

      fireEvent.click(
        within(row("wi-1")).getByRole("button", { name: "Trade AAA" }),
      )

      expect(
        screen.getByText("trade BUY AAA on NASDAQ into MAIN"),
      ).toBeInTheDocument()
    })

    it("offers no trade for a currency pair or cash", async () => {
      renderPage()
      await screen.findByTestId("watchlist-item-wi-1")

      expect(
        within(row("wi-3")).queryByRole("button", { name: /^Trade/ }),
      ).not.toBeInTheDocument()
      expect(
        within(row("wi-4")).queryByRole("button", { name: /^Trade/ }),
      ).not.toBeInTheDocument()
    })
  })

  describe("target alerts", () => {
    it("marks an item whose target was hit with the hit date", async () => {
      watchlist = makeWatchlist({
        items: [{ ...priced, targetHitOn: "2026-03-04" }, unpriced],
      })
      renderPage()

      const chip = await within(
        await screen.findByTestId("watchlist-item-wi-1"),
      ).findByTestId("target-hit")
      expect(chip).toHaveTextContent(`Target hit ${formatDate("2026-03-04")}`)
      expect(
        within(row("wi-2")).queryByTestId("target-hit"),
      ).not.toBeInTheDocument()
    })

    it("lists alerts above the table and drops one on dismiss", async () => {
      alerts = [
        makeWatchlistAlert({
          id: "wa-1",
          itemId: "wi-1",
          asset: priced.asset,
          direction: "ABOVE",
        }),
        makeWatchlistAlert({
          id: "wa-2",
          itemId: "wi-2",
          asset: unpriced.asset,
          direction: "BELOW",
        }),
      ]
      renderPage()

      const first = await screen.findByTestId("watchlist-alert-wa-1")
      expect(first).toHaveTextContent(/rose to/i)
      expect(screen.getByTestId("watchlist-alert-wa-2")).toHaveTextContent(
        /fell to/i,
      )

      fireEvent.click(
        within(first).getByRole("button", { name: "Dismiss AAA alert" }),
      )

      await waitFor(() =>
        expect(
          screen.queryByTestId("watchlist-alert-wa-1"),
        ).not.toBeInTheDocument(),
      )
      expect(screen.getByTestId("watchlist-alert-wa-2")).toBeInTheDocument()
      expect(calls).toContainEqual(
        expect.objectContaining({
          url: "/api/watchlist/alerts/wa-1",
          method: "DELETE",
        }),
      )
    })
  })
})
