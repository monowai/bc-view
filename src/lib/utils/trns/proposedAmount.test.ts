import { editedTradeAmount, isWorthlessDividend } from "./proposedAmount"
import { ProposedTransaction } from "types/proposed"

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
