import { makePortfolio } from "@test-fixtures/portfolio"
import {
  AGGREGATED_HOLDINGS_PATH,
  netWorthHoldingsHref,
} from "../aggregatedPath"

describe("netWorthHoldingsHref", () => {
  it("goes straight to the sole active portfolio's holdings", () => {
    expect(
      netWorthHoldingsHref([
        makePortfolio({ id: "a", code: "MY PF" }),
        makePortfolio({ id: "b", code: "OLD", active: false }),
      ]),
    ).toBe("/holdings/MY%20PF")
  })

  it("aggregates exactly the portfolios given when there are several", () => {
    expect(
      netWorthHoldingsHref([
        makePortfolio({ id: "a", code: "ONE" }),
        makePortfolio({ id: "b", code: "TWO" }),
      ]),
    ).toBe(`${AGGREGATED_HOLDINGS_PATH}?codes=ONE%2CTWO`)
  })

  it("falls back to the bare aggregated view with no portfolios", () => {
    expect(netWorthHoldingsHref([])).toBe(AGGREGATED_HOLDINGS_PATH)
  })
})
