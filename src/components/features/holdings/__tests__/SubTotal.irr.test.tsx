import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import SubTotal from "../SubTotal"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { makeHoldingGroup } from "@test-fixtures/beancounter"

function renderSubTotal(irr: number | null): void {
  const { subTotals } = makeHoldingGroup({ subTotals: { irr } })
  render(
    <table>
      <SubTotal
        groupBy="Equity"
        subTotals={subTotals}
        valueIn={ValueIn.PORTFOLIO}
        positionCount={2}
      />
    </table>,
  )
}

describe("SubTotal IRR", () => {
  it("shows the return of the group", () => {
    renderSubTotal(0.1234)
    expect(screen.getByTestId("subtotal-irr")).toHaveTextContent(/^\+12\.34%$/)
  })

  it("shows a dash when the group has none", () => {
    renderSubTotal(null)
    expect(screen.getByTestId("subtotal-irr")).toHaveTextContent(/^–$/)
  })
})
