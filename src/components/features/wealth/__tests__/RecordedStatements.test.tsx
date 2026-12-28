import React from "react"
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { SWRConfig } from "swr"
import type { RecordedStatement } from "types/independence"
import RecordedStatements from "../RecordedStatements"

const statement = (
  more: Partial<RecordedStatement> = {},
): RecordedStatement => ({
  id: "s1",
  kind: "CARD",
  issuer: "Example Bank",
  statementDate: "2026-11-15",
  currency: "SGD",
  createdAt: "2026-12-01T00:00:00Z",
  lines: 12,
  total: 1234.5,
  months: ["2026-10", "2026-11"],
  unconfirmed: 0,
  counted: true,
  manualTaken: 0,
  ...more,
})

let listed: RecordedStatement[]
let deleteResponse: () => Promise<unknown>

const ok = (body: unknown): Promise<unknown> =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  })

beforeEach(() => {
  listed = [statement()]
  deleteResponse = () => ok({ lines: 12, months: ["2026-10", "2026-11"] })
  global.fetch = jest
    .fn()
    .mockImplementation((url: string, init?: RequestInit) => {
      if (
        url.startsWith("/api/independence/spend/statements/s1") &&
        init?.method === "DELETE"
      ) {
        listed = []
        return deleteResponse()
      }
      if (url === "/api/independence/spend/statements")
        return ok({ data: listed })
      return ok({ data: [] })
    }) as jest.Mock
})

const onContinue = jest.fn()

const renderList = (): void => {
  onContinue.mockReset()
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <RecordedStatements onContinue={onContinue} />
    </SWRConfig>,
  )
}

const deleteCalls = (): unknown[] =>
  (global.fetch as jest.Mock).mock.calls.filter(
    ([, init]) => init?.method === "DELETE",
  )

