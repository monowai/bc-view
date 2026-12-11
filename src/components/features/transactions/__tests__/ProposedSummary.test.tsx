import React from "react"
import { render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import ProposedSummary from "../ProposedSummary"

describe("ProposedSummary", () => {
  it("shows each currency's totals on its own row", () => {
    render(
      <ProposedSummary
        transactionCount={3}
        totals={[
          { currency: "SGD", sales: 98, purchases: 0, fees: 2, balance: 98 },
          {
            currency: "USD",
            sales: 100,
            purchases: 1001,
            fees: 1,
            balance: -901,
          },
        ]}
      />,
    )

    const sgd = screen.getByRole("row", { name: /SGD/ })
    expect(within(sgd).getAllByText("98.00")).toHaveLength(2)
    const usd = screen.getByRole("row", { name: /USD/ })
    expect(within(usd).getByText("1001.00")).toBeInTheDocument()
    expect(within(usd).getByText("-901.00")).toBeInTheDocument()
  })

  it("omits the transaction count already shown as pending in the header", () => {
    render(<ProposedSummary transactionCount={3} totals={[]} />)

    expect(screen.queryByText("Total Transactions")).not.toBeInTheDocument()
  })

  it("keeps the group count in the aggregated view", () => {
    render(
      <ProposedSummary
        transactionCount={3}
        aggregated={{ groups: 2, uniqueAssets: 2 }}
        totals={[]}
      />,
    )

    expect(screen.getByText("Aggregated Groups")).toBeInTheDocument()
    expect(screen.getByText("(3 underlying)")).toBeInTheDocument()
  })

  it("renders nothing when nothing is visible", () => {
    const { container } = render(
      <ProposedSummary transactionCount={0} totals={[]} />,
    )

    expect(container).toBeEmptyDOMElement()
  })
})
