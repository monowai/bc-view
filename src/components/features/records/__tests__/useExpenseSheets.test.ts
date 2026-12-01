import { renderHook } from "@testing-library/react"
import { useExpenseSheets } from "../useExpenseSheets"

const mockLog = {
  entries: [
    {
      month: "2026-11",
      categoryLabelId: "food",
      categoryName: "Food",
      actual: 250,
      currency: "SGD",
      estimated: false,
    },
    {
      month: "2026-10",
      categoryLabelId: "food",
      categoryName: "Food",
      actual: 300,
      currency: "SGD",
      estimated: false,
    },
  ],
  budgets: { food: 400 },
  historyMonths: ["2026-10", "2026-11"],
  debits: [
    {
      month: "2026-11",
      portfolioId: "p1",
      cashAssetId: "dbs",
      trnId: "t1",
      amount: 250,
      currency: "SGD",
    },
  ],
  accounts: [{ id: "dbs", name: "DBS Savings" }],
  currency: "SGD",
  isLoading: false,
  spendUnavailable: false,
}
jest.mock("@components/features/wealth/useSpendLog", () => ({
  useSpendLog: () => mockLog,
}))

describe("useExpenseSheets", () => {
  it("lists the recorded months newest first, naming the account debited", () => {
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
    ])
  })
})
