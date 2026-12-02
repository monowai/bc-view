import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import TradeInputForm from "../TradeInputForm"
import { makePortfolio, USD } from "@test-fixtures/beancounter"

// A new trade opens on the user's preferred market. svc-data lists PRIVATE
// first with no currency of its own (it reads as USD), so a USD portfolio
// must never land on Private Assets.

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
            {
              code: "PRIVATE",
              name: "Private Assets",
              currency: { code: "USD" },
            },
            { code: "US", name: "US Market", currency: { code: "USD" } },
            { code: "ASX", name: "Australia", currency: { code: "AUD" } },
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

let mockPreferences: Record<string, string> | null = null

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: mockPreferences,
    isLoading: false,
    refetch: jest.fn(),
  }),
}))

const renderForm = (): void => {
  render(
    <TradeInputForm
      portfolio={makePortfolio({
        marketValue: 10000,
        currency: USD,
        base: USD,
      })}
      modalOpen={true}
      setModalOpen={jest.fn()}
    />,
  )
}

describe("TradeInputForm — default market", () => {
  test("opens on the user's preferred market", () => {
    mockPreferences = { id: "u1", defaultMarket: "ASX" }
    renderForm()
    expect(screen.getByDisplayValue("Australia")).toBeInTheDocument()
  })

  test("never opens on Private Assets for a USD portfolio", () => {
    mockPreferences = null
    renderForm()
    expect(screen.getByDisplayValue("US Market")).toBeInTheDocument()
  })
})
