import React from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import type { CardSpendLines } from "types/independence"
import CardLinesDialog from "../CardLinesDialog"

const money = (n: number): string => `SGD ${n}`

const cafe = {
  lastFour: "1111",
  date: "2026-11-02",
  description: "CAFE",
  amount: 33,
}
const renderDialog = (
  spent?: { typed: number; actual: number },
  lines: CardSpendLines = { total: 33, data: [cafe] },
): void => {
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(lines),
    }),
  ) as jest.Mock
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <CardLinesDialog
        month="2026-11"
        category={{ categoryLabelId: "travel", categoryName: "Travel" }}
        money={money}
        spent={spent}
        onClose={jest.fn()}
      />
    </SWRConfig>,
  )
}

describe("CardLinesDialog", () => {
  it("reconciles to the spent figure with the entered-by-hand amount", async () => {
    renderDialog({ typed: 17, actual: 50 })
    const dialog = await screen.findByRole("dialog", {
      name: "Travel on statements, November 2026",
    })
    await within(dialog).findByText("CAFE")
    expect(
      within(dialog).getByRole("row", { name: /Statement total/ }),
    ).toHaveTextContent("SGD 33")
    expect(
      within(dialog).getByRole("row", { name: /Entered by hand/ }),
    ).toHaveTextContent("SGD 17")
    expect(
      within(dialog).getByRole("row", { name: /Spent/ }),
    ).toHaveTextContent("SGD 50")
  })

  it("shows only the card total when no spent figure is given", async () => {
    renderDialog()
    const dialog = await screen.findByRole("dialog")
    await within(dialog).findByText("CAFE")
    expect(
      within(dialog).getByRole("row", { name: /Statement total/ }),
    ).toBeInTheDocument()
    expect(within(dialog).queryByText("Entered by hand")).toBeNull()
    expect(within(dialog).queryByText("Spent")).toBeNull()
  })

  describe("with the account of each line", () => {
    const onCard = { ...cafe, kind: "CARD" as const, issuer: "DBS" }
    const market = {
      lastFour: "2222",
      date: "2026-11-01",
      description: "MARKET",
      amount: 50,
      kind: "BANK" as const,
      issuer: "UOB",
    }
    const kept = { ...cafe, lastFour: null, description: "KEPT", amount: 5 }
    const lines: CardSpendLines = {
      total: 88,
      data: [market, onCard, kept],
      accounts: [
        {
          kind: "BANK",
          issuer: "UOB",
          lastFour: "2222",
          total: 50,
          data: [market],
        },
        {
          kind: "CARD",
          issuer: "DBS",
          lastFour: "1111",
          total: 33,
          data: [onCard],
        },
        { kind: null, issuer: null, lastFour: null, total: 5, data: [kept] },
      ],
    }
    const rows = (): Array<string | null> =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((r) => r.textContent)

    it("lists by date at first, naming each line's card or bank account", async () => {
      renderDialog(undefined, lines)
      expect(
        await screen.findByRole("tab", { name: "By date" }),
      ).toHaveAttribute("aria-selected", "true")
      expect(rows()).toEqual([
        expect.stringMatching(/MARKETUOB · account 2222SGD 50$/),
        expect.stringMatching(/CAFEDBS · card 1111SGD 33$/),
        expect.stringMatching(/KEPTSGD 5$/),
        "Statement totalSGD 88",
      ])
    })

    it("lists by account when asked, each with its own total over its lines", async () => {
      renderDialog(undefined, lines)
      fireEvent.click(await screen.findByRole("tab", { name: "By account" }))
      expect(rows()).toEqual([
        "Bank statementUOB · account 2222SGD 50",
        expect.stringMatching(/MARKETSGD 50$/),
        "Card statementDBS · card 1111SGD 33",
        expect.stringMatching(/CAFESGD 33$/),
        "Account not knownSGD 5",
        expect.stringMatching(/KEPTSGD 5$/),
        "Statement totalSGD 88",
      ])
    })
  })

  it("offers no choice when svc-retire does not send the accounts", async () => {
    renderDialog()
    await screen.findByText("ending 1111")
    expect(screen.queryByRole("tab")).toBeNull()
  })
})
