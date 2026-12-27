import { renderHook } from "@testing-library/react"
import { useExpenseSheets } from "../useExpenseSheets"
import { makeSpendMonthSummary } from "@test-fixtures/independence"

const mockLog = {
  sheets: [
    makeSpendMonthSummary({
      month: "2026-11",
      actual: 250,
      budget: 400,
      debitedFrom: { portfolioId: "p1", cashAssetId: "dbs" },
    }),
    makeSpendMonthSummary({ month: "2026-10", actual: 300, budget: 400 }),
    makeSpendMonthSummary({
      month: "2026-09",
      debitedFrom: { portfolioId: "p1", cashAssetId: "wise" },
      debitedAccounts: [
        { portfolioId: "p1", cashAssetId: "wise" },
        { portfolioId: "p1", cashAssetId: "dbs" },
        { portfolioId: "p2", cashAssetId: "dbs" },
      ],
    }),
  ],
  accounts: [
    { id: "dbs", name: "DBS Savings" },
    { id: "wise", name: "Wise" },
  ],
  currency: "SGD",
  historyMonths: ["2026-10", "2026-11"],
  isLoading: false,
  spendUnavailable: false,
}
jest.mock("@components/features/wealth/useSpendLog", () => ({
  useSpendLog: () => mockLog,
}))

describe("useExpenseSheets", () => {
  it("lists svc-retire's recorded months as served, naming the account debited", () => {
    const { result } = renderHook(() => useExpenseSheets())
    expect(result.current.currency).toBe("SGD")
    expect(result.current.rows).toMatchObject([
      {
        month: "2026-11",
        actual: 250,
        budget: 400,
        estimated: false,
        debitedFrom: "DBS Savings",
      },
      {
        month: "2026-10",
        actual: 300,
        budget: 400,
        estimated: false,
        debitedFrom: undefined,
      },
      { month: "2026-09", debitedFrom: "Wise, DBS Savings" },
    ])
    expect(result.current.rows[0].categories).toEqual(
      mockLog.sheets[0].categories,
    )
  })
})
