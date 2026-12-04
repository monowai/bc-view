import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import UpdateBalancesDialog from "../UpdateBalancesDialog"
import { makeAsset } from "@test-fixtures/asset"
import { makePortfolio } from "@test-fixtures/portfolio"

const nzd = { code: "NZD", name: "Dollar", symbol: "$" }
const account = (id: string, name: string): ReturnType<typeof makeAsset> =>
  makeAsset({
    id,
    code: id.toUpperCase(),
    displayCode: id.toUpperCase(),
    name,
    assetCategory: { id: "ACCOUNT", name: "Bank Account" },
    market: { code: "PRIVATE", name: "Private", currency: nzd },
    priceSymbol: "NZD",
  })

const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })
const kids = makePortfolio({ id: "pf-kids", code: "KIDS", name: "Kids" })

// Unsorted on purpose: the dialog lists accounts by name.
const accounts = [
  account("zeta", "Zeta Saver"),
  account("idle", "Idle Account"),
  account("alpha", "Alpha Cheque"),
  account("empty", "Empty Saver"),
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
    const body = match ? { data: positions[match[1]] } : { data: [] }
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const renderDialog = (onComplete = jest.fn(), onClose = jest.fn()): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <UpdateBalancesDialog
        accounts={accounts}
        onClose={onClose}
        onComplete={onComplete}
      />
    </SWRConfig>,
  )
}

const rowFor = (account: string, portfolio: string): HTMLElement =>
  screen.getByRole("row", { name: new RegExp(`${account}.*${portfolio}`) })

const postedTrns = (): { portfolioId: string; data: unknown[] }[] =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/trns" && init?.method === "POST")
    .map(([, init]) => JSON.parse(init.body))

