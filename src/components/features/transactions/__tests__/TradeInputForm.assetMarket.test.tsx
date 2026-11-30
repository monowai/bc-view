import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import TradeInputForm from "../TradeInputForm"
import { makePortfolio, USD } from "@test-fixtures/beancounter"

// Asset search can return a listing on another market than the one selected.
// Picking it must move the Market field to the asset's market, or the trade is
// submitted against the wrong market and rejected downstream.

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => {
    if (!key) return { data: undefined, error: undefined, isLoading: false }
    if (key.includes("brokers"))
      return { data: { data: [] }, error: undefined, isLoading: false }
    if (key.includes("markets"))
      return {
        data: {
          data: [
            { code: "US", name: "US Market", currency: { code: "USD" } },
            { code: "LSE", name: "London", currency: { code: "GBP" } },
          ],
        },
        error: undefined,
        isLoading: false,
      }
    if (key.includes("currencies"))
      return {
        data: { data: [{ code: "USD" }, { code: "GBP" }] },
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
  default: ({
    onSelect,
    market,
  }: {
    onSelect: (o: Record<string, string>) => void
    market: string
  }) => (
    <>
      <span data-testid="search-market">{market}</span>
      <button
        type="button"
        onClick={() =>
          onSelect({
            value: "XDEW",
            symbol: "XDEW",
            label: "XDEW",
            market: "LSE",
            currency: "GBP",
          })
        }
      >
        pick LSE asset
      </button>
      <button
        type="button"
        onClick={() =>
          onSelect({
            value: "ZZZ",
            symbol: "ZZZ",
            label: "ZZZ",
            market: "NOWHERE",
            currency: "USD",
          })
        }
      >
        pick unknown-market asset
      </button>
    </>
  ),
}))

const portfolio = makePortfolio({
  marketValue: 10000,
  currency: USD,
  base: USD,
})

const renderForm = (): void => {
  render(
    <TradeInputForm
      portfolio={portfolio}
      modalOpen={true}
      setModalOpen={jest.fn()}
    />,
  )
}

describe("TradeInputForm — market follows the selected asset", () => {
  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      }),
    ) as unknown as typeof fetch
  })

  afterEach(() => {
    // @ts-expect-error — restore the jsdom default
    delete global.fetch
  })

  test("moves the market to the asset's market when it differs", async () => {
    renderForm()
    expect(screen.getByDisplayValue("US Market")).toBeInTheDocument()

    await userEvent.click(screen.getByText("pick LSE asset"))

    await waitFor(() =>
      expect(screen.getByDisplayValue("London")).toBeInTheDocument(),
    )
    expect(screen.getByTestId("search-market")).toHaveTextContent("LSE")
  })

  test("keeps the selected market when the asset's market is not listed", async () => {
    renderForm()

    await userEvent.click(screen.getByText("pick unknown-market asset"))

    expect(screen.getByTestId("search-market")).toHaveTextContent("US")
  })
})
