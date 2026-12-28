import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { LeftOut } from "types/beancounter"
import HoldingsTable, { useHoldingsGrid } from "../HoldingsTable"
import {
  makeHoldingGroup,
  makeHoldings,
  makePortfolio,
  makePosition,
} from "@test-fixtures/beancounter"
import "./testSetup"

function Table({ leftOut }: { leftOut: LeftOut[] }): React.ReactElement {
  const holdings = makeHoldings({
    holdingGroups: {
      Equity: makeHoldingGroup({ positions: [makePosition()] }),
    },
  })
  return (
    <HoldingsTable
      {...useHoldingsGrid()}
      holdings={{
        ...holdings,
        viewTotals: { ...holdings.viewTotals, leftOut },
      }}
      portfolio={makePortfolio()}
      valueIn="PORTFOLIO"
      groupBy="ASSET_CLASS"
      sortConfig={{ key: "assetName", direction: "asc" }}
      onSort={jest.fn()}
      rowActions={{ onColumnsChange: jest.fn(), onWeightClick: jest.fn() }}
    />
  )
}

const acme = (reason: LeftOut["reason"]): LeftOut => ({
  assetId: "a",
  code: "ACME",
  name: "Acme",
  reason,
})

describe("rebalancing a holding to a target weight", () => {
  it("is offered while the value it is a share of is complete", () => {
    const { rerender } = render(<Table leftOut={[]} />)
    expect(screen.getByTitle("Rebalance")).toBeInTheDocument()
    rerender(<Table leftOut={[acme("NO_COST")]} />)
    expect(screen.getByTitle("Rebalance")).toBeInTheDocument()
  })

  it("is not while a holding is left out of that value", () => {
    render(<Table leftOut={[acme("NO_RATE")]} />)
    expect(screen.queryByTitle("Rebalance")).not.toBeInTheDocument()
  })
})
