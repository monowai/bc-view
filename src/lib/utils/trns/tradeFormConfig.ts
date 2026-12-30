import type { SettlementAccountOption } from "@components/features/transactions/SettlementAccountSelect"
import * as yup from "yup"
import { Transaction } from "types/beancounter"
import { todayIso } from "@lib/formatters"
import { hasCostDate, isSimpleAmountType } from "./tradeUtils"

export const QUANTITY_REQUIRED = "Quantity must be more than 0"
export const PRICE_REQUIRED = "Price must be more than 0"
export const SPLIT_RATIO_REQUIRED = "Split ratio must be more than 0"
export const DIVIDEND_AMOUNT_REQUIRED = "Dividend amount must be more than 0"
export const AMOUNT_REQUIRED = "Amount must be more than 0"

/** Types that move shares, so a zero quantity is no trade at all. */
const SHARE_TYPES = ["BUY", "SELL", "ADD", "REDUCE"]

/** Types priced at the market. Transfers, dividends and splits may carry no price. */
const PRICED_TYPES = ["BUY", "SELL"]

/** A blank field casts to its 0 default, so "more than 0" also catches a cleared field. */
const positiveFor = (
  types: string[],
  value: number | undefined,
  type?: string,
): boolean => !types.includes(type ?? "") || (value ?? 0) > 0

export const COST_DATE_AFTER_TRADE_DATE =
  "Cost date cannot be after the trade date"

export const COST_DATE_HELP =
  "When you paid for it. Used for performance (IRR) only; quantity, splits and dividends follow the trade date. Leave blank to use the trade date."

export const TradeTypeValues = [
  "BUY",
  "SELL",
  "ADD",
  "REDUCE",
  "DIVI",
  "SPLIT",
  "EXPENSE",
  "INCOME",
] as const

/** Types that record what has already happened, so they open Settled. */
const SETTLED_TYPES = ["ADD", "REDUCE", "INCOME", "EXPENSE"]

/** The status a new trade of this type opens with. */
export const defaultStatusFor = (
  type: string,
): { value: string; label: string } => {
  const status = SETTLED_TYPES.includes(type) ? "SETTLED" : "PROPOSED"
  return { value: status, label: status }
}

export const defaultValues = {
  type: { value: "BUY", label: "BUY" },
  status: { value: "PROPOSED", label: "PROPOSED" },
  asset: "",
  market: "US",
  tradeDate: todayIso(),
  quantity: 0,
  price: 0,
  tradeCurrency: { value: "USD", label: "USD" },
  settlementAccount: {
    value: "",
    label: "",
    currency: "",
  } as SettlementAccountOption,
  tradeAmount: 0,
  cashAmount: 0,
  fees: 0,
  tax: 0,
  comment: "",
  brokerId: "",
  costDate: "",
}

export const schema = yup.object().shape({
  type: yup
    .object()
    .shape({
      value: yup.string().required().default(defaultValues.type.value),
      label: yup.string().required().default(defaultValues.type.label),
    })
    .required(),
  status: yup
    .object()
    .shape({
      value: yup.string().required().default(defaultValues.status.value),
      label: yup.string().required().default(defaultValues.status.label),
    })
    .required(),
  asset: yup.string().required(),
  market: yup.string().required(),
  tradeDate: yup.string().required(),
  quantity: yup
    .number()
    .default(0)
    .required()
    .test("positive-quantity", QUANTITY_REQUIRED, function (value) {
      return positiveFor(SHARE_TYPES, value, this.parent.type?.value)
    })
    .test("positive-split-ratio", SPLIT_RATIO_REQUIRED, function (value) {
      return positiveFor(["SPLIT"], value, this.parent.type?.value)
    }),
  price: yup
    .number()
    .default(0)
    .required()
    .test("positive-price", PRICE_REQUIRED, function (value) {
      return positiveFor(PRICED_TYPES, value, this.parent.type?.value)
    }),
  tradeCurrency: yup
    .object()
    .shape({
      value: yup.string().required(),
      label: yup.string().required(),
    })
    .required(),
  tradeAmount: yup
    .number()
    .default(0)
    .test("positive-dividend", DIVIDEND_AMOUNT_REQUIRED, function (value) {
      return positiveFor(["DIVI"], value, this.parent.type?.value)
    })
    .test("positive-amount", AMOUNT_REQUIRED, function (value) {
      return !isSimpleAmountType(this.parent.type?.value) || (value ?? 0) > 0
    }),
  settlementAccount: yup
    .object()
    .shape({
      value: yup.string(),
      label: yup.string(),
      currency: yup.string(),
      market: yup.string(),
    })
    .nullable(),
  cashAmount: yup.number(),
  fees: yup.number().required().default(defaultValues.fees),
  tax: yup.number().required().default(defaultValues.tax),
  comment: yup.string().notRequired(),
  brokerId: yup.string().default(""),
  // ADD only: when it was paid for. Blank means the trade date.
  costDate: yup
    .string()
    .default("")
    .test("not-after-trade-date", COST_DATE_AFTER_TRADE_DATE, function (value) {
      const { type, tradeDate } = this.parent
      return (
        !hasCostDate(type?.value) || !value || !tradeDate || value <= tradeDate
      )
    }),
})

// Props for edit mode
export interface EditModeProps {
  transaction: Transaction
  onClose: () => void
  onDelete: () => void
  // Revert SETTLED → PROPOSED via PATCH /trns/{trnId}/status. Optional —
  // surfaces only when the host provides this handler AND the transaction
  // is currently SETTLED.
  onUnsettle?: () => void
}
