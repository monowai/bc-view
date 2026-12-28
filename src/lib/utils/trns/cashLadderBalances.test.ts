import { makeAsset } from "@test-fixtures/asset"
import { makeTrn } from "@test-fixtures/trn"
import { Transaction } from "types/beancounter"
import { withRunningBalances } from "./cashLadderBalances"

const account = makeAsset({ id: "bank" })

const entry = (
  trnType: Transaction["trnType"],
  amount: number,
  overrides: Partial<Transaction> = {},
): Transaction =>
  makeTrn({
    trnType,
    asset: account,
    quantity: amount,
    price: 1,
    tradeAmount: amount,
    cashAmount: 0,
    ...overrides,
  })

/** Newest first, as the ladder is: [cash, balance] per entry. */
const ladder = (...trns: Transaction[]): number[][] =>
  withRunningBalances(trns, account.id).map((trn) => [
    trn.signedCashAmount,
    trn.runningBalance,
  ])

describe("withRunningBalances", () => {
  it("adds each entry to the balance before it, whatever sign it is stored with", () => {
    expect(
      ladder(
        entry("BUY", 3, { asset: makeAsset(), cashAmount: -300 }),
        entry("INCOME", 1, { tradeAmount: 25 }),
        entry("WITHDRAWAL", -100),
        entry("DEPOSIT", 1000),
      ),
    ).toEqual([
      [-300, 625],
      [25, 925],
      [-100, 900],
      [1000, 1000],
    ])
  })

  it("credits an FX purchase into the account and debits one paid from it", () => {
    expect(
      ladder(
        entry("FX_BUY", 50, { asset: makeAsset(), cashAmount: -70 }),
        entry("FX_BUY", 200, { cashAmount: -260 }),
      ),
    ).toEqual([
      [-70, 130],
      [200, 200],
    ])
  })

  it("restarts from the last balance set on the account", () => {
    expect(
      ladder(
        entry("WITHDRAWAL", 40),
        entry("BALANCE", 500),
        entry("DEPOSIT", 10),
        entry("BALANCE", 300),
      ),
    ).toEqual([
      [-40, 460],
      [190, 500],
      [10, 310],
      [300, 300],
    ])
  })

  it("ignores a balance set on another asset that names the account as its cash", () => {
    expect(
      ladder(
        entry("DEPOSIT", 10),
        entry("BALANCE", 9000, { asset: makeAsset({ id: "pension" }) }),
        entry("DEPOSIT", 1000),
      ),
    ).toEqual([
      [10, 1010],
      [0, 1000],
      [1000, 1000],
    ])
  })

  it.each([0, -120.5])("restarts from an account set to %s", (set) => {
    expect(
      ladder(
        entry("DEPOSIT", 10),
        entry("BALANCE", set),
        entry("DEPOSIT", 1000),
      ),
    ).toEqual([
      [10, set + 10],
      [set - 1000, set],
      [1000, 1000],
    ])
  })
})
