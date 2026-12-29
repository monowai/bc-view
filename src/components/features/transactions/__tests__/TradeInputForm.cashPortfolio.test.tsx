import React from "react"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import TradeInputForm from "../TradeInputForm"
import {
  makeAsset,
  makeAssetPosition,
  makeAssetPositionsResponse,
  makePortfolio,
  makeTrn,
  NZD,
} from "@test-fixtures/beancounter"
import type {
  Asset,
  AssetPositionsResponse,
  Portfolio,
  Transaction,
} from "types/beancounter"

// An expense stays with the asset it is for. When the account that pays is held
// in another portfolio, the form asks for that portfolio, so the cash leaves it.

const account = (id: string, name: string): Asset =>
  makeAsset({
    id,
    code: name.toUpperCase(),
    name,
    market: { code: "PRIVATE", name: "PRIVATE", currency: NZD },
    assetCategory: { id: "ACCOUNT", name: "Account" },
    accountingType: {
      id: "bank-nzd",
      category: "ACCOUNT",
      currency: NZD,
      boardLot: 1,
      settlementDays: 0,
    },
  })

const bank = account("acct-bank", "Bank")
const other = account("acct-other", "Other")
const owner = { id: "me" } as Portfolio["owner"]
const pf = (id: string, rest: Partial<Portfolio> = {}): Portfolio =>
  makePortfolio({
    id,
    code: id,
    name: id,
    currency: NZD,
    base: NZD,
    owner,
    ...rest,
  })
const property = pf("PROPERTY")
const cash = pf("CASH")
const spare = pf("SPARE")
const theirs = pf("THEIRS", { owner: { id: "them" } as Portfolio["owner"] })

let holdings: AssetPositionsResponse | undefined
let brokers: { data: unknown[] }
let holdingsError: Error | undefined
let portfolios: { data: Portfolio[] }

const held = (...rows: [Portfolio, number][]): AssetPositionsResponse =>
  makeAssetPositionsResponse(
    rows.map(([portfolio, balance]) =>
      makeAssetPosition({ portfolio, balance }),
    ),
  )

// SWR keeps one object per answer, which effects and memos depend on.
const answers: Record<string, unknown> = {
  accounts: { data: { "acct-bank": bank, "acct-other": other } },
  currencies: { data: [{ code: "NZD" }] },
  markets: { data: [{ code: "NZX", name: "NZX", currency: { code: "NZD" } }] },
  none: { data: [] },
}
const answerFor = (key: string): unknown => {
  if (key.includes("/acct-bank/positions")) return holdings
  if (key.includes("category=ACCOUNT")) return answers.accounts
  if (key.includes("currencies")) return answers.currencies
  if (key.includes("markets")) return answers.markets
  if (key === "/api/portfolios") return portfolios
  if (key.includes("/brokers")) return brokers
  return answers.none
}

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => ({
    data: key ? answerFor(key) : undefined,
    error: key?.includes("/acct-bank/positions") ? holdingsError : undefined,
    isLoading: false,
  }),
  mutate: jest.fn(),
}))

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: { id: "u1" },
    isLoading: false,
    refetch: jest.fn(),
  }),
}))

const mockFetch = jest.fn()

const enterAmount = (value: string): void => {
  const amount = screen.getByLabelText(/^(Expense|Income) Amount$/)
  fireEvent.change(amount, { target: { value } })
  fireEvent.blur(amount)
}

const record = (
  portfolio: Portfolio = property,
  type: "EXPENSE" | "INCOME" = "EXPENSE",
): void => {
  render(
    <TradeInputForm
      portfolio={portfolio}
      modalOpen={true}
      setModalOpen={jest.fn()}
      initialValues={
        {
          asset: "APT",
          assetId: "asset-apt",
          market: "PRIVATE",
          quantity: 0,
          price: 0,
          currency: "NZD",
          type,
        } as never
      }
    />,
  )
  enterAmount("100")
  fireEvent.click(screen.getByRole("tab", { name: "Settlement" }))
}

const edit = (rest: Partial<Transaction>): void => {
  const transaction = makeTrn({
    trnType: "EXPENSE",
    portfolio: property,
    asset: {
      ...account("asset-apt", "Apt"),
      assetCategory: { id: "RE", name: "Real Estate" },
    },
    cashAsset: bank,
    quantity: 1,
    price: 100,
    tradeCurrency: NZD,
    tradeAmount: 100,
    cashCurrency: "NZD",
    cashAmount: -100,
    ...rest,
  })
  render(
    <TradeInputForm
      portfolio={property}
      modalOpen={true}
      setModalOpen={jest.fn()}
      editMode={{ transaction, onClose: jest.fn(), onDelete: jest.fn() }}
    />,
  )
  fireEvent.click(screen.getByRole("tab", { name: "Settlement" }))
}

const payFromBank = async (): Promise<void> => {
  const box = within(screen.getByTestId("settlement-account"))
  fireEvent.keyDown(box.getByRole("combobox"), { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: "Bank (NZD)" }))
}

const payer = (): HTMLElement => screen.getByLabelText("Paid from portfolio")
const options = (): (string | null)[] =>
  within(payer())
    .getAllByRole("option")
    .slice(1)
    .map((o) => o.getAttribute("value"))

const sent = async (button: string): Promise<Record<string, unknown>> => {
  fireEvent.click(screen.getByRole("button", { name: button }))
  await waitFor(() => expect(mockFetch).toHaveBeenCalled())
  const body = JSON.parse(mockFetch.mock.calls[0][1].body)
  return body.data?.[0] ?? body
}

