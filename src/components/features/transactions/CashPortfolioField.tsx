import React, { useState } from "react"
import type { Portfolio, Transaction } from "types/beancounter"
import {
  PayslipPortfolioSelect,
  useAccountHoldings,
} from "@components/features/independence/PayslipAccountSelects"
import { fundingPortfolioId } from "@lib/portfolio/fundingPortfolio"
import { inputClass, labelClass } from "@lib/trns/trnFormStyles"

export interface CashPortfolio {
  /** Whether another portfolio could pay, so that there is something to say. */
  shown: boolean
  /** Whether there is more than one answer, so that the user is asked. */
  asks: boolean
  /** The portfolio chosen, or suggested; "" when the user has to choose. */
  value: string
  choices: Portfolio[]
  onChange: (portfolioId: string) => void
  /** The user chose one in this form. */
  changed: boolean
  /** Who holds the account is not known yet, so nothing can be suggested. */
  pending: boolean
  failed: boolean
  /** What to save: undefined leaves it as the server has it. */
  toSave: string | undefined
}

const orElse = <T,>(some: T[], rest: T[]): T[] =>
  some.length > 0 ? some : rest

/**
 * Which portfolio's cash an expense or income moves. The transaction itself stays in [portfolio],
 * with the asset it is for. The one that funds [portfolio] is suggested, else the one that has
 * money in the account. A saved [transaction] keeps what it has until the user changes it.
 */
export function useCashPortfolio({
  accountId,
  portfolio,
  portfolios,
  transaction,
  formKey,
}: {
  /** The named account that pays; "" for a currency balance, which every portfolio has its own of. */
  accountId: string
  portfolio: Portfolio
  portfolios: Portfolio[]
  transaction?: Transaction
  /** Changes when the form is reset, which drops the choice. */
  formKey: number
}): CashPortfolio {
  const { held, failed } = useAccountHoldings(accountId)
  const choiceKey = `${formKey}:${portfolio.id}:${accountId}`
  const [picked, setPicked] = useState({ key: "", id: "" })
  const changed = picked.key === choiceKey

  const stored = transaction?.cashPortfolioId
  const funding = fundingPortfolioId(portfolio)
  // A saved transaction whose account and portfolio are as they were.
  const asSaved =
    transaction?.portfolio.id === portfolio.id &&
    (accountId === "" || transaction.cashAsset?.id === accountId)

  // The cash account and both portfolios have one owner; the server refuses any other.
  const owned = portfolios.filter((p) => p.owner?.id === portfolio.owner?.id)
  // Settling through an account counts as holding it, even when nothing is left there.
  const all = (held ?? []).filter((h) => owned.some((p) => p.id === h.id))
  const withBalance = all.filter((h) => h.balance !== 0)
  const holding = orElse(withBalance, all)
  const payers = orElse(
    holding.filter((h) => h.balance > 0),
    holding,
  )
  const choices = owned.filter(
    (p) =>
      failed ||
      [portfolio.id, funding, stored].includes(p.id) ||
      holding.some((h) => h.id === p.id),
  )

  const suggested = (): string => {
    if (asSaved) return stored ?? funding ?? portfolio.id
    if (funding) return funding
    if (failed) return ""
    if (payers.length === 0 || payers.some((h) => h.id === portfolio.id))
      return portfolio.id
    return payers.length === 1 ? payers[0].id : ""
  }
  const loading = accountId !== "" && !failed && held === undefined
  const shown =
    !loading &&
    (accountId !== "" || !!stored) &&
    choices.some((p) => p.id !== portfolio.id)
  const suggestion = suggested()
  const value = changed ? picked.id : suggestion
  // The suggestion stands without a question when no other portfolio has a balance in the account.
  const asks =
    failed || suggestion === "" || withBalance.some((h) => h.id !== suggestion)

  return {
    shown,
    asks,
    value,
    choices,
    onChange: (id) => setPicked({ key: choiceKey, id }),
    changed,
    pending: loading && !asSaved,
    failed,
    toSave: shown && (changed || !asSaved) ? value || undefined : undefined,
  }
}

/** Says which portfolio an expense is paid from, or an income is paid into; asks when unsure. */
export default function CashPortfolioField({
  cash,
  portfolio,
  isIncome,
  invalid,
}: {
  cash: CashPortfolio
  /** The portfolio the transaction is recorded in. */
  portfolio: Portfolio
  isIncome: boolean
  /** The user tried to save without choosing. */
  invalid: boolean
}): React.ReactElement | null {
  if (!cash.shown) return null
  const label = isIncome ? "Paid into portfolio" : "Paid from portfolio"
  const payer = cash.choices.find((p) => p.id === cash.value)
  return (
    <div data-testid="cash-portfolio">
      {cash.asks && (
        <>
          <label htmlFor="cash-portfolio" className={labelClass}>
            {label}
          </label>
          <PayslipPortfolioSelect
            id="cash-portfolio"
            value={cash.value}
            onChange={cash.onChange}
            className={inputClass}
            portfolios={cash.choices}
          />
        </>
      )}
      {cash.failed && (
        <p className="mt-1 text-xs text-amber-700">
          Could not look up which portfolio holds this account.
        </p>
      )}
      {invalid && !cash.value && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {CHOOSE_CASH_PORTFOLIO}
        </p>
      )}
      {payer && payer.id !== portfolio.id && (
        <p className="mt-1 text-xs text-gray-500">
          {isIncome
            ? `The income stays in ${portfolio.code}; the cash goes to ${payer.code}.`
            : `The expense stays in ${portfolio.code}; the cash leaves ${payer.code}.`}
        </p>
      )}
    </div>
  )
}

const CHOOSE_CASH_PORTFOLIO = "Choose the portfolio whose cash this moves."
