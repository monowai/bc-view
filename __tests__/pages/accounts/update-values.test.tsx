import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import UpdateValuesPage from "@pages/accounts/update-values"
import { formatDate, todayIso } from "@lib/formatters"
import {
  makeAssetValuation,
  makeAssetValuationsResponse,
  makeUnplacedValuation,
} from "@test-fixtures/institution"
import { makePortfolio } from "@test-fixtures/portfolio"

const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })

const savings = makeAssetValuation()
const cheque = makeAssetValuation({
  assetId: "a3",
  code: "CHEQUE",
  name: "Cheque",
  valuedAt: "2026-12-10",
  due: false,
})
const fund = makeUnplacedValuation()

/** What svc-data sends once everything has been confirmed. */
const allChecked = makeAssetValuationsResponse({
  dueCount: 0,
  assets: [savings, cheque, fund].map((a) => ({
    ...a,
    valuedAt: "2026-12-17",
    due: false,
  })),
})

interface Reply {
  status?: number
  body: unknown
}

const fetchMock = jest.fn()
let replies: Record<string, Reply>

const positionsOf = (balance: number): Reply => ({
  body: { data: [{ portfolio: core, position: null, balance }] },
})

beforeEach(() => {
  replies = {
    "GET /api/assets/valuations": {
      body: makeAssetValuationsResponse({ assets: [savings, cheque, fund] }),
    },
    "GET /api/assets/a1/positions?date=today": positionsOf(100),
    "GET /api/assets/a3/positions?date=today": positionsOf(40),
    "POST /api/prices/bulk": {
      body: {
        data: {
          today: [{ asset: { id: "a2" }, priceDate: "2026-11-20", close: 1.5 }],
        },
      },
    },
    "POST /api/trns": { body: { data: [] } },
    "POST /api/prices/write": { body: { data: {} } },
    "POST /api/assets/valuations/confirm": { body: allChecked },
  }
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const reply = replies[`${init?.method ?? "GET"} ${url}`]
    if (!reply) return Promise.reject(new Error(`unrouted fetch ${url}`))
    const status = reply.status ?? 200
    return Promise.resolve({
      ok: status < 400,
      status,
      json: () => Promise.resolve(reply.body),
    })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const renderPage = (): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <UpdateValuesPage />
    </SWRConfig>,
  )
}

const bodiesOf = (method: string, url: string): unknown[] =>
  fetchMock.mock.calls
    .filter(([u, init]) => u === url && (init?.method ?? "GET") === method)
    .map(([, init]) => JSON.parse(init.body))

const section = (name: string): HTMLElement =>
  screen.getByRole("region", { name })

const retype = async (input: HTMLElement, text: string): Promise<void> => {
  await userEvent.clear(input)
  await userEvent.type(input, text)
}

