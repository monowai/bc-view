import React from "react"
import type { StatementAccount } from "types/independence"
import {
  PayslipPayIntoSelect,
  PayslipPortfolioSelect,
  useHoldingPortfolioId,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"

const SELECT = "rounded border border-gray-300 px-2 py-1 text-sm"

export type AccountChoice = Pick<
  StatementAccount,
  "portfolioId" | "cashAssetId"
>

/**
 * Which cash account a bank statement is of. Only accounts in the statement's [currency] are
 * offered: its lines are posted as they are, never converted. The portfolio holding the
 * account is chosen with it, and can be changed. A recorded statement keeps its account.
 */
export default function StatementAccountPicker({
  currency,
  value,
  fixed,
  onChange,
}: {
  currency: string
  value: AccountChoice
  fixed: boolean
  onChange: (value: AccountChoice) => void
}): React.ReactElement {
  const { portfolios, accountOptions, cashOptions } = usePayslipAccounts(true)
  const holding = useHoldingPortfolioId(value.cashAssetId || undefined)
  const inCurrency = <T extends { currency?: string }>(options: T[]): T[] =>
    options.filter((o) => o.currency === currency)
  const only = portfolios.length === 1 ? portfolios[0].id : ""
  const suggested = value.portfolioId || holding || only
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
          onChange={(cashAssetId) => onChange({ cashAssetId, portfolioId: "" })}
          className={SELECT}
          accountOptions={inCurrency(accountOptions)}
          cashOptions={inCurrency(cashOptions)}
        />
      </label>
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
