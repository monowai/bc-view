import React from "react"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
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

  const chooseType = async (
    user: ReturnType<typeof userEvent.setup>,
    type: string,
  ): Promise<void> => {
    const input = within(screen.getByTestId("trade-type")).getByRole("combobox")
    await user.click(input)
    await user.type(input, `${type}{Enter}`)
  }

  test("a type change moves an untouched status to the new default", async () => {
    const user = userEvent.setup()
    renderWith("BUY")
    await chooseType(user, "EXPENSE")
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
  })

  test("a status set by hand survives a type change", async () => {
    const user = userEvent.setup()
    renderWith("BUY")
    await user.click(screen.getByRole("switch"))
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
    await chooseType(user, "SELL")
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
  })
})