describe("RecordedStatements", () => {
  it("lists each statement recorded with its lines, counted total and months", async () => {
    renderList()

    const row = await screen.findByRole("listitem")
    expect(row).toHaveTextContent("Example Bank")
    expect(row).toHaveTextContent("12 lines")
    expect(row).toHaveTextContent("SGD 1,234.50")
    expect(row).toHaveTextContent("October 2026")
    expect(row).toHaveTextContent("November 2026")
  })

  it("says a statement with lines left to confirm is not counted, in place of a total", async () => {
    listed = [statement({ total: 0, unconfirmed: 5, counted: false })]
    renderList()

    const row = await screen.findByRole("listitem")
    expect(row).toHaveTextContent("7 of 12 lines confirmed · not counted yet")
    expect(row).not.toHaveTextContent("SGD")
  })

  it("marks only the statement holding unconfirmed spend, beside its name", async () => {
    listed = [
      statement({ id: "s2", issuer: "Counted Bank" }),
      statement({ total: 0, unconfirmed: 5, counted: false }),
    ]
    renderList()

    const [counted, waiting] = await screen.findAllByRole("listitem")
    expect(within(waiting).getByText("Unconfirmed spend")).toBeInTheDocument()
    expect(within(counted).queryByText("Unconfirmed spend")).toBeNull()
  })

  it("shows what is unbilled with its spend so far, and offers none of it to keep", async () => {
    listed = [statement({ unbilled: true, unconfirmed: 5, lastFour: "1111" })]
    renderList()

    const row = await screen.findByRole("listitem")
    expect(row).toHaveTextContent(/card ending 1111 · unbilled to/)
    expect(row).toHaveTextContent("SGD 1,234.50 so far")
    expect(within(row).queryByText("Unconfirmed spend")).toBeNull()

    fireEvent.click(within(row).getByRole("button", { name: /^Delete/ }))
    expect(
      screen.getByRole("button", { name: "Remove its spend" }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Keep spend in budget/)).toBeNull()
  })

  it("deletes a statement not yet counted, offering no spend to keep", async () => {
    listed = [statement({ total: 0, unconfirmed: 5, counted: false })]
    deleteResponse = () => ok({ lines: 0, months: [] })
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )

    const ask = screen.getByRole("group", { name: "Delete this statement?" })
    expect(ask).toHaveTextContent(
      "Its spend is not counted yet, so no total changes.",
    )
    expect(
      within(ask).queryByRole("button", { name: "Keep spend in budget" }),
    ).toBeNull()
    fireEvent.click(within(ask).getByRole("button", { name: "Delete" }))

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Deleted. No total changed.",
    )
  })

  it("says when no statement is recorded", async () => {
    listed = []
    renderList()

    expect(
      await screen.findByText(/No statements recorded yet/),
    ).toBeInTheDocument()
  })

  it("continues a statement's review by its id", async () => {
    renderList()
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Continue statement Example Bank · 2026-11-15",
      }),
    )

    expect(onContinue).toHaveBeenCalledWith("s1", "CARD")
  })

  it("marks each statement as a card or a bank statement", async () => {
    listed = [
      statement(),
      statement({ id: "s2", kind: "BANK", issuer: "Other Bank" }),
    ]
    renderList()

    const [card, bank] = await screen.findAllByRole("listitem")
    expect(within(card).getByTitle("Card statement")).toBeInTheDocument()
    expect(within(card).queryByTitle("Bank statement")).toBeNull()
    expect(within(bank).getByTitle("Bank statement")).toBeInTheDocument()
  })

  it("asks before deleting, saying manual spend and lines another statement holds stay", async () => {
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )

    const ask = screen.getByRole("group", { name: "Delete this statement?" })
    expect(ask).toHaveTextContent("Manual spend stays")
    expect(within(ask).queryByRole("checkbox")).toBeNull()
    expect(ask).toHaveTextContent(
      "except those another recorded statement also holds",
    )
    expect(deleteCalls()).toHaveLength(0)

    expect(
      within(ask).getByRole("button", { name: "Remove its spend" }),
    ).toBeInTheDocument()
    expect(
      within(ask).getByRole("button", { name: "Keep spend in budget" }),
    ).toBeInTheDocument()
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("group")).not.toBeInTheDocument()
    expect(deleteCalls()).toHaveLength(0)
  })

  it("deletes a statement once confirmed and says what came out", async () => {
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove its spend" }))

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Deleted: 12 lines taken out of October 2026, November 2026.",
    )
    expect(deleteCalls()).toEqual([
      ["/api/independence/spend/statements/s1", { method: "DELETE" }],
    ])
    await waitFor(() =>
      expect(
        screen.getByText(/No statements recorded yet/),
      ).toBeInTheDocument(),
    )
  })

  it("gives back the manual spend a deleted statement took, unless told not to", async () => {
    listed = [statement({ manualTaken: 250 })]
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )

    const giveBack = screen.getByRole("checkbox", {
      name: "Give back the SGD 250.00 of manual spend it took off",
    })
    expect(giveBack).toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: "Remove its spend" }))

    await screen.findByRole("status")
    expect(deleteCalls()).toEqual([
      [
        "/api/independence/spend/statements/s1?restoreManual=true",
        { method: "DELETE" },
      ],
    ])
  })

  it("says a deleted bank statement's cash stays, so gives no manual spend back unasked", async () => {
    listed = [statement({ kind: "BANK", lastFour: "0001", manualTaken: 250 })]
    renderList()
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Delete statement Example Bank · account ending 0001 · 2026-11-15",
      }),
    )

    expect(
      screen.getByText(/Transactions it settled or posted stay/),
    ).toBeVisible()
    expect(
      screen.getByRole("checkbox", { name: /Give back/ }),
    ).not.toBeChecked()
  })

  it("leaves the manual spend a deleted statement took when told to", async () => {
    listed = [statement({ manualTaken: 250 })]
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )

    fireEvent.click(screen.getByRole("checkbox", { name: /Give back/ }))
    fireEvent.click(screen.getByRole("button", { name: "Remove its spend" }))

    await screen.findByRole("status")
    expect(deleteCalls()).toEqual([
      ["/api/independence/spend/statements/s1", { method: "DELETE" }],
    ])
  })

  it("deletes a statement keeping its spend in the budget", async () => {
    deleteResponse = () => ok({ lines: 0, months: [] })
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Keep spend in budget" }),
    )

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Deleted. Its spend stays in the budget.",
    )
    expect(deleteCalls()).toEqual([
      [
        "/api/independence/spend/statements/s1?keepSpend=true",
        { method: "DELETE" },
      ],
    ])
  })

  it("says no total changed when no line came out of one", async () => {
    deleteResponse = () => ok({ lines: 0, months: [] })
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove its spend" }))

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Deleted. No total changed.",
    )
  })

  it("holds every other statement's actions while a delete is in flight", async () => {
    listed = [
      statement(),
      statement({
        id: "s2",
        issuer: "Other Bank",
        statementDate: "2026-10-15",
      }),
    ]
    deleteResponse = () => new Promise(() => undefined)
    renderList()
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Delete statement Example Bank · 2026-11-15",
      }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove its spend" }))

    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Delete statement Other Bank · 2026-10-15",
        }),
      ).toBeDisabled(),
    )
    expect(
      screen.getByRole("button", {
        name: "Continue statement Other Bank · 2026-10-15",
      }),
    ).toBeDisabled()
  })

  it("shows why a delete was refused", async () => {
    deleteResponse = () =>
      Promise.resolve({
        ok: false,
        status: 404,
        text: () =>
          Promise.resolve(
            JSON.stringify({ message: "Statement not found: s1" }),
          ),
      })
    renderList()
    fireEvent.click(
      await screen.findByRole("button", { name: /Delete statement/ }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove its spend" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Statement not found",
    )
  })
})
