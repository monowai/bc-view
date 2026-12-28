import { spendWithdrawalMonth, statementEntryId } from "./spendWithdrawal"

describe("statementEntryId", () => {
  it("names the statement a balance or expenses entry is of, and no other transaction's", () => {
    const of = (provider: string): string | null =>
      statementEntryId({ callerRef: { provider, batch: "s1", callerId: "x" } })

    expect(of("STATEMENT")).toBe("s1")
    expect(of("BANK")).toBeNull()
    expect(statementEntryId({ callerRef: null })).toBeNull()
  })
})

describe("spendWithdrawalMonth", () => {
  it("names the month of a spend withdrawal", () => {
    expect(
      spendWithdrawalMonth({
        callerRef: { provider: "SPEND", batch: "2026-11", callerId: "x" },
      }),
    ).toBe("2026-11")
  })

  it("is null for any other transaction", () => {
    expect(
      spendWithdrawalMonth({
        callerRef: { provider: "BC", batch: "2026-11", callerId: "x" },
      }),
    ).toBeNull()
    expect(
      spendWithdrawalMonth({
        callerRef: { provider: "SPEND", batch: "20261120", callerId: "x" },
      }),
    ).toBeNull()
    expect(spendWithdrawalMonth({ callerRef: null })).toBeNull()
  })
})