describe("UpdateBalancesDialog", () => {
  it("lists each held account and portfolio, sorted by account then portfolio", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })

    const names = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0].textContent)
    expect(names).toEqual(["Alpha Cheque", "Alpha Cheque", "Zeta Saver"])
    const portfolios = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[1].textContent)
    expect(portfolios).toEqual(["Core", "Kids", "Core"])
    expect(screen.getByText(/Idle Account/)).toBeInTheDocument()
  })

  it("records interest as INCOME on the row's portfolio, leaving unchanged rows alone", async () => {
    const onComplete = jest.fn()
    renderDialog(onComplete)
    await screen.findByRole("row", { name: /Zeta Saver/ })

    const row = rowFor("Zeta Saver", "Core")
    await retype(within(row).getByLabelText(/New balance/i), "155.2")
    await userEvent.click(within(row).getByRole("radio", { name: "Income" }))
    await userEvent.click(screen.getByRole("button", { name: /Apply \(1\)/ }))

    await waitFor(() => expect(postedTrns()).toHaveLength(1))
    const [request] = postedTrns()
    expect(request.portfolioId).toBe("pf-core")
    expect(request.data).toEqual([
      expect.objectContaining({
        assetId: "zeta",
        cashAssetId: "zeta",
        trnType: "INCOME",
        quantity: 1,
        price: 55.2,
        cashAmount: 55.2,
        cashCurrency: "NZD",
      }),
    ])
  })

  it("defaults a decrease to a withdrawal and offers a deduction", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })

    const row = rowFor("Alpha Cheque", "Kids")
    await retype(within(row).getByLabelText(/New balance/i), "15")
    expect(within(row).getByRole("radio", { name: "Withdrawal" })).toBeChecked()
    expect(
      within(row).getByRole("radio", { name: "Deduction" }),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /Apply \(1\)/ }))
    await waitFor(() => expect(postedTrns()).toHaveLength(1))
    expect(postedTrns()[0]).toEqual(
      expect.objectContaining({
        portfolioId: "pf-kids",
        data: [
          expect.objectContaining({
            assetId: "alpha",
            trnType: "WITHDRAWAL",
            quantity: 5,
          }),
        ],
      }),
    )
  })

  it("hides zero-balance rows until asked to show them", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })
    expect(
      screen.queryByRole("row", { name: /Empty Saver/ }),
    ).not.toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("checkbox", { name: /Show zero balances/ }),
    )
    expect(
      screen.getByRole("row", { name: /Empty Saver.*Core/ }),
    ).toBeInTheDocument()
  })

  it("treats a cleared input as no change, never as its last digit", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })
    const row = rowFor("Zeta Saver", "Core")
    const input = within(row).getByLabelText(/New balance/i)
    await userEvent.clear(input)
    await userEvent.type(input, "301")
    await userEvent.clear(input)
    expect(within(row).queryByRole("radio")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /No changes/ })).toBeDisabled()
  })

  it("shows the applied balance when reopened", async () => {
    const cache = new Map()
    const open = (): ReturnType<typeof render> =>
      render(
        <SWRConfig value={{ provider: () => cache }}>
          <UpdateBalancesDialog
            accounts={accounts}
            onClose={jest.fn()}
            onComplete={jest.fn()}
          />
        </SWRConfig>,
      )
    const first = open()
    await screen.findByRole("row", { name: /Zeta Saver/ })
    await retype(
      within(rowFor("Zeta Saver", "Core")).getByLabelText(/New balance/i),
      "150",
    )
    await userEvent.click(screen.getByRole("button", { name: /Apply \(1\)/ }))
    await waitFor(() => expect(postedTrns()).toHaveLength(1))
    positions.zeta = [{ portfolio: core, position: null, balance: 150 }]
    first.unmount()

    open()
    expect(
      await within(
        await screen.findByRole("row", { name: /Zeta Saver/ }),
      ).findByText(/150\.00/),
    ).toBeInTheDocument()
    positions.zeta = [{ portfolio: core, position: null, balance: 100 }]
  })

  it("lists an account whose only balance has no portfolio as not held", async () => {
    positions.zeta = [{ portfolio: null, position: null, balance: 100 }]
    try {
      renderDialog()
      expect(
        await screen.findByText(/Not held in any portfolio/),
      ).toHaveTextContent(/Zeta Saver/)
      expect(
        screen.queryByRole("row", { name: /Zeta Saver/ }),
      ).not.toBeInTheDocument()
    } finally {
      positions.zeta = [{ portfolio: core, position: null, balance: 100 }]
    }
  })

  it("offers no type picker on a row whose balance is unchanged", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })
    expect(
      within(rowFor("Zeta Saver", "Core")).queryByRole("radio"),
    ).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /No changes/ })).toBeDisabled()
  })

  it("prefills each new balance with the current balance", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })
    expect(
      within(rowFor("Zeta Saver", "Core")).getByLabelText(/New balance/i),
    ).toHaveValue("100")
    expect(
      within(rowFor("Alpha Cheque", "Core")).getByLabelText(/New balance/i),
    ).toHaveValue("500")
  })

  it("saves only the rows whose balance changed", async () => {
    renderDialog()
    await screen.findByRole("row", { name: /Zeta Saver/ })
    await retype(
      within(rowFor("Zeta Saver", "Core")).getByLabelText(/New balance/i),
      "100",
    )
    await retype(
      within(rowFor("Alpha Cheque", "Core")).getByLabelText(/New balance/i),
      "510",
    )
    await userEvent.click(screen.getByRole("button", { name: /Apply \(1\)/ }))

    await waitFor(() => expect(postedTrns()).toHaveLength(1))
    expect(postedTrns()[0].data).toEqual([
      expect.objectContaining({ assetId: "alpha", quantity: 10 }),
    ])
  })

  it("closes at once when nothing has changed", async () => {
    const onClose = jest.fn()
    renderDialog(jest.fn(), onClose)
    await screen.findByRole("row", { name: /Zeta Saver/ })
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("asks before discarding unsaved changes, however the dialog is closed", async () => {
    const onClose = jest.fn()
    renderDialog(jest.fn(), onClose)
    await screen.findByRole("row", { name: /Zeta Saver/ })
    const input = within(rowFor("Zeta Saver", "Core")).getByLabelText(
      /New balance/i,
    )
    await retype(input, "120")

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(screen.getByText("Discard 1 unsaved change(s)?")).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }))
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument()
    expect(
      within(rowFor("Zeta Saver", "Core")).getByLabelText(/New balance/i),
    ).toHaveValue("120")

    await userEvent.click(screen.getByRole("button", { name: "Close dialog" }))
    expect(screen.getByText(/unsaved change/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }))

    await userEvent.keyboard("{Escape}")
    expect(screen.getByText(/unsaved change/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole("button", { name: "Discard" }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("posts only the portfolios that failed when Apply is retried", async () => {
    const saved = { ...positions }
    // The backend: Core saves and moves its balance; Kids fails the first time.
    let kidsFails = true
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/trns" && init?.method === "POST") {
        const { portfolioId } = JSON.parse(String(init.body))
        if (portfolioId === "pf-kids" && kidsFails) {
          kidsFails = false
          return Promise.resolve({
            ok: false,
            json: () => Promise.resolve({ message: "Kids rejected" }),
          })
        }
        if (portfolioId === "pf-core") {
          positions.alpha = [
            { portfolio: kids, position: null, balance: 20 },
            { portfolio: core, position: null, balance: 510 },
          ]
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      }
      const match = /\/api\/assets\/([^/]+)\/positions/.exec(url)
      const body = match ? { data: positions[match[1]] } : { data: [] }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
    })
    try {
      renderDialog()
      await screen.findByRole("row", { name: /Zeta Saver/ })
      await retype(
        within(rowFor("Alpha Cheque", "Core")).getByLabelText(/New balance/i),
        "510",
      )
      await retype(
        within(rowFor("Alpha Cheque", "Kids")).getByLabelText(/New balance/i),
        "25",
      )
      await userEvent.click(screen.getByRole("button", { name: /Apply \(2\)/ }))
      expect(
        await screen.findByText(
          "Failed to set balances in Kids: Kids rejected",
        ),
      ).toBeInTheDocument()

      await userEvent.click(
        await screen.findByRole("button", { name: /Apply \(1\)/ }),
      )
      await waitFor(() => expect(postedTrns()).toHaveLength(3))
      expect(postedTrns().map((r) => r.portfolioId)).toEqual([
        "pf-core",
        "pf-kids",
        "pf-kids",
      ])
    } finally {
      Object.assign(positions, saved)
    }
  })
})
