import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSWR from "swr"
import { deleteTrn, unsettleTrn } from "@utils/api/client/trns"
import Trades from "@pages/trns/trades/[...trades]"

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  query: { trades: ["edit", "p1", "t1"] } as Record<string, unknown>,
  isReady: true,
}

jest.mock("next/router", () => ({ useRouter: () => mockRouter }))
jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn(),
}))
jest.mock("@auth0/nextjs-auth0/client", () => ({
  withPageAuthRequired: (Component: React.ComponentType) => Component,
}))
jest.mock("@utils/api/client/trns", () => ({
  ...jest.requireActual("@utils/api/client/trns"),
  deleteTrn: jest.fn(),
  unsettleTrn: jest.fn(),
}))
jest.mock("@components/features/transactions/TradeInputForm", () => ({
  __esModule: true,
  default: ({
    editMode,
  }: {
    editMode: { onDelete: () => void; onUnsettle: () => void }
  }) => (
    <>
      <button onClick={editMode.onUnsettle}>unsettle it</button>
      <button onClick={editMode.onDelete}>delete it</button>
    </>
  ),
}))

const doubt = "Trade t1 may already have cash legs; no cash was changed"

const click = async (name: string): Promise<void> => {
  fireEvent.click(screen.getByRole("button", { name }))
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** What each write answers with. */
const answer = (warnings: string[]): void => {
  const response = { ok: true, json: () => Promise.resolve({ warnings }) }
  ;(deleteTrn as jest.Mock).mockResolvedValue(response)
  ;(unsettleTrn as jest.Mock).mockResolvedValue(response)
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(useSWR as jest.Mock).mockReturnValue({
    data: {
      data: [
        {
          id: "t1",
          trnType: "BUY",
          status: "SETTLED",
          tradeDate: "2026-11-20",
          portfolio: { id: "p1", code: "USD" },
          asset: { id: "a1", code: "AAA", market: { code: "NYSE" } },
        },
      ],
    },
    isLoading: false,
    error: undefined,
    mutate: jest.fn(),
  })
})

describe("a trade edit that leaves its cash in doubt", () => {
  const writes: [string, string[]][] = [
    ["unsettle", ["unsettle it"]],
    ["delete", ["delete it", "Delete"]],
  ]

  it.each(writes)("stays open after an %s to say so", async (_n, clicks) => {
    answer([doubt])
    render(<Trades />)
    for (const name of clicks) await click(name)

    expect(screen.getByRole("status")).toHaveTextContent(doubt)
    expect(mockRouter.back).not.toHaveBeenCalled()

    await click("Close")
    expect(mockRouter.back).toHaveBeenCalledTimes(1)
  })

  it.each(writes)("goes back at once after a plain %s", async (_n, clicks) => {
    answer([])
    render(<Trades />)
    for (const name of clicks) await click(name)

    expect(mockRouter.back).toHaveBeenCalledTimes(1)
  })
})
