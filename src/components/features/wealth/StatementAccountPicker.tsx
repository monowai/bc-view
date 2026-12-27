import React from "react"
import type { StatementAccount } from "types/independence"
import { activePortfolios, solePortfolioId } from "@lib/user/zenMode"
import {
  heldOr,
  PayslipPayIntoSelect,
  PayslipPortfolioSelect,
  useHoldingPortfolioId,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"

import type { SettlementAccountOption } from "@components/features/transactions/SettlementAccountSelect"

const SELECT = "rounded border border-gray-300 px-2 py-1 text-sm"

export type AccountChoice = Pick<
  StatementAccount,
  "portfolioId" | "cashAssetId"
>

/** The account by its code too, as holdings show it, unless its name already says it. */
const withCode = (option: SettlementAccountOption): SettlementAccountOption => {
  // The label ends with the currency, which is no part of the name.
  const name = option.label.replace(/ \([^()]*\)$/, "").toUpperCase()
  return option.code && !name.includes(option.code.toUpperCase())
    ? { ...option, label: `${option.code}: ${option.label}` }
    : option
}

/**
 * Which cash account a bank statement is of. Only accounts in the statement's [currency] are
 * offered: its lines are posted as they are, never converted. When none was read (null), every
 * account is, and [onCurrency] is told that of the one chosen. The portfolio holding the
 * account is chosen with it, and can be changed. A recorded statement keeps its account.
 */
export default function StatementAccountPicker({
  currency,
  value,
  fixed,
  onChange,
  onCurrency,
}: {
  currency: string | null
  value: AccountChoice
  fixed: boolean
  onChange: (value: AccountChoice) => void
  onCurrency?: (currency: string) => void
}): React.ReactElement {
  const accounts = usePayslipAccounts(true)
  const { accountOptions, cashOptions } = accounts
  // A recorded statement still names its portfolio once that is archived.
  const portfolios = fixed
    ? accounts.portfolios
    : activePortfolios(accounts.portfolios)
  const holding = useHoldingPortfolioId(value.cashAssetId || undefined)
  const offered = (
    options: SettlementAccountOption[],
  ): SettlementAccountOption[] =>
    options
      .filter((o) => currency === null || o.currency === currency)
      .map(withCode)
  const accountChoices = offered(accountOptions)
  const cashChoices = offered(cashOptions)
  const choose = (cashAssetId: string): void => {
    onChange({ cashAssetId, portfolioId: "" })
    const chosen = [...accountChoices, ...cashChoices].find(
      (o) => o.value === cashAssetId,
    )
    if (currency === null && chosen) onCurrency?.(chosen.currency)
  }
  const suggested =
    heldOr(
      holding,
      portfolios.map((p) => p.id),
    ) || solePortfolioId(portfolios)
  React.useEffect(() => {
    if (!fixed && value.cashAssetId && !value.portfolioId && suggested)
      onChange({ ...value, portfolioId: suggested })
  }, [fixed, value, suggested, onChange])

  return (
    <fieldset
      disabled={fixed}
      className="flex flex-wrap items-center gap-3 text-sm text-gray-700"
    >
      <legend className="sr-only">Cash account</legend>
      <label className="flex items-center gap-2">
        Account
        <PayslipPayIntoSelect
          id="statement-account"
          value={value.cashAssetId}
          onChange={choose}
          className={SELECT}
          accountOptions={accountChoices}
          cashOptions={cashChoices}
        />
      </label>
      {currency !== null && accountChoices.length === 0 && (
        <p className="w-full text-amber-700">
          You have no cash account in {currency}. Add the bank account under
          Accounts, then import the statement.
        </p>
      )}
      {portfolios.length > 1 && (
        <label className="flex items-center gap-2">
          Portfolio
          <PayslipPortfolioSelect
            id="statement-portfolio"
            value={value.portfolioId}
            onChange={(portfolioId) => onChange({ ...value, portfolioId })}
            className={SELECT}
            portfolios={portfolios}
          />
        </label>
      )}
    </fieldset>
  )
}
