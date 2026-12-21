import React from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import TradeInputForm from "../TradeInputForm"
import { makePortfolio, makeTrn, USD } from "@test-fixtures/beancounter"

// A deactivated broker keeps its transactions and is not offered for a new
// trade.

const brokers = [
  { id: "ib", name: "IB", active: true, settlementAccounts: [] },
  { id: "scb", name: "SCB", settlementAccounts: [] },
  { id: "dbs", name: "DBS", active: false, settlementAccounts: [] },
]

// Markets arrive after the first render in the browser; a test may hold them back.
let marketsLoaded = true
// The portfolios the trade form may switch between.
let portfolioList: unknown[] = []

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => {
    const empty = { data: undefined, error: undefined, isLoading: false }
    if (!key) return empty
    if (key.includes("/api/brokers"))
      return { data: { data: brokers }, error: undefined, isLoading: false }
    if (key.includes("currencies"))
      return {
        data: { data: [{ code: "USD" }] },
        error: undefined,
        isLoading: false,
      }
    if (key === "/api/portfolios")
      return {
        data: { data: portfolioList },
        error: undefined,
        isLoading: false,
      }
    if (key.includes("markets") && !marketsLoaded) return empty
    if (key.includes("markets"))
      return {
        data: {
          data: [{ code: "NASDAQ", name: "NASDAQ", currency: { code: "USD" } }],
        },
        error: undefined,
        isLoading: false,
      }
    return { data: { data: [] }, error: undefined, isLoading: false }
  },
  mutate: jest.fn(),
}))

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: { id: "u1" },
    isLoading: false,
    refetch: jest.fn(),
  }),
}))

jest.mock("@components/features/assets/AssetSearch", () => ({
  __esModule: true,
  default: () => <input aria-label="Asset" readOnly />,
}))

const portfolio = makePortfolio({
  marketValue: 10000,
  currency: USD,
  base: USD,
})

