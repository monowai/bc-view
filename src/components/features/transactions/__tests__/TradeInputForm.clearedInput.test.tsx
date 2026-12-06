import React from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import TradeInputForm from "../TradeInputForm"
import { makePortfolio, makeTrn, USD } from "@test-fixtures/beancounter"
import { PRICE_REQUIRED, QUANTITY_REQUIRED } from "@lib/trns/tradeFormConfig"

// A number typed and then deleted must not be saved as the last digit the
// field reported while it was being cleared.

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => {
    const empty = { data: undefined, error: undefined, isLoading: false }
    if (!key) return empty
    if (key.includes("currencies"))
      return {
        data: { data: [{ code: "USD" }] },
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

const mockFetch = jest.fn()

const editBuy = (): void => {
  render(
    <TradeInputForm
      portfolio={portfolio}
      modalOpen={true}
      setModalOpen={jest.fn()}
      editMode={{
        transaction: makeTrn({ trnType: "BUY", portfolio }),
        onClose: jest.fn(),
        onDelete: jest.fn(),
      }}
    />,
  )
}

const inputLabelled = (label: string): HTMLInputElement =>
  screen
    .getByText(label)
    .parentElement!.querySelector("input") as HTMLInputElement

// Type a value one digit at a time, then delete it back to empty.
const typeThenClear = (input: HTMLInputElement, value: string): void => {
  fireEvent.focus(input)
  for (let i = 1; i <= value.length; i++) {
    fireEvent.change(input, { target: { value: value.slice(0, i) } })
  }
  for (let i = value.length - 1; i >= 0; i--) {
    fireEvent.change(input, { target: { value: value.slice(0, i) } })
  }
  fireEvent.blur(input)
}

const save = (): void => {
  fireEvent.click(screen.getByRole("button", { name: "Save" }))
}

const sentBody = async (): Promise<Record<string, number>> => {
  await waitFor(() => expect(mockFetch).toHaveBeenCalled())
  const [, init] = mockFetch.mock.calls[0]
  return JSON.parse(init.body)
}

describe("TradeInputForm — a cleared amount", () => {
  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({}) })
    global.fetch = mockFetch
  })

  test("a cleared quantity blocks the save instead of sending its first digit", async () => {
    editBuy()

    typeThenClear(
      document.getElementById("trade-quantity") as HTMLInputElement,
      "35",
    )
    save()

    expect(await screen.findByText(QUANTITY_REQUIRED)).toBeVisible()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("a cleared price blocks the save instead of sending 0", async () => {
    editBuy()

    typeThenClear(inputLabelled("Price"), "72")
    save()

    expect(await screen.findByText(PRICE_REQUIRED)).toBeVisible()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("cleared fees are sent as 0, not their first digit", async () => {
    editBuy()

    typeThenClear(inputLabelled("Fees"), "93")
    save()

    const body = await sentBody()
    expect(body.fees).toBe(0)
  })
})
