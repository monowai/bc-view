import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import AllAssetsTable from "../AllAssetsTable"
import { makeAsset } from "@test-fixtures/asset"
import { makePortfolio } from "@test-fixtures/portfolio"
import { Asset } from "types/beancounter"

const nzd = { code: "NZD", name: "Dollar", symbol: "$" }
const asset = (
  id: string,
  name: string,
  category: { id: string; name: string },
): Asset =>
  makeAsset({
    id,
    code: id.toUpperCase(),
    displayCode: id.toUpperCase(),
    name,
    assetCategory: category,
    market: { code: "PRIVATE", name: "Private", currency: nzd },
    priceSymbol: "NZD",
  })
const bank = { id: "ACCOUNT", name: "Bank Account" }

const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })
const kids = makePortfolio({ id: "pf-kids", code: "KIDS", name: "Kids" })

// Unsorted on purpose: the table lists assets by name.
const assets = [
  asset("zeta", "Zeta Saver", bank),
  asset("pen", "Pension Pot", { id: "POLICY", name: "Policy" }),
  asset("idle", "Idle Account", bank),
  asset("home", "Family Home", { id: "RE", name: "Real Estate" }),
  asset("alpha", "Alpha Cheque", bank),
  asset("empty", "Empty Saver", bank),
  asset("mf-a", "Alpha Equity", { id: "MUTUAL FUND", name: "Mutual Fund" }),
]

const positions: Record<string, unknown[]> = {
  zeta: [{ portfolio: core, position: null, balance: 100 }],
  idle: [],
  alpha: [
    { portfolio: kids, position: null, balance: 20 },
    { portfolio: core, position: null, balance: 500 },
  ],
  empty: [{ portfolio: core, position: null, balance: 0 }],
}

const storedPrices = {
  data: {
    "2026-12-04": [
      { asset: { id: "mf-a" }, priceDate: "2026-11-30", close: 2.441 },
    ],
  },
}

/** Replaces an input's prefilled value with [text]. */
const retype = async (input: HTMLElement, text: string): Promise<void> => {
  await userEvent.clear(input)
  await userEvent.type(input, text)
}

const fetchMock = jest.fn()

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string) => {
    const match = /\/api\/assets\/([^/]+)\/positions/.exec(url)
    const body = match
      ? { data: positions[match[1]] }
      : url === "/api/prices/bulk"
        ? storedPrices
        : { data: [] }
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const callbacks = {
  onEdit: jest.fn(),
  onDelete: jest.fn(),
  onSetPrice: jest.fn(),
  onSetBalances: jest.fn(),
  onSetBalance: jest.fn(),
  onSaved: jest.fn(),
}

const renderTable = (list: Asset[] = assets): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <AllAssetsTable assets={list} {...callbacks} />
    </SWRConfig>,
  )
}

const loaded = async (): Promise<void> => {
  await screen.findByRole("row", { name: /Zeta Saver/ })
  await screen.findByText("2026-11-30")
}

const bodyRows = (): HTMLElement[] => screen.getAllByRole("row").slice(1)
const cellText = (column: number): (string | null)[] =>
  bodyRows().map((row) => within(row).getAllByRole("cell")[column].textContent)
const rowFor = (name: RegExp): HTMLElement => screen.getByRole("row", { name })

const postedTrns = (): { portfolioId: string; data: unknown[] }[] =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/trns" && init?.method === "POST")
    .map(([, init]) => JSON.parse(init.body))
const priceWrites = (): unknown[] =>
  fetchMock.mock.calls
    .filter(([url]) => url === "/api/prices/write")
    .map(([, init]) => JSON.parse(init.body))

