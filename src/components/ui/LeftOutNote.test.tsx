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

describe("a total that leaves out a debt", () => {
  const debt = (
    name: string,
    reason: LeftOut["reason"] = "NO_RATE",
  ): LeftOut => ({ ...leftOut(name, reason), debt: true })

  it.each([
    [
      "an overdrawn account without a rate",
      [debt("NZD account")],
      "No total: overdrawn NZD account has no exchange rate",
    ],
    [
      "a debt without a price",
      [debt("Acme", "NO_PRICE")],
      "No total: overdrawn Acme has no price",
    ],
    [
      "several, each for its own reason",
      [debt("Acme", "NO_PRICE"), debt("NZD account"), debt("EUR account")],
      "No total: overdrawn Acme has no price, overdrawn NZD account and EUR account have no exchange rate",
    ],
    [
      "one among other holdings",
      [leftOut("Beta"), debt("NZD account")],
      "No total: overdrawn NZD account has no exchange rate",
    ],
  ])("says there is none, and why: %s", (_what, items, note) => {
    const { container } = render(<LeftOutNote leftOut={items} />)
    expect(container).toHaveTextContent(new RegExp(`^${note}$`))
  })

  it("names what is left out as before when the service does not say it is a debt", () => {
    render(<LeftOutNote leftOut={[leftOut("NZD account", "NO_RATE")]} />)
    expect(screen.getByText("without NZD account")).toBeInTheDocument()
  })
})

describe("a holding its owner keeps out of performance", () => {
  const kept = (name: string): LeftOut => leftOut(name, "NOT_MEASURED")

  it.each([
    ["one", [kept("House")], "House is kept out of performance"],
    [
      "two",
      [kept("House"), kept("Boat")],
      "House and Boat are kept out of performance",
    ],
    [
      "a mortgage, which is no missing debt",
      [{ ...kept("Mortgage"), debt: true }],
      "Mortgage is kept out of performance",
    ],
    [
      "one beside what is missing",
      [kept("House"), leftOut("Acme")],
      "without Acme · House is kept out of performance",
    ],
  ])("is said to be, and not to be missing: %s", (_what, items, note) => {
    const { container } = render(<LeftOutNote leftOut={items} />)
    expect(container).toHaveTextContent(new RegExp(`^${note}$`))
  })

  it("is counted among more than three, with the names on tap", async () => {
    render(<LeftOutNote leftOut={["A", "B", "C", "D"].map(kept)} />)
    await userEvent.click(
      screen.getByRole("button", {
        name: "4 holdings are kept out of performance",
      }),
    )
    expect(screen.getByText("A, B, C and D")).toBeInTheDocument()
  })
})
