import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { mutate } from "swr"
import Trades from "@pages/trns/trades/[...trades]"

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  query: { trades: ["edit", "p1", "t1"] } as Record<string, unknown>,
  isReady: true,
}

jest.mock("next/router", () => ({ useRouter: () => mockRouter }))
jest.mock("@auth0/nextjs-auth0/client", () => ({
  withPageAuthRequired: (Component: React.ComponentType) => Component,
}))
jest.mock("@components/ui/DropZone", () => ({
  postData: jest.fn(() => Promise.resolve()),
}))

const cash = (code: string): object => ({
  id: code,
  code,
  displayCode: code,
  name: code,
  market: { code: "CASH" },
})

const exchange = {
  id: "t1",
  trnType: "FX_BUY",
  status: "SETTLED",
  tradeDate: "2026-02-03",
  quantity: 90,
  tradeAmount: 90,
  cashAmount: -100,
  fees: 0,
  tax: 0,
  comments: "swap",
  tradeCurrency: { code: "EUR" },
  cashCurrency: { code: "USD" },
  portfolio: { id: "p1", code: "PF1", currency: { code: "USD" } },
  asset: cash("EUR"),
  cashAsset: cash("USD"),
}

const answer = (status: number, body: object): object => ({
  ok: status < 400,
  status,
  statusText: "",
  headers: new Headers(),
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
})

/** A server that no longer has the exchange once it is deleted. */
const serve = (warnings: string[]): void => {
  let deleted = false
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    if (!url.includes("t1")) return Promise.resolve(answer(200, { data: {} }))
    if (init?.method === "DELETE") {
      deleted = true
      return Promise.resolve(answer(200, { warnings }))
    }
    return Promise.resolve(
      deleted ? answer(404, {}) : answer(200, { data: [exchange] }),
    )
  }) as unknown as typeof fetch
}

/** The page over the real SWR and its own cache, which is the one a save tells. */
const saveAnEdit = async (): Promise<void> => {
  render(<Trades />)
  fireEvent.change(await screen.findByLabelText("Comments"), {
    target: { value: "swap 2" },
  })
  fireEvent.click(screen.getByRole("button", { name: "Save" }))
}

beforeEach(async () => {
  jest.clearAllMocks()
  await mutate(() => true, undefined, { revalidate: false })
})

describe("an exchange saved from its page", () => {
  it("stays open to say what replacing it left in doubt", async () => {
    const doubt = "Trade t1 may already have cash legs; no cash was changed"
    serve([doubt])
    await saveAnEdit()

    expect(await screen.findByText(doubt)).toBeInTheDocument()
    expect(screen.queryByText("Error retrieving trades")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    expect(mockRouter.back).toHaveBeenCalledTimes(1)
  })

  it("goes back without reading the exchange it replaced", async () => {
    serve([])
    await saveAnEdit()

    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1))
    const reads = (global.fetch as jest.Mock).mock.calls.filter(
      ([url, init]) => url.includes("t1") && init?.method !== "DELETE",
    )
    expect(reads).toHaveLength(1)
  })
})