describe("AllAssetsTable", () => {
  it("lists every asset by name, with a bank account once per portfolio", async () => {
    renderTable()
    await loaded()
    expect(cellText(1)).toEqual([
      "Alpha Cheque",
      "Alpha Cheque",
      "Alpha Equity",
      "Family Home",
      "Idle Account",
      "Pension Pot",
      "Zeta Saver",
    ])
    expect(cellText(3)).toEqual(["Core", "Kids", "", "", "", "", "Core"])
  })

  it("prefills a balance and a price, and shows the price's date", async () => {
    renderTable()
    await loaded()
    expect(
      within(rowFor(/Alpha Cheque.*Kids/)).getByLabelText(/New balance/i),
    ).toHaveValue("20")
    const fund = rowFor(/Alpha Equity/)
    expect(fund).toHaveTextContent("2.441")
    expect(fund).toHaveTextContent("2026-11-30")
    await waitFor(() =>
      expect(within(fund).getByLabelText(/New price/i)).toHaveValue("2.441"),
    )
    expect(
      within(rowFor(/Family Home/)).getByLabelText(/New price/i),
    ).toHaveValue("")
  })

  it("shows zero balances only when asked", async () => {
    renderTable()
    await loaded()
    expect(
      screen.queryByRole("row", { name: /Empty Saver/ }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Show zero balances (1)" }),
    )
    expect(
      screen.getByRole("row", { name: /Empty Saver.*Core/ }),
    ).toBeInTheDocument()
  })

  it("has no input on a policy and keeps its Set Balance action", async () => {
    renderTable()
    await loaded()
    const policy = rowFor(/Pension Pot/)
    expect(within(policy).queryByRole("textbox")).not.toBeInTheDocument()
    await userEvent.click(
      within(policy).getByRole("button", { name: /Set Balance$/ }),
    )
    expect(callbacks.onSetBalance).toHaveBeenCalledWith(assets[1])
  })

  it("offers Set Balances, not an input, for a bank account in no portfolio", async () => {
    renderTable()
    await loaded()
    const idle = rowFor(/Idle Account/)
    expect(idle).toHaveTextContent("—")
    expect(within(idle).queryByRole("textbox")).not.toBeInTheDocument()
    await userEvent.click(
      within(idle).getByRole("button", { name: /Set Balances/ }),
    )
    expect(callbacks.onSetBalances).toHaveBeenCalledWith(assets[2])
  })

  it("marks a bank account or fund that is no longer in use, and nothing else", async () => {
    renderTable([
      { ...asset("zeta", "Zeta Saver", bank), skipValuation: true },
      asset("alpha", "Alpha Cheque", bank),
      {
        ...asset("home", "Family Home", { id: "RE", name: "Real Estate" }),
        skipValuation: true,
      },
    ])
    const zeta = await screen.findByRole("row", { name: /Zeta Saver/ })
    expect(within(zeta).getByText("Not in use")).toBeInTheDocument()
    expect(screen.getAllByText("Not in use")).toHaveLength(1)
  })

  it("hints at an asset that takes an institution and has none, and opens its editor", async () => {
    const unplaced = {
      ...asset("zeta", "Zeta Saver", bank),
      takesInstitution: true,
    }
    renderTable([
      unplaced,
      {
        ...asset("alpha", "Alpha Cheque", bank),
        takesInstitution: true,
        institutionId: "i1",
      },
      asset("home", "Family Home", { id: "RE", name: "Real Estate" }),
    ])
    const zeta = await screen.findByRole("row", { name: /Zeta Saver/ })
    expect(screen.getAllByText("Add an institution")).toHaveLength(1)
    await userEvent.click(
      within(zeta).getByRole("button", {
        name: "Add an institution to Zeta Saver",
      }),
    )
    expect(callbacks.onEdit).toHaveBeenCalledWith(unplaced)
  })

  it("offers Edit and Delete on every row", async () => {
    renderTable()
    await loaded()
    for (const row of bodyRows()) {
      expect(within(row).getByRole("button", { name: /Edit/ })).toBeVisible()
      expect(within(row).getByRole("button", { name: /Delete/ })).toBeVisible()
    }
    await userEvent.click(
      within(rowFor(/Family Home/)).getByRole("button", { name: /Delete/ }),
    )
    expect(callbacks.onDelete).toHaveBeenCalledWith(assets[3])
  })

  it("shows the trn type picker only on a changed balance", async () => {
    renderTable()
    await loaded()
    const row = rowFor(/Zeta Saver/)
    expect(within(row).queryByRole("radio")).not.toBeInTheDocument()
    await retype(within(row).getByLabelText(/New balance/i), "120")
    expect(within(row).getByRole("radio", { name: "Deposit" })).toBeChecked()
  })

  it("saves trns only for changed balances and prices only for changed prices", async () => {
    renderTable()
    await loaded()
    expect(screen.getByRole("button", { name: /Save changes/ })).toBeDisabled()

    const zeta = rowFor(/Zeta Saver/)
    await retype(within(zeta).getByLabelText(/New balance/i), "120")
    await userEvent.click(within(zeta).getByRole("radio", { name: "Income" }))
    await retype(
      within(rowFor(/Alpha Cheque.*Core/)).getByLabelText(/New balance/i),
      "500",
    )
    const fund = rowFor(/Alpha Equity/)
    await waitFor(() =>
      expect(within(fund).getByLabelText(/New price/i)).toHaveValue("2.441"),
    )
    await userEvent.type(
      within(rowFor(/Family Home/)).getByLabelText(/New price/i),
      "750000",
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Save changes (2)" }),
    )

    await waitFor(() => expect(priceWrites()).toHaveLength(1))
    expect(postedTrns()).toEqual([
      {
        portfolioId: "pf-core",
        data: [
          expect.objectContaining({
            assetId: "zeta",
            trnType: "INCOME",
            price: 20,
          }),
        ],
      },
    ])
    expect(priceWrites()).toEqual([
      expect.objectContaining({ assetId: "home", closePrice: 750000 }),
    ])
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Save changes/ }),
      ).toBeDisabled(),
    )
  })

  it("keeps the edits, shows the reason and still refreshes holdings when a save fails", async () => {
    callbacks.onSaved.mockClear()
    renderTable()
    await loaded()
    fetchMock.mockImplementation((url: string) => {
      const match = /\/api\/assets\/([^/]+)\/positions/.exec(url)
      if (url === "/api/prices/write") {
        return Promise.resolve({
          ok: false,
          json: () => Promise.resolve({ message: "Price date in future" }),
        })
      }
      const body = match
        ? { data: positions[match[1]] }
        : url === "/api/prices/bulk"
          ? storedPrices
          : {}
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
    })
    const input = within(rowFor(/Family Home/)).getByLabelText(/New price/i)
    await userEvent.type(input, "750000")
    await userEvent.click(
      screen.getByRole("button", { name: "Save changes (1)" }),
    )

    expect(
      await screen.findByText(
        "Failed to save the price for Family Home: Price date in future",
      ),
    ).toBeInTheDocument()
    expect(input).toHaveValue("750000")
    // Part of a failed save may have landed, so holdings refresh anyway.
    expect(callbacks.onSaved).toHaveBeenCalledTimes(1)
  })

  it("explains an empty list", () => {
    renderTable([])
    expect(
      screen.getByText(
        "You have no custom assets. Click Add Asset to create one.",
      ),
    ).toBeInTheDocument()
  })
})
