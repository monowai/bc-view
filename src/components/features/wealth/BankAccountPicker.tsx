import React from "react"
import useSWR from "swr"
import type { Portfolio } from "types/beancounter"
import type { SpendAccountRef } from "types/independence"
import type { SpendAccount } from "@components/features/wealth/useSpendLog"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { assetPositionsKey } from "@utils/api/client/assets"
import { portfoliosKey } from "@utils/api/client/portfolios"
import { activePortfolios, solePortfolioId } from "@lib/user/zenMode"

const SELECT =
  "rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-independence-500"

/** The portfolios holding an account; none until known. */
function useHolders(assetId: string): string[] {
  const key = assetId ? assetPositionsKey(assetId) : null
  const { data } = useSWR<{ data?: Array<{ portfolio?: { id: string } }> }>(
    key,
    simpleFetcher(key ?? ""),
  )
  return (data?.data ?? []).flatMap((p) =>
    p.portfolio ? [p.portfolio.id] : [],
  )
}

/**
 * Which bank account spend leaves, or a statement is of: one list wherever the spend log asks. Only
 * [accounts] in [currency] are offered, as spend is never converted. When that is not known (null),
 * all are, and [onCurrency] is told that of the one chosen. The portfolio holding the account is
 * chosen with it; the user picks when several do, or none does. A [fixed] choice is only shown.
 */
export default function BankAccountPicker({
  accounts,
  currency,
  value,
  fixed = false,
  onChange,
  onCurrency,
}: {
  accounts: SpendAccount[]
  currency: string | null
  value: SpendAccountRef
  fixed?: boolean
  onChange: (value: SpendAccountRef) => void
  onCurrency?: (currency: string) => void
}): React.ReactElement {
  const { data, error } = useSWR<{ data: Portfolio[] }>(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )
  const all = data?.data ?? []
  // A recorded choice still names its portfolio once that is archived.
  const portfolios = fixed ? all : activePortfolios(all)
  const holders = useHolders(value.cashAssetId)
  const holding = portfolios.filter((p) => holders.includes(p.id))
  // An account held somewhere is never debited in a portfolio that does not hold it.
  const choices = fixed || holding.length === 0 ? portfolios : holding
  const offered = accounts.filter(
    (a) => currency === null || a.currency === currency,
  )
  const suggested = holding[0]?.id ?? solePortfolioId(portfolios)
  React.useEffect(() => {
    if (!fixed && value.cashAssetId && !value.portfolioId && suggested)
      onChange({ ...value, portfolioId: suggested })
  }, [fixed, value, suggested, onChange])

  if (offered.length === 0)
    return (
      <p className="text-sm text-amber-700">
        You have no bank account{currency && ` in ${currency}`}. Add one under
        Accounts first.
      </p>
    )
  if (error && !data)
    return (
      <p className="text-sm text-loss">
        Could not look up your portfolios. Try again later.
      </p>
    )
  return (
    <fieldset
      disabled={fixed}
      className="flex flex-wrap items-center gap-3 text-sm text-gray-700"
    >
      <legend className="sr-only">Bank account</legend>
      <label className="flex items-center gap-2">
        Account
        <select
          id="spend-account"
          value={value.cashAssetId}
          onChange={(e) => {
            const chosen = offered.find((a) => a.id === e.target.value)
            onChange({ cashAssetId: chosen?.id ?? "", portfolioId: "" })
            if (currency === null && chosen) onCurrency?.(chosen.currency)
          }}
          className={SELECT}
        >
          <option value="">Choose an account</option>
          {offered.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </label>
      {portfolios.length > 1 && (
        <label className="flex items-center gap-2">
          Portfolio
          <select
            id="spend-account-portfolio"
            value={value.portfolioId}
            onChange={(e) =>
              onChange({ ...value, portfolioId: e.target.value })
            }
            className={SELECT}
          >
            <option value="">Choose a portfolio</option>
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {data && portfolios.length === 0 && (
        <p className="w-full text-amber-700">Add a portfolio first.</p>
      )}
    </fieldset>
  )
}
