import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import type { LeftOut } from "types/beancounter"
import LeftOutNote from "@components/ui/LeftOutNote"

const leftOut = (
  name: string | null,
  reason: LeftOut["reason"] = "NO_PRICE",
): LeftOut => ({
  assetId: `id-${name}`,
  code: "CODE",
  name,
  reason,
})

describe("LeftOutNote", () => {
  it("shows nothing when the total is complete, or no list was sent", () => {
    const { container, rerender } = render(<LeftOutNote leftOut={[]} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<LeftOutNote leftOut={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("names what is missing, and why on hover", () => {
    render(<LeftOutNote leftOut={[leftOut("Acme")]} />)
    expect(screen.getByText("without Acme")).toHaveAttribute(
      "title",
      "Acme: no price",
    )
  })

  it("names up to three, by code where there is no name", () => {
    render(
      <LeftOutNote
        leftOut={[leftOut("Acme"), leftOut("Beta", "NO_RATE"), leftOut(null)]}
      />,
    )
    expect(screen.getByText("without Acme, Beta and CODE")).toHaveAttribute(
      "title",
      "Acme: no price, Beta: no exchange rate, CODE: no price",
    )
  })

  it("counts more than three, with the names on hover and on tap", async () => {
    render(
      <LeftOutNote
        leftOut={["Acme", "Beta", "Gamma", "Delta"].map((n) => leftOut(n))}
      />,
    )
    const names =
      "Acme: no price, Beta: no price, Gamma: no price, Delta: no price"
    const note = screen.getByRole("button", { name: "without 4 holdings" })
    expect(note).toHaveAttribute("title", names)
    expect(note).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText(names)).not.toBeInTheDocument()

    await userEvent.click(note)

    expect(screen.getByText(names)).toBeInTheDocument()
    expect(note).toHaveAttribute("aria-expanded", "true")
  })

  it("names something other than holdings when told to", () => {
    render(
      <LeftOutNote
        noun="portfolio"
        leftOut={["A", "B", "C", "D"].map((n) => leftOut(n, "NO_RATE"))}
      />,
    )
    expect(screen.getByRole("button")).toHaveTextContent("without 4 portfolios")
  })
})

describe("a holding whose cost is not known, or left out for a reason of a later version", () => {
  it("is named, with what is not known on hover", () => {
    render(
      <LeftOutNote
        leftOut={[
          { assetId: "p", code: "P", name: "Pension", reason: "NO_COST" },
          { assetId: "x", code: "X", name: null, reason: "LATER" as "NO_COST" },
        ]}
      />,
    )
    expect(screen.getByText("without Pension and X")).toHaveAttribute(
      "title",
      "Pension: what was paid in is not known, X: not known",
    )
  })
})
