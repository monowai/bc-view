import { Transaction } from "types/beancounter"
import { roundMoney } from "@lib/money"

/** Types that credit cash: the badge's green and the balance's plus sign. */
export const CREDIT_TYPES = ["SELL", "DEPOSIT", "DIVI", "INCOME"]

/** Cash types that keep their amount in quantity, at price 1. */
const QUANTITY_TYPES = ["DEPOSIT", "WITHDRAWAL", "DEDUCTION"]

/** A ladder entry, what it did to the cash, and what the account then held. */
export interface TrnWithBalance extends Transaction {
  runningBalance: number
  signedCashAmount: number
}

/** The field that holds what [trn] moved. */
function cashField(trn: Transaction, bought: boolean): number {
  if (bought || QUANTITY_TYPES.includes(trn.trnType)) return trn.quantity
  return trn.trnType === "INCOME" ? trn.tradeAmount : trn.cashAmount
}

/**
 * What [trn] adds to the cash asset, as svc-position accumulates it. The sign comes from the
 * type; an FX purchase into the asset credits the quantity bought.
 */
function signedCash(trn: Transaction, cashAssetId: string): number {
  const bought = trn.trnType === "FX_BUY" && trn.asset.id === cashAssetId
  const amount = Math.abs(cashField(trn, bought))
  return bought || CREDIT_TYPES.includes(trn.trnType) ? amount : 0 - amount
}

/**
 * Each of [trns] with the balance right after it. They come newest first, as svc-data orders
 * the ladder, a day's BALANCE above the rest of its day. A BALANCE of the account sets it
 * whatever went before, so its cash is the change that made. One of another asset that names the
 * account as its cash moves nothing.
 */
export function withRunningBalances(
  trns: Transaction[],
  cashAssetId: string,
): TrnWithBalance[] {
  let balance = 0
  return [...trns]
    .reverse()
    .map((trn) => {
      const set = trn.trnType === "BALANCE" && trn.asset.id === cashAssetId
      const cash = set
        ? roundMoney(trn.tradeAmount - balance)
        : signedCash(trn, cashAssetId)
      balance = set ? trn.tradeAmount : balance + cash
      return { ...trn, runningBalance: balance, signedCashAmount: cash }
    })
    .reverse()
}