describe("TradeInputForm — the portfolio that pays", () => {
  beforeEach(() => {
    holdings = held([cash, 5000])
    holdingsError = undefined
    brokers = { data: [] }
    portfolios = { data: [property, cash, spare, theirs] }
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [] }),
    })
    global.fetch = mockFetch
  })

  test("takes the one portfolio that holds the account without asking", async () => {
    record()
    expect(screen.queryByTestId("cash-portfolio")).not.toBeInTheDocument()

    await payFromBank()

    expect(screen.queryByLabelText("Paid from portfolio")).toBeNull()
    expect(
      screen.getByText("The expense stays in PROPERTY; the cash leaves CASH."),
    ).toBeVisible()
    expect((await sent("Submit")).cashPortfolioId).toBe("CASH")
  })

  test("suggests the portfolio with money, not one that is overdrawn or empty", async () => {
    holdings = held([property, -100], [spare, 0], [cash, 5000])
    record()
    await payFromBank()

    expect(payer()).toHaveValue("CASH")
    expect(options()).toEqual(["PROPERTY", "CASH"])
  })

  test("does not ask when the other portfolios that used the account are empty", async () => {
    holdings = held([property, 0], [spare, 0], [cash, 5000])
    record()
    await payFromBank()

    expect(screen.queryByLabelText("Paid from portfolio")).toBeNull()
    expect((await sent("Submit")).cashPortfolioId).toBe("CASH")
  })

  test("asks for an income which portfolio it is paid into", async () => {
    holdings = held([property, -100], [cash, 5000])
    record(property, "INCOME")
    await payFromBank()

    expect(screen.getByLabelText("Paid into portfolio")).toHaveValue("CASH")
    expect((await sent("Submit")).cashPortfolioId).toBe("CASH")
  })

  test("has the user choose when several portfolios hold the account", async () => {
    holdings = held([cash, 5000], [spare, 200])
    record()
    await payFromBank()
    expect(payer()).toHaveValue("")

    fireEvent.click(screen.getByRole("button", { name: "Submit" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Choose the portfolio whose cash this moves.",
    )
    expect(mockFetch).not.toHaveBeenCalled()

    fireEvent.change(payer(), { target: { value: "SPARE" } })
    expect((await sent("Submit")).cashPortfolioId).toBe("SPARE")
  })

  test("suggests the funding portfolio before one that holds the account", async () => {
    const funded = pf("PROPERTY", { cashPortfolioId: "SPARE" })
    portfolios = { data: [funded, cash, spare] }
    record(funded)
    await payFromBank()

    expect(payer()).toHaveValue("SPARE")
  })

  test("asks nothing when only this portfolio holds the account", async () => {
    holdings = held([property, 50])
    record()
    await payFromBank()

    expect(screen.queryByTestId("cash-portfolio")).not.toBeInTheDocument()
    expect((await sent("Submit")).cashPortfolioId).toBeUndefined()
  })

  test("cannot save before it is known who holds the account", async () => {
    holdings = undefined
    record()
    await payFromBank()

    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled()
  })

  test("does not save on Enter before it is known who holds the account", async () => {
    holdings = undefined
    record()
    await payFromBank()

    fireEvent.submit(document.getElementById("trade-form")!)
    await act(() => new Promise((done) => setTimeout(done, 0)))

    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("offers every portfolio of the owner when the lookup fails", async () => {
    holdings = undefined
    holdingsError = new Error("down")
    record()
    await payFromBank()

    expect(payer()).toHaveValue("")
    expect(options()).toEqual(["PROPERTY", "CASH", "SPARE"])
    expect(
      screen.getByText("Could not look up which portfolio holds this account."),
    ).toBeVisible()
  })

  test("shows where a saved expense takes its cash, and moves it when changed", async () => {
    holdings = held([property, -100], [cash, 5000])
    edit({})
    expect(payer()).toHaveValue("PROPERTY")
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()

    fireEvent.change(payer(), { target: { value: "CASH" } })

    expect((await sent("Save")).cashPortfolioId).toBe("CASH")
  })

  test("opens a saved expense on the account it has", () => {
    edit({})

    expect(
      within(screen.getByTestId("settlement-account")).getByText("Bank"),
    ).toBeVisible()
  })

  test("keeps the account of a saved expense when its broker settles in another", () => {
    const settlement = {
      id: "s1",
      currencyCode: "NZD",
      accountId: "acct-other",
    }
    const broker = {
      id: "b1",
      name: "Broker",
      settlementAccounts: [settlement],
    }
    brokers = { data: [broker] }
    edit({ broker: { id: "b1", name: "Broker" } })

    expect(
      within(screen.getByTestId("settlement-account")).getByText("Bank"),
    ).toBeVisible()
  })

  test("asks for a saved expense paid from here when the account is held elsewhere", () => {
    holdings = held([property, 0], [cash, 5000])
    edit({})

    expect(payer()).toHaveValue("PROPERTY")
  })

  test("sends no portfolio for a saved expense whose payer was not changed", async () => {
    edit({ cashPortfolioId: "SPARE" })
    expect(payer()).toHaveValue("SPARE")

    fireEvent.click(screen.getByRole("tab", { name: "Trade" }))
    enterAmount("120")

    expect(await sent("Save")).not.toHaveProperty("cashPortfolioId")
  })
})
