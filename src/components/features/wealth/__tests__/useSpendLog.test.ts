import { renderHook } from "@testing-library/react"
import { useSpendLog, useSpendSheets } from "../useSpendLog"
import type { SpendMonthSummary } from "types/independence"
import { makeSpendMonthSummary } from "@test-fixtures/independence"

let sheetRows: SpendMonthSummary[] | undefined
let sheetsCurrency: string | null
let sheetsError: Error | undefined
let sheetsUrl: string | undefined
let accountsLoading = false
let accountRows: unknown
let accountsAsked = false

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: unknown) => {
    if (typeof key === "string" && key.includes("/spend/sheets")) {
      sheetsUrl = key
      return {
        data: sheetRows && { currency: sheetsCurrency, data: sheetRows },
        isLoading: sheetRows === undefined && !sheetsError,
        error: sheetsError,
      }
    }
    if (typeof key === "string" && key.includes("category=ACCOUNT")) {
      accountsAsked = true
      return {
        data: accountRows && { data: accountRows },
        isLoading: accountsLoading,
      }
    }
    return { data: undefined, isLoading: false }
  },
}))

const thisMonth = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

describe("useSpendLog", () => {
  beforeEach(() => {
    sheetRows = []
    sheetsCurrency = "SGD"
    sheetsError = undefined
    sheetsUrl = undefined
    accountsLoading = false
    accountRows = undefined
    accountsAsked = false
  })

  it("asks svc-retire for the recorded months from two years back, with no upper bound", () => {
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.historyMonths).toHaveLength(24)
    expect(result.current.historyMonths.at(-1)).toBe(thisMonth())
    expect(sheetsUrl).toBe(
      `/api/independence/spend/sheets?from=${result.current.historyMonths[0]}`,
    )
  })

  it("extends the history to a month saved ahead", () => {
    const d = new Date()
    const ahead = new Date(d.getFullYear(), d.getMonth() + 2, 1)
    const aheadMonth = `${ahead.getFullYear()}-${String(ahead.getMonth() + 1).padStart(2, "0")}`
    sheetRows = [makeSpendMonthSummary({ month: aheadMonth })]
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.historyMonths).toHaveLength(26)
    expect(result.current.historyMonths.slice(-3)).toEqual([
      thisMonth(),
      expect.any(String),
      aheadMonth,
    ])
  })

  it("passes on the recorded months and the log's currency", () => {
    sheetRows = [makeSpendMonthSummary()]
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.isLoading).toBe(false)
    expect(result.current.sheets).toEqual(sheetRows)
    expect(result.current.currency).toBe("SGD")
  })

  it("offers every private bank account with its currency, for each month to filter", () => {
    accountRows = {
      a: {
        id: "dbs",
        name: "DBS Savings",
        market: { code: "PRIVATE" },
        accountingType: { currency: { code: "SGD" } },
      },
      b: {
        id: "wise",
        name: "Wise",
        market: { code: "PRIVATE" },
        accountingType: { currency: { code: "NZD" } },
      },
      c: {
        id: "ocbc",
        name: "OCBC",
        market: { code: "PRIVATE" },
        accountingType: { currency: { code: "SGD" } },
      },
    }
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.accounts).toEqual([
      { id: "dbs", name: "DBS Savings", currency: "SGD" },
      { id: "wise", name: "Wise", currency: "NZD" },
      { id: "ocbc", name: "OCBC", currency: "SGD" },
    ])
  })

  it("names an account by its code too, as holdings do, unless its name says it", () => {
    const account = (
      id: string,
      name: string,
      displayCode: string,
    ): object => ({
      id,
      name,
      displayCode,
      market: { code: "PRIVATE" },
      accountingType: { currency: { code: "SGD" } },
    })
    accountRows = [
      account("uob", "Cash Savings", "UOB"),
      account("dbs", "DBS Savings", "DBS"),
      account("bare", "", "WISE"),
    ]
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.accounts.map((a) => a.name)).toEqual([
      "UOB: Cash Savings",
      "DBS Savings",
      "WISE",
    ])
  })

  it("waits for the bank accounts, so the remembered one can be chosen", () => {
    accountsLoading = true
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.isLoading).toBe(true)
  })

  it("reports the spend log unavailable when it fails to load", () => {
    sheetRows = undefined
    sheetsError = new Error("HTTP 500")
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.isLoading).toBe(false)
    expect(result.current.spendUnavailable).toBe(true)
  })

  it("keeps the loaded log when only a refresh of it fails", () => {
    sheetRows = [makeSpendMonthSummary()]
    sheetsError = new Error("HTTP 500")
    const { result } = renderHook(() => useSpendLog())
    expect(result.current.spendUnavailable).toBe(false)
    expect(result.current.sheets).toHaveLength(1)
  })
})

describe("useSpendSheets", () => {
  beforeEach(() => {
    sheetRows = [makeSpendMonthSummary()]
    sheetsCurrency = "SGD"
    sheetsError = undefined
    sheetsUrl = undefined
    accountsLoading = false
    accountRows = undefined
    accountsAsked = false
  })

  it("gives the recorded months, currency and history of the spend log", () => {
    const { result } = renderHook(() => useSpendSheets())
    expect(result.current.sheets).toEqual(sheetRows)
    expect(result.current.currency).toBe("SGD")
    expect(result.current.historyMonths).toHaveLength(24)
    expect(sheetsUrl).toBe(
      `/api/independence/spend/sheets?from=${result.current.historyMonths[0]}`,
    )
  })

  it("asks for no bank accounts and does not wait on them", () => {
    accountsLoading = true
    const { result } = renderHook(() => useSpendSheets())
    expect(accountsAsked).toBe(false)
    expect(result.current.isLoading).toBe(false)
    expect(result.current).not.toHaveProperty("accounts")
  })

  it("reports the spend log unavailable when it fails to load", () => {
    sheetRows = undefined
    sheetsError = new Error("HTTP 500")
    const { result } = renderHook(() => useSpendSheets())
    expect(result.current.spendUnavailable).toBe(true)
  })
})
