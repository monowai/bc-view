import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import TradeInputForm from "../TradeInputForm"
import { makePortfolio, USD } from "@test-fixtures/beancounter"
import { QuickSellData } from "types/beancounter"

// Position adjustments and income or expense record what has already
// happened, so they open Settled; buys and sells open Proposed.

jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({ data: { data: [] }, error: undefined, isLoading: false }),
  mutate: jest.fn(),
}))

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: null,
    isLoading: false,
    refetch: jest.fn(),
  }),
}))

const renderWith = (type: QuickSellData["type"]): void => {
  render(
    <TradeInputForm
      portfolio={makePortfolio({
        marketValue: 10000,
        currency: USD,
        base: USD,
      })}
      modalOpen={true}
      setModalOpen={jest.fn()}
      initialValues={{
        asset: "FUND",
        market: "PRIVATE",
        currency: "NZD",
        quantity: 0,
        price: 0,
        type,
      }}
    />,
  )
}

describe("TradeInputForm — default status", () => {
  test("an expense opens Settled", () => {
    renderWith("EXPENSE")
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
  })

  test("a buy opens Proposed", () => {
    renderWith("BUY")
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false")
  })
})
