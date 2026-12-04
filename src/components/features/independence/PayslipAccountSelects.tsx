import React, { useMemo } from "react"
import useSWR from "swr"
import { Portfolio } from "types/beancounter"
import { toAssetArray } from "@lib/assets/assetUtils"
import {
  accountsKey,
  cashKey,
  simpleFetcher,
  tradeAccountsKey,
} from "@utils/api/fetchHelper"
import { portfoliosKey } from "@utils/api/client/portfolios"
import {
  SettlementAccountOption,
  toCashAssetOptions,
  toSettlementAccountOptions,
} from "@components/features/transactions/SettlementAccountSelect"

export interface PayslipAccounts {
  portfolios: Portfolio[]
  /** Named private accounts: bank first, then brokerage. */
  accountOptions: SettlementAccountOption[]
  /** Generic currency balances (CASH market). */
  cashOptions: SettlementAccountOption[]
}

/**
 * The portfolios a payslip can post to and the accounts it can pay into.
 * Fetches only while `enabled`.
 */
export function usePayslipAccounts(enabled: boolean): PayslipAccounts {
  const { data: portfoliosData } = useSWR(
    enabled ? portfoliosKey : null,
    simpleFetcher(portfoliosKey),
  )
  const { data: cashData } = useSWR(
    enabled ? cashKey : null,
    simpleFetcher(cashKey),
  )
  // Private cash-bearing assets held across the account: TRADE (brokerage
  // cash) and ACCOUNT (bank) categories. Mirrors trade-settlement so "Pay
  // into" can target a named private account, not just a currency balance.
  const { data: tradeAccountsData } = useSWR(
    enabled ? tradeAccountsKey : null,
    simpleFetcher(tradeAccountsKey),
  )
  const { data: bankAccountsData } = useSWR(
    enabled ? accountsKey : null,
    simpleFetcher(accountsKey),
  )

  const portfolios: Portfolio[] = useMemo(
    () => portfoliosData?.data ?? [],
    [portfoliosData],
  )
  const cashOptions = useMemo(
    () => toCashAssetOptions(toAssetArray(cashData?.data)),
    [cashData],
  )
  const accountOptions = useMemo(
    () => [
      ...toSettlementAccountOptions(toAssetArray(bankAccountsData?.data)),
      ...toSettlementAccountOptions(toAssetArray(tradeAccountsData?.data)),
    ],
    [bankAccountsData, tradeAccountsData],
  )
  return { portfolios, accountOptions, cashOptions }
}

interface SelectProps {
  id: string
  value: string
  onChange: (value: string) => void
  className?: string
  "aria-label"?: string
}

/** The portfolio a payslip posts to. */
export function PayslipPortfolioSelect({
  id,
  value,
  onChange,
  className,
  portfolios,
  "aria-label": ariaLabel,
}: SelectProps & { portfolios: Portfolio[] }): React.ReactElement {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      <option value="">{"Select a portfolio..."}</option>
      {portfolios.map((p) => (
        <option key={p.id} value={p.id}>
          {p.code} — {p.name}
        </option>
      ))}
    </select>
  )
}

/** The account a payslip pays into: named accounts, then currency balances. */
export function PayslipPayIntoSelect({
  id,
  value,
  onChange,
  className,
  accountOptions,
  cashOptions,
  "aria-label": ariaLabel,
}: SelectProps &
  Pick<PayslipAccounts, "accountOptions" | "cashOptions">): React.ReactElement {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      <option value="">{"Select a cash account..."}</option>
      {accountOptions.length > 0 && (
        <optgroup label="Accounts">
          {accountOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </optgroup>
      )}
      {cashOptions.length > 0 && (
        <optgroup label="Cash balances">
          {cashOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}
