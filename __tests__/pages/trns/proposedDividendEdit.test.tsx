import React from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"

jest.mock("next/router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    query: {},
    isReady: true,
  }),
}))

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn(),
}))

jest.mock("@auth0/nextjs-auth0/client", () => ({
  useUser: () => ({
    user: { email: "test@example.com", sub: "auth0|test" },
    error: null,
    isLoading: false,
  }),
  // Tag the wrapped component so the test can assert the page is auth-gated
  withPageAuthRequired: (Component: React.ComponentType) =>
    Object.assign(Component, { __authRequired: true }),
}))

import useSWR from "swr"
import ProposedTransactions from "@pages/trns/proposed"
import { DIVIDEND_AMOUNT_REQUIRED } from "@lib/trns/tradeFormConfig"

// A proposed dividend is net of its withholding tax. Editing it on the review
// page must keep that tax, and must not save a dividend worth nothing.

const dividend = {
  id: "d1",
  trnType: "DIVI",
  status: "PROPOSED",
  quantity: 100,
  price: 0.5,
  fees: 0,
  tax: 7.5,
  tradeAmount: 42.5,
  tradeDate: "2026-07-08",
  tradeCurrency: { code: "USD" },
  portfolio: { id: "p1", code: "PF1", name: "Portfolio 1" },
  asset: {
    id: "asset-AAA",
    code: "AAA",
    displayCode: "AAA",
    name: "AAA Inc",
    market: { code: "NYSE" },
  },
}

const proposedData = { data: [dividend] }

const mockFetch = jest.fn()

const editPriceAndSave = async (price: string): Promise<void> => {
  render(<ProposedTransactions />)
  await waitFor(() => expect(screen.getByText("AAA")).toBeInTheDocument())
  fireEvent.change(screen.getByDisplayValue("0.5"), {
    target: { value: price },
  })
  fireEvent.click(screen.getByRole("button", { name: "Save" }))
}

describe("Proposed page: editing a dividend", () => {
  beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: jest.fn().mockReturnValue({ matches: true }),
    })
  })

  beforeEach(() => {
    sessionStorage.clear()
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({}) })
    global.fetch = mockFetch
    ;(useSWR as jest.Mock).mockImplementation((key: string | null) => {
      if (typeof key === "string" && key.startsWith("/api/trns/proposed")) {
        return {
          data: proposedData,
          error: undefined,
          mutate: jest.fn(),
        }
      }
      return { data: undefined, error: undefined, mutate: jest.fn() }
    })
  })

  it("keeps the withholding tax and saves the amount net of it", async () => {
    await editPriceAndSave("0.6")

    await waitFor(() => expect(mockFetch).toHaveBeenCalled())
    const patch = mockFetch.mock.calls.find(([url]) =>
      String(url).includes("/patch/"),
    )
    const body = JSON.parse(patch![1].body)
    expect(body.tax).toBe(7.5)
    expect(body.tradeAmount).toBeCloseTo(52.5)
  })

  it("refuses to save a dividend worth nothing", async () => {
    await editPriceAndSave("0")

    expect(await screen.findByText(DIVIDEND_AMOUNT_REQUIRED)).toBeVisible()
    expect(
      mockFetch.mock.calls.some(([url]) => String(url).includes("/patch/")),
    ).toBe(false)
  })
})
