import {
  editedTradeAmount,
  isWorthlessDividend,
  totalsByCurrency,
  weightWithinCurrency,
} from "./proposedAmount"
import { AggregatedTransaction, ProposedTransaction } from "types/proposed"

const dividend = (
  edits: Partial<ProposedTransaction> = {},
): ProposedTransaction =>
  ({
    trnType: "DIVI",
    quantity: 100,
    price: 0.5,
    fees: 0,
    tax: 7.5,
    ...edits,
  }) as ProposedTransaction

describe("editedTradeAmount", () => {
  it("is net of the trade's own tax", () => {
    expect(editedTradeAmount(dividend())).toBeCloseTo(42.5)
  })

  it("uses the edited price and fees", () => {
    expect(
      editedTradeAmount(dividend({ editedPrice: 0.6, editedFees: 1 })),
    ).toBeCloseTo(51.5)
  })
})

describe("isWorthlessDividend", () => {
  it("is true for a dividend edited down to nothing", () => {
    expect(isWorthlessDividend(dividend({ editedPrice: 0 }))).toBe(true)
  })

  it("is false for a dividend with income left", () => {
    expect(isWorthlessDividend(dividend())).toBe(false)
  })

  it("never applies to a trade that is not a dividend", () => {
    expect(
      isWorthlessDividend(dividend({ trnType: "BUY", editedPrice: 0 })),
    ).toBe(false)
  })
})

describe("totalsByCurrency", () => {
  const trade = (
    trnType: string,
    currency: string,
    quantity: number,
    price: number,
    fees = 0,
  ): ProposedTransaction =>
    ({
      trnType,
      quantity,
      price,
      fees,
      tax: 0,
      tradeCurrency: { code: currency },
    }) as ProposedTransaction

  it("never adds amounts in different currencies together", () => {
    const totals = totalsByCurrency([
      trade("BUY", "USD", 10, 100, 1),
      trade("SELL", "SGD", 5, 20, 2),
      trade("SELL", "USD", 2, 50),
    ])

    expect(totals).toEqual([
      { currency: "SGD", sales: 98, purchases: 0, fees: 2, balance: 98 },
      { currency: "USD", sales: 100, purchases: 1001, fees: 1, balance: -901 },
    ])
  })

  it("is empty when there is nothing to total", () => {
    expect(totalsByCurrency([])).toEqual([])
  })
})

describe("weightWithinCurrency", () => {
  const group = (
    aggregateKey: string,
    currency: string,
    totalAmount: number,
  ): AggregatedTransaction =>
    ({
      aggregateKey,
      totalAmount,
      tradeCurrency: { code: currency },
    }) as AggregatedTransaction

  it("weighs each group against its own currency's total only", () => {
    const weights = weightWithinCurrency([
      group("a", "USD", 100),
      group("b", "USD", -300),
      group("c", "SGD", 5000),
    ])

    expect(weights.get("a")).toBeCloseTo(25)
    expect(weights.get("b")).toBeCloseTo(75)
    expect(weights.get("c")).toBeCloseTo(100)
  })

  it("is zero for a currency with nothing to weigh", () => {
    expect(weightWithinCurrency([group("a", "USD", 0)]).get("a")).toBe(0)
  })
})
