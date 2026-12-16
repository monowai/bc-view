import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import SpendLogDialog from "../SpendLogDialog"
import { isHoldingsKey, isNetWorthKey } from "@utils/api/client/holdings"
import { isSpendKey } from "@utils/api/client/independence"

const mockMutate = jest.fn()

let log: Record<string, unknown>

jest.mock("../useSpendLog", () => ({
  useSpendLog: () => log,
}))
jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  useSWRConfig: () => ({ mutate: mockMutate }),
}))
jest.mock("../SpendDialog", () => ({
  __esModule: true,
  default: ({
    onSaved,
    initialTab,
    initialStatement,
  }: {
    onSaved: () => void
    initialTab?: string
    initialStatement?: { id: string }
  }) => (
    <button
      onClick={onSaved}
      data-tab={initialTab}
      data-statement={initialStatement?.id}
    >
      spend form
    </button>
  ),
}))

describe("SpendLogDialog", () => {
  beforeEach(() => {
    log = {
      isLoading: false,
      spendUnavailable: false,
      sheets: [],
      accounts: [],
      currency: "SGD",
      historyMonths: [],
    }
  })

  it("opens the form once the spend log has loaded", () => {
    render(<SpendLogDialog onClose={jest.fn()} />)
    expect(screen.getByText("spend form")).toBeInTheDocument()
  })

  it("opens the form on the view it was asked for", () => {
    render(<SpendLogDialog onClose={jest.fn()} initialTab="statement" />)
    expect(screen.getByText("spend form")).toHaveAttribute(
      "data-tab",
      "statement",
    )
  })

  it("opens the form on the statement it was asked for", () => {
    render(
      <SpendLogDialog
        onClose={jest.fn()}
        initialTab="statement"
        initialStatement={{ id: "st-1", kind: "CARD" }}
      />,
    )
    expect(screen.getByText("spend form")).toHaveAttribute(
      "data-statement",
      "st-1",
    )
  })

  it("refreshes every view of the spend log after a save: the sheets, the month and the history", () => {
    mockMutate.mockClear()
    render(<SpendLogDialog onClose={jest.fn()} />)
    fireEvent.click(screen.getByText("spend form"))
    expect(mockMutate).toHaveBeenCalledWith(isSpendKey)
  })

  it("refreshes holdings and net worth after a save, which can post a bank withdrawal", () => {
    mockMutate.mockClear()
    render(<SpendLogDialog onClose={jest.fn()} />)
    fireEvent.click(screen.getByText("spend form"))
    expect(mockMutate).toHaveBeenCalledWith(isHoldingsKey)
    expect(mockMutate).toHaveBeenCalledWith(isNetWorthKey)
  })

  it("stays open after a save, so the month can be checked or changed again", () => {
    const onClose = jest.fn()
    render(<SpendLogDialog onClose={onClose} />)
    fireEvent.click(screen.getByText("spend form"))
    expect(onClose).not.toHaveBeenCalled()
  })

  it("offers no form when the spend log failed to load, as its accounts are unknown", () => {
    log.spendUnavailable = true
    render(<SpendLogDialog onClose={jest.fn()} />)
    expect(screen.queryByText("spend form")).not.toBeInTheDocument()
    expect(
      screen.getByText("Could not load your spend. Try again later."),
    ).toBeInTheDocument()
  })
})
