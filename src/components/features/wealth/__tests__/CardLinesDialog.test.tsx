import React from "react"
import { render, screen, within } from "@testing-library/react"
import { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import CardLinesDialog from "../CardLinesDialog"

const money = (n: number): string => `SGD ${n}`

const renderDialog = (spent?: { typed: number; actual: number }): void => {
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve({
          total: 33,
          data: [
            {
              lastFour: "1111",
              date: "2026-11-02",
              description: "CAFE",
              amount: 33,
            },
          ],
        }),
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
      name: "Travel on card, November 2026",
    })
    await within(dialog).findByText("CAFE")
    expect(
      within(dialog).getByRole("row", { name: /Card total/ }),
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
      within(dialog).getByRole("row", { name: /Card total/ }),
    ).toBeInTheDocument()
    expect(within(dialog).queryByText("Entered by hand")).toBeNull()
    expect(within(dialog).queryByText("Spent")).toBeNull()
  })
})