describe("TradeInputForm: brokers offered", () => {
  afterEach(() => {
    marketsLoaded = true
    portfolioList = []
  })

  test("a new trade is offered the active brokers only", () => {
    render(
      <TradeInputForm
        portfolio={portfolio}
        modalOpen={true}
        setModalOpen={jest.fn()}
        initialValues={
          {
            asset: "AAPL",
            market: "NASDAQ",
            quantity: 10,
            price: 100,
            currency: "USD",
            type: "BUY",
          } as never
        }
      />,
    )

    const brokerSelect = screen
      .getByText("-- No account --")
      .closest("select") as HTMLSelectElement
    const offered = within(brokerSelect)
      .getAllByRole("option")
      .map((option) => option.textContent)

    expect(offered).toEqual(["-- No account --", "IB", "SCB"])
  })

  const aBuy = {
    asset: "AAPL",
    market: "NASDAQ",
    quantity: 10,
    price: 100,
    currency: "USD",
    type: "BUY",
  } as never

  const brokerSelect = (): HTMLSelectElement =>
    screen.getByText("-- No account --").closest("select") as HTMLSelectElement

  test("a new trade starts at the portfolio's default brokerage account", () => {
    render(
      <TradeInputForm
        portfolio={{ ...portfolio, defaultBrokerId: "scb" }}
        modalOpen={true}
        setModalOpen={jest.fn()}
        initialValues={aBuy}
      />,
    )

    expect(brokerSelect()).toHaveValue("scb")
  })

  test("a new trade keeps its default brokerage account once markets arrive", () => {
    marketsLoaded = false
    const withDefault = { ...portfolio, defaultBrokerId: "scb" }
    const { rerender } = render(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={true}
        setModalOpen={jest.fn()}
      />,
    )

    marketsLoaded = true
    rerender(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={true}
        setModalOpen={jest.fn()}
      />,
    )

    expect(brokerSelect()).toHaveValue("scb")
  })

  test("the user can change the default brokerage account", () => {
    render(
      <TradeInputForm
        portfolio={{ ...portfolio, defaultBrokerId: "scb" }}
        modalOpen={true}
        setModalOpen={jest.fn()}
        initialValues={aBuy}
      />,
    )

    fireEvent.change(brokerSelect(), { target: { value: "ib" } })
    expect(brokerSelect()).toHaveValue("ib")
    fireEvent.change(brokerSelect(), { target: { value: "" } })
    expect(brokerSelect()).toHaveValue("")
  })

  test("reopening a new trade after choosing no account starts at the default again", () => {
    const withDefault = { ...portfolio, defaultBrokerId: "scb" }
    const { rerender } = render(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={true}
        setModalOpen={jest.fn()}
      />,
    )
    fireEvent.change(brokerSelect(), { target: { value: "" } })
    expect(brokerSelect()).toHaveValue("")

    rerender(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={false}
        setModalOpen={jest.fn()}
      />,
    )
    rerender(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={true}
        setModalOpen={jest.fn()}
      />,
    )

    expect(brokerSelect()).toHaveValue("scb")
  })

  const opened = makePortfolio({
    id: "p1",
    code: "ONE",
    currency: USD,
    base: USD,
    defaultBrokerId: "scb",
  } as never)
  const other = makePortfolio({
    id: "p2",
    code: "TWO",
    currency: USD,
    base: USD,
    defaultBrokerId: "ib",
  } as never)

  const switchPortfolio = (id: string): void => {
    fireEvent.change(screen.getByRole("combobox", { name: "Portfolio" }), {
      target: { value: id },
    })
  }

  test("switching portfolio starts at the new portfolio's default brokerage account", () => {
    portfolioList = [opened, other]
    render(
      <TradeInputForm
        portfolio={opened}
        modalOpen={true}
        setModalOpen={jest.fn()}
        initialValues={aBuy}
      />,
    )
    expect(brokerSelect()).toHaveValue("scb")

    switchPortfolio("p2")

    expect(brokerSelect()).toHaveValue("ib")
  })

  test("switching portfolio keeps a brokerage account the user chose", () => {
    portfolioList = [opened, { ...other, defaultBrokerId: undefined }]
    render(
      <TradeInputForm
        portfolio={opened}
        modalOpen={true}
        setModalOpen={jest.fn()}
        initialValues={aBuy}
      />,
    )
    fireEvent.change(brokerSelect(), { target: { value: "ib" } })

    switchPortfolio("p2")

    expect(brokerSelect()).toHaveValue("ib")
  })

  test("a deactivated default brokerage account is not chosen", () => {
    render(
      <TradeInputForm
        portfolio={{ ...portfolio, defaultBrokerId: "dbs" }}
        modalOpen={true}
        setModalOpen={jest.fn()}
        initialValues={aBuy}
      />,
    )

    expect(brokerSelect()).toHaveValue("")
  })

  test("editing a trade keeps its own brokerage account", () => {
    const withDefault = { ...portfolio, defaultBrokerId: "scb" }
    render(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={true}
        setModalOpen={jest.fn()}
        editMode={{
          transaction: makeTrn({
            portfolio: withDefault,
            broker: { id: "ib", name: "IB" },
          } as never),
          onClose: jest.fn(),
          onDelete: jest.fn(),
        }}
      />,
    )

    expect(brokerSelect()).toHaveValue("ib")
  })

  test("editing a trade with no brokerage account leaves it without one", () => {
    const withDefault = { ...portfolio, defaultBrokerId: "scb" }
    render(
      <TradeInputForm
        portfolio={withDefault}
        modalOpen={true}
        setModalOpen={jest.fn()}
        editMode={{
          transaction: makeTrn({ portfolio: withDefault }),
          onClose: jest.fn(),
          onDelete: jest.fn(),
        }}
      />,
    )

    expect(brokerSelect()).toHaveValue("")
  })
})