describe("/accounts/update-values", () => {
  it("lists each institution with its due count, and the rest last", async () => {
    renderPage()
    const bank = await screen.findByRole("region", { name: "Example Bank" })
    expect(
      screen.getAllByRole("region").map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Example Bank", "No institution"])
    expect(within(bank).getByText("1 due")).toBeInTheDocument()
    expect(within(section("No institution")).getByText("1 due")).toBeVisible()
    expect(
      screen.getByText(/A value is due a fresh look after 30 days\./),
    ).toBeInTheDocument()
  })

  it("shows when each asset was last valued and marks the ones that are due", async () => {
    renderPage()
    const savingsRow = await screen.findByRole("row", {
      name: /Everyday savings.*Core/,
    })
    expect(savingsRow).toHaveTextContent(formatDate("2026-11-01"))
    expect(within(savingsRow).getByText("Due")).toBeInTheDocument()
    const chequeRow = screen.getByRole("row", { name: /Cheque/ })
    expect(chequeRow).toHaveTextContent(formatDate("2026-12-10"))
    expect(within(chequeRow).queryByText("Due")).not.toBeInTheDocument()
    const fundRow = screen.getByRole("row", { name: /Example fund/ })
    expect(fundRow).toHaveTextContent("never")
    expect(within(fundRow).getByText("Due")).toBeInTheDocument()
  })

  it("shows an account's balance per portfolio and a fund's price and its date", async () => {
    renderPage()
    const savingsRow = await screen.findByRole("row", {
      name: /Everyday savings.*Core/,
    })
    expect(savingsRow).toHaveTextContent("SGD 100.00")
    const fundRow = await screen.findByRole("row", {
      name: /Example fund.*1\.5/,
    })
    expect(fundRow).toHaveTextContent(formatDate("2026-11-20"))
  })

  it("saves a new balance, confirms the whole section and shows the returned list", async () => {
    renderPage()
    const input = await screen.findByLabelText(
      "New balance for Everyday savings in Core",
    )
    await retype(input, "150")
    await userEvent.click(
      screen.getByRole("button", { name: "Save Example Bank" }),
    )

    await waitFor(() =>
      expect(bodiesOf("POST", "/api/assets/valuations/confirm")).toEqual([
        // Cheque was not touched and is still confirmed as checked.
        { assetIds: ["a1", "a3"] },
      ]),
    )
    const [trns] = bodiesOf("POST", "/api/trns") as [
      { portfolioId: string; data: { assetId: string; tradeAmount: number }[] },
    ]
    expect(trns.portfolioId).toBe("pf-core")
    expect(trns.data).toHaveLength(1)
    expect(trns.data[0].assetId).toBe("a1")
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([])

    const bank = section("Example Bank")
    expect(await within(bank).findByText("Up to date")).toBeInTheDocument()
    expect(within(bank).getByRole("status")).toHaveTextContent(
      "Saved. 2 assets marked as checked.",
    )
    expect(
      screen.getByRole("row", { name: /Everyday savings/ }),
    ).toHaveTextContent(formatDate("2026-12-17"))
  })

  it("writes a new fund price dated today, then confirms the fund", async () => {
    renderPage()
    await retype(
      await screen.findByLabelText("New price for Example fund"),
      "1.75",
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Save No institution" }),
    )

    await waitFor(() =>
      expect(bodiesOf("POST", "/api/assets/valuations/confirm")).toEqual([
        { assetIds: ["a2"] },
      ]),
    )
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([
      { assetId: "a2", date: todayIso(), closePrice: 1.75 },
    ])
    expect(bodiesOf("POST", "/api/trns")).toEqual([])
  })

  it("shows a failed balance and does not confirm that account", async () => {
    replies["POST /api/trns"] = {
      status: 500,
      body: { message: "Ledger is closed" },
    }
    renderPage()
    await retype(
      await screen.findByLabelText("New balance for Everyday savings in Core"),
      "150",
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Save Example Bank" }),
    )

    const bank = section("Example Bank")
    expect(await within(bank).findByRole("alert")).toHaveTextContent(
      "Failed to set balances in Core: Ledger is closed",
    )
    expect(bodiesOf("POST", "/api/assets/valuations/confirm")).toEqual([
      { assetIds: ["a3"] },
    ])
    // What was typed is still there to retry.
    expect(
      screen.getByLabelText("New balance for Everyday savings in Core"),
    ).toHaveValue("150")
  })

  it("disables every Save while one is running", async () => {
    let release: (value: unknown) => void = () => {}
    renderPage()
    const save = await screen.findByRole("button", {
      name: "Save Example Bank",
    })
    const routed = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url === "/api/assets/valuations/confirm"
        ? new Promise((resolve) => {
            release = resolve
          })
        : routed(url, init),
    )
    await userEvent.click(save)
    await waitFor(() => expect(save).toBeDisabled())
    expect(
      screen.getByRole("button", { name: "Save No institution" }),
    ).toBeDisabled()
    release({ ok: true, status: 200, json: () => Promise.resolve(allChecked) })
    await waitFor(() => expect(save).toBeEnabled())
  })

  it("offers no Save for a section whose current balances could not be loaded", async () => {
    replies["GET /api/assets/a1/positions?date=today"] = {
      status: 500,
      body: {},
    }
    renderPage()
    expect(
      await screen.findAllByText("Could not load the current balance"),
    ).not.toHaveLength(0)
    expect(
      screen.getByRole("button", { name: "Save Example Bank" }),
    ).toBeDisabled()
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save No institution" }),
      ).toBeEnabled(),
    )
  })

  it("says the list could not be loaded, not that there is nothing to value", async () => {
    replies["GET /api/assets/valuations"] = {
      status: 503,
      body: { message: "svc-data is down" },
    }
    renderPage()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "svc-data is down",
    )
    expect(screen.queryByText(/Nothing to value/)).toBeNull()
  })

  it("points to Custom Assets when nothing is listed, without claiming the user has no accounts", async () => {
    replies["GET /api/assets/valuations"] = {
      body: makeAssetValuationsResponse({ dueCount: 0, assets: [] }),
    }
    renderPage()
    expect(await screen.findByText("Nothing to value here")).toBeInTheDocument()
    // Every account may be marked not in use: say how to bring one back.
    expect(
      screen.getByText(/edit one marked Not in use to bring it back/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Go to Custom Assets" }),
    ).toHaveAttribute("href", "/accounts")
  })

  describe("hiding accounts with a zero balance", () => {
    const HIDE = "Hide accounts with a zero balance"
    const HIDDEN_LINE = /with a zero balance (is|are) hidden/

    it("hides a zero-balance account by default and says how many are hidden", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByRole("row", { name: /Everyday savings.*Core/ })
      expect(screen.getByRole("checkbox", { name: HIDE })).toBeChecked()
      expect(screen.queryByRole("row", { name: /Cheque/ })).toBeNull()
      expect(screen.getByRole("row", { name: /Example fund/ })).toBeVisible()
      expect(
        screen.getByText("1 account with a zero balance is hidden"),
      ).toBeInTheDocument()
    })

    it("uses the plural for more than one hidden account", async () => {
      replies["GET /api/assets/a1/positions?date=today"] = positionsOf(0)
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      expect(
        await screen.findByText("2 accounts with a zero balance are hidden"),
      ).toBeInTheDocument()
    })

    it("shows no hidden line when no account has a zero balance", async () => {
      renderPage()
      await screen.findByRole("row", { name: /Cheque.*Core/ })
      expect(screen.getByRole("checkbox", { name: HIDE })).toBeChecked()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("shows the account and drops the line once unchecked", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText(HIDDEN_LINE)
      await userEvent.click(screen.getByRole("checkbox", { name: HIDE }))
      expect(screen.getByRole("checkbox", { name: HIDE })).not.toBeChecked()
      expect(screen.getByRole("row", { name: /Cheque.*Core/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("toggles from the label as well, once per click", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText(HIDDEN_LINE)
      await userEvent.click(screen.getByText(HIDE))
      expect(screen.getByRole("checkbox", { name: HIDE })).not.toBeChecked()
    })

    it("does not render a section whose only rows are hidden accounts", async () => {
      replies["GET /api/assets/a1/positions?date=today"] = positionsOf(0)
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText(HIDDEN_LINE)
      expect(
        screen.getAllByRole("region").map((r) => r.getAttribute("aria-label")),
      ).toEqual(["No institution"])
      await userEvent.click(screen.getByRole("checkbox", { name: HIDE }))
      expect(section("Example Bank")).toBeVisible()
    })

    it("does not claim there is nothing to value when every account is hidden", async () => {
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({ assets: [savings] }),
      }
      replies["GET /api/assets/a1/positions?date=today"] = positionsOf(0)
      renderPage()
      expect(
        await screen.findByText("1 account with a zero balance is hidden"),
      ).toBeInTheDocument()
      expect(screen.queryByRole("region")).toBeNull()
      expect(screen.queryByText(/Nothing to value/)).toBeNull()
      expect(screen.getByRole("checkbox", { name: HIDE })).toBeChecked()
    })

    it("leaves a hidden account out of Save: no balance write and no confirm", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      // An edit made while the account was on show does not outlive hiding it.
      const hide = await screen.findByRole("checkbox", { name: HIDE })
      await screen.findByText(HIDDEN_LINE)
      await userEvent.click(hide)
      await retype(screen.getByLabelText("New balance for Cheque in Core"), "5")
      await userEvent.click(hide)
      await retype(
        screen.getByLabelText("New balance for Everyday savings in Core"),
        "150",
      )
      await userEvent.click(
        screen.getByRole("button", { name: "Save Example Bank" }),
      )

      await waitFor(() =>
        expect(bodiesOf("POST", "/api/assets/valuations/confirm")).toEqual([
          { assetIds: ["a1"] },
        ]),
      )
      const trns = bodiesOf("POST", "/api/trns") as {
        data: { assetId: string }[]
      }[]
      expect(trns.flatMap((t) => t.data.map((d) => d.assetId))).toEqual(["a1"])
    })

    it("keeps a row on show when the user types zero into it", async () => {
      renderPage()
      const input = await screen.findByLabelText(
        "New balance for Cheque in Core",
      )
      await retype(input, "0")
      expect(screen.getByRole("row", { name: /Cheque.*Core/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("does not hide an account whose balance failed to load", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = {
        status: 500,
        body: {},
      }
      renderPage()
      expect(
        await screen.findAllByText("Could not load the current balance"),
      ).toHaveLength(2)
      expect(screen.getByRole("row", { name: /Cheque/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })
  })

  it("shows a spinner while the list loads", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    renderPage()
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
    expect(screen.queryByText(/Nothing to value/)).toBeNull()
  })
})
