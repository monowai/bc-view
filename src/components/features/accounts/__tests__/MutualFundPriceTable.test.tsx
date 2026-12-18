import React from "react"
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import MutualFundPriceTable from "../MutualFundPriceTable"
import { makeAsset } from "@test-fixtures/asset"

const sgd = { code: "SGD", name: "Dollar", symbol: "$" }
const fund = (id: string, name: string): ReturnType<typeof makeAsset> =>
  makeAsset({
    id,
    code: id.toUpperCase(),
    displayCode: id.toUpperCase(),
    name,
    assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
    market: { code: "PRIVATE", name: "Private", currency: sgd },
    priceSymbol: "SGD",
  })

// Unsorted on purpose: the table lists funds by name.
const funds = [fund("mf-z", "Zeta Bond"), fund("mf-a", "Alpha Equity")]

/** Replaces an input's prefilled value with [text]. */
const retype = async (input: HTMLElement, text: string): Promise<void> => {
  await userEvent.clear(input)
  await userEvent.type(input, text)
}

const fetchMock = jest.fn()

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string) => {
    const body =
      url === "/api/prices/bulk"
        ? {
            data: {
              "2026-12-04": [
                {
                  asset: { id: "mf-a" },
                  priceDate: "2026-11-30",
                  close: 2.441,
                },
              ],
            },
          }
        : { data: {} }
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const renderTable = (): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <MutualFundPriceTable
        funds={funds}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
      />
    </SWRConfig>,
  )
}

const bodyRows = (): HTMLElement[] => screen.getAllByRole("row").slice(1)

const writes = (): unknown[] =>
  fetchMock.mock.calls
    .filter(([url]) => url === "/api/prices/write")
    .map(([, init]) => JSON.parse(init.body))

describe("MutualFundPriceTable", () => {
  it("marks a fund that is no longer in use", async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <MutualFundPriceTable
          funds={[
            { ...fund("mf-z", "Zeta Bond"), skipValuation: true },
            fund("mf-a", "Alpha Equity"),
          ]}
          onEdit={jest.fn()}
          onDelete={jest.fn()}
        />
      </SWRConfig>,
    )
    const zeta = await screen.findByRole("row", { name: /Zeta Bond/ })
    expect(within(zeta).getByText("Not in use")).toBeInTheDocument()
    expect(screen.getAllByText("Not in use")).toHaveLength(1)
  })

  it("asks svc-data for every fund's stored price in one request", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    const bulkCalls = fetchMock.mock.calls.filter(
      ([url]) => url === "/api/prices/bulk",
    )
    expect(bulkCalls).toHaveLength(1)
    expect(JSON.parse(bulkCalls[0][1].body)).toEqual({
      dates: ["today"],
      assets: [{ assetId: "mf-z" }, { assetId: "mf-a" }],
    })
  })

  it("shows each fund's current price and its date, sorted by name", async () => {
    renderTable()
    await screen.findByText("2026-11-30")

    const [alpha, zeta] = bodyRows()
    expect(alpha).toHaveTextContent("Alpha Equity")
    expect(alpha).toHaveTextContent("2.441")
    expect(zeta).toHaveTextContent("Zeta Bond")
    expect(within(zeta).getAllByText("—")).toHaveLength(2)
  })

  it("saves only the funds given a new price, on the chosen date", async () => {
    renderTable()
    await screen.findByText("2026-11-30")

    const zeta = bodyRows()[1]
    await userEvent.type(within(zeta).getByLabelText(/New price/i), "1.102")
    fireEvent.change(within(zeta).getByLabelText(/Price date/i), {
      target: { value: "2026-11-28" },
    })
    await userEvent.click(
      screen.getByRole("button", { name: /Save prices \(1\)/ }),
    )

    await waitFor(() =>
      expect(writes()).toEqual([
        { assetId: "mf-z", date: "2026-11-28", closePrice: 1.102 },
      ]),
    )
  })

  it("shows the saved price as current once saved", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    const saved = {
      data: {
        "2026-12-04": [
          { asset: { id: "mf-a" }, priceDate: "2026-11-30", close: 2.441 },
          { asset: { id: "mf-z" }, priceDate: "2026-12-03", close: 1.102 },
        ],
      },
    }
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(url === "/api/prices/bulk" ? saved : {}),
      }),
    )

    const zeta = bodyRows()[1]
    await userEvent.type(within(zeta).getByLabelText(/New price/i), "1.102")
    await userEvent.click(
      screen.getByRole("button", { name: /Save prices \(1\)/ }),
    )

    expect(await within(zeta).findByText("2026-12-03")).toBeInTheDocument()
    expect(zeta).toHaveTextContent("1.102")
  })

  it("names the fund and the server's reason when a price fails to save", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url === "/api/prices/write"
          ? {
              ok: false,
              json: () => Promise.resolve({ message: "Price date in future" }),
            }
          : { ok: true, json: () => Promise.resolve({ data: {} }) },
      ),
    )

    await userEvent.type(
      within(bodyRows()[1]).getByLabelText(/New price/i),
      "1.102",
    )
    await userEvent.click(
      screen.getByRole("button", { name: /Save prices \(1\)/ }),
    )

    expect(
      await screen.findByText(
        "Failed to save the price for Zeta Bond: Price date in future",
      ),
    ).toBeInTheDocument()
  })

  it("forgets a price whose input is cleared", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    const input = within(bodyRows()[1]).getByLabelText(/New price/i)
    await userEvent.type(input, "12")
    await userEvent.clear(input)
    expect(screen.getByRole("button", { name: /Save prices/ })).toBeDisabled()
  })

  it("has nothing to save until a price is entered", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    expect(screen.getByRole("button", { name: /Save prices/ })).toBeDisabled()
  })

  it("prefills each new price with the fund's current price", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    const [alpha, zeta] = bodyRows()
    await waitFor(() =>
      expect(within(alpha).getByLabelText(/New price/i)).toHaveValue("2.441"),
    )
    expect(within(zeta).getByLabelText(/New price/i)).toHaveValue("")
  })

  it("counts only a new price as a change, never a new date alone", async () => {
    renderTable()
    await screen.findByText("2026-11-30")
    const alpha = bodyRows()[0]
    fireEvent.change(within(alpha).getByLabelText(/Price date/i), {
      target: { value: "2026-11-28" },
    })
    expect(screen.getByRole("button", { name: /Save prices/ })).toBeDisabled()

    const input = within(alpha).getByLabelText(/New price/i)
    await retype(input, "2.441")
    expect(screen.getByRole("button", { name: /Save prices/ })).toBeDisabled()

    await retype(input, "2.5")
    await userEvent.click(
      screen.getByRole("button", { name: /Save prices \(1\)/ }),
    )
    await waitFor(() =>
      expect(writes()).toEqual([
        { assetId: "mf-a", date: "2026-11-28", closePrice: 2.5 },
      ]),
    )
  })
})
