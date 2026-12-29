import React, { useState } from "react"
import useSWR, { useSWRConfig } from "swr"
import type { Asset, Portfolio } from "types/beancounter"
import type { SpendAccountRef } from "types/independence"
import type { SpendAccount } from "@components/features/wealth/useSpendLog"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  PayslipPortfolioSelect,
  useHoldingPortfolioIds,
} from "@components/features/independence/PayslipAccountSelects"
import { accountsKey, createAssets } from "@utils/api/client/assets"
import { createPortfolios, portfoliosKey } from "@utils/api/client/portfolios"
import { dataOrThrow } from "@utils/api/client/request"
import {
  FALLBACK_CURRENCY,
  newPortfolioFor,
} from "@components/features/brokers/statementImport/newPortfolio"
import CreateInline from "./CreateInline"
import { newBankAccountRequest } from "./newBankAccount"
import { useAccountNumbers } from "@hooks/useAccountNumbers"
import { sameAccountNumber } from "@lib/assets/accountNumber"
import { activePortfolios, solePortfolioId } from "@lib/user/zenMode"

const SELECT =
  "min-w-0 max-w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-independence-500"

const NEW =
  "shrink-0 rounded px-2 py-1 font-medium text-independence-700 hover:bg-independence-50 disabled:opacity-50"

/**
 * Which bank account spend leaves, or a statement is of: one list wherever the spend log asks. Only
 * [accounts] in [currency] are offered, as spend is never converted. When that is not known (null),
 * all are, and [onCurrency] is told that of the one chosen. The one portfolio
 * holding the account is taken without asking, or the user's only one when none does; the user picks
 * when several hold it, or none of several does. An account or a portfolio that is missing can be
 * created here, and is then the one chosen. A [fixed] choice is only shown. The one
 * account recorded with the statement's [accountNumber] is chosen until the user chooses another.
 */
export default function BankAccountPicker({
  accounts,
  currency,
  value,
  fixed = false,
  suggestedName,
  accountNumber,
  onChange,
  onCurrency,
}: {
  accounts: SpendAccount[]
  currency: string | null
  value: SpendAccountRef
  fixed?: boolean
  /** What a new account is called unless the user says otherwise. */
  suggestedName?: string
  /** The whole number of the statement's account, when it prints one. */
  accountNumber?: string | null
  onChange: (value: SpendAccountRef) => void
  onCurrency?: (currency: string) => void
}): React.ReactElement {
  const { data, error } = useSWR<{ data: Portfolio[] }>(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )
  const { mutate } = useSWRConfig()
  const [creating, setCreating] = useState<"account" | "portfolio" | null>(null)
  const all = data?.data ?? []
  // A recorded choice still names its portfolio once that is archived.
  const portfolios = fixed ? all : activePortfolios(all)
  const holders = useHoldingPortfolioIds(fixed ? "" : value.cashAssetId)
  const holding = portfolios.filter((p) => holders.ids?.includes(p.id))
  // An account held somewhere is never debited in a portfolio that does not hold it.
  const choices = fixed || holding.length === 0 ? portfolios : holding
  const offered = accounts.filter(
    (a) => fixed || currency === null || a.currency === currency,
  )
  const noPortfolio = data !== undefined && portfolios.length === 0
  // The portfolio there is nothing to ask about: none is taken before it is known who holds the account.
  const settled =
    holders.ids &&
    (holding.length === 0
      ? solePortfolioId(portfolios)
      : holding.length === 1
        ? holding[0].id
        : "")
  const asksPortfolio = fixed
    ? portfolios.length > 1
    : settled === "" && portfolios.length > 0
  // One that no portfolio holds can go into a new one; with no portfolio at all, there is nothing to wait for.
  const canAddPortfolio =
    !fixed && (noPortfolio || (asksPortfolio && holding.length === 0))
  React.useEffect(() => {
    // Replaces an earlier choice too: a portfolio not shown could not be put right by the user.
    if (!fixed && value.cashAssetId && settled && value.portfolioId !== settled)
      onChange({ ...value, portfolioId: settled })
  }, [fixed, value, settled, onChange])

  const chooseAccount = (cashAssetId: string, ccy?: string): void => {
    onChange({ cashAssetId, portfolioId: "" })
    if (currency === null && ccy) onCurrency?.(ccy)
  }

  const { numbers, save: saveNumber } = useAccountNumbers()
  const numbered = accountNumber
    ? offered.filter((a) => {
        const kept = numbers?.[a.id]
        return kept && sameAccountNumber(kept, accountNumber)
      })
    : []
  // One number can be that of an account in each of several currencies: the user then says which.
  const known = !fixed && numbered.length === 1 ? numbered[0] : null
  const chosenId = value.cashAssetId
  const chooseKnown = React.useEffectEvent(() => {
    if (known && !chosenId) chooseAccount(known.id, known.currency)
  })
  const knownId = known?.id
  React.useEffect(() => chooseKnown(), [knownId, chosenId])

  const createAccount = async (name: string, ccy: string): Promise<void> => {
    const res = await createAssets(newBankAccountRequest(name, ccy))
    // svc-data refuses a code in use without saying so.
    if (res.status >= 400 && res.status < 500)
      throw new Error(
        "The account could not be created. If you already have one with this name, use another.",
      )
    const made = await dataOrThrow<Record<string, Asset>>(
      res,
      "The account could not be created.",
    )
    const [{ id }] = Object.values(made)
    // Not kept, it is tried again when the statement is recorded.
    if (accountNumber) await saveNumber(id, accountNumber).catch(() => {})
    // Listed at once, so that it can be shown as chosen.
    await mutate(
      accountsKey,
      (now?: { data: Record<string, Asset> }) =>
        now && { data: { ...now.data, ...made } },
    )
    setCreating(null)
    chooseAccount(id, ccy)
  }

  const createPortfolio = async (name: string, ccy: string): Promise<void> => {
    const codes = all.map((p) => p.code)
    const [made] = await dataOrThrow<Portfolio[]>(
      await createPortfolios({
        data: [{ ...newPortfolioFor({ name }, codes, ccy), base: ccy }],
      }),
      "The portfolio could not be created.",
    )
    await mutate(
      portfoliosKey,
      (now?: { data: Portfolio[] }) => now && { data: [...now.data, made] },
    )
    setCreating(null)
    onChange({ ...value, portfolioId: made.id })
  }

  if ((error && !data) || holders.failed)
    return (
      <p className="text-sm text-loss">
        Could not look up your portfolios. Try again later.
      </p>
    )
  const usual =
    currency ??
    accounts.find((a) => a.id === value.cashAssetId)?.currency ??
    portfolios[0]?.currency.code ??
    FALLBACK_CURRENCY
  return (
    <div className="flex flex-col gap-3">
      <fieldset
        disabled={fixed || creating !== null}
        className="flex flex-wrap items-center gap-3 text-sm text-gray-700"
      >
        <legend className="sr-only">Bank account</legend>
        {offered.length === 0 && !fixed && (
          <p className="text-amber-700">
            You have no bank account{currency && ` in ${currency}`} yet.
          </p>
        )}
        <div className="flex items-center gap-1">
          {(offered.length > 0 || fixed) && (
            <label className="flex min-w-0 items-center gap-2">
              Account
              <select
                id="spend-account"
                value={value.cashAssetId}
                onChange={(e) => {
                  const chosen = offered.find((a) => a.id === e.target.value)
                  chooseAccount(chosen?.id ?? "", chosen?.currency)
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
          )}
          {!fixed && (
            <NewButton
              label="New account"
              short={offered.length > 0}
              onClick={() => setCreating("account")}
            />
          )}
        </div>
        {noPortfolio && (
          <p className="text-amber-700">You have no portfolio yet.</p>
        )}
        {(asksPortfolio || canAddPortfolio) && (
          <div className="flex items-center gap-1">
            {asksPortfolio && (
              <label className="flex min-w-0 items-center gap-2">
                Portfolio
                <PayslipPortfolioSelect
                  id="spend-account-portfolio"
                  value={value.portfolioId}
                  onChange={(portfolioId) =>
                    onChange({ ...value, portfolioId })
                  }
                  className={SELECT}
                  portfolios={choices}
                />
              </label>
            )}
            {canAddPortfolio && (
              <NewButton
                label="New portfolio"
                short={asksPortfolio}
                onClick={() => setCreating("portfolio")}
              />
            )}
          </div>
        )}
      </fieldset>
      {!fixed && accountNumber && numbers && chosenId && !creating && (
        <NumberCheck printed={accountNumber} kept={numbers[chosenId]} />
      )}
      {creating === "account" && (
        <CreateInline
          title="New bank account"
          suggestedName={suggestedName}
          suggestedCurrency={usual}
          currencyFixed={currency !== null}
          currencyHelp="The currency the account is kept in."
          note={
            accountNumber
              ? `Account number ${accountNumber} is kept with it.`
              : undefined
          }
          onCreate={createAccount}
          onCancel={() => setCreating(null)}
        />
      )}
      {creating === "portfolio" && (
        <CreateInline
          title="New portfolio"
          suggestedCurrency={usual}
          onCreate={createPortfolio}
          onCancel={() => setCreating(null)}
        />
      )}
    </div>
  )
}

/** Makes what the list beside it lacks: just "New" there, its whole [label] when there is no list. */
function NewButton({
  label,
  short,
  onClick,
}: {
  label: string
  short: boolean
  onClick: () => void
}): React.ReactElement {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={NEW}>
      {short ? "New" : label}
    </button>
  )
}

/** What the statement's number says of the account chosen: that it is another's, or is to be kept with it. */
function NumberCheck({
  printed,
  kept,
}: {
  printed: string
  kept: string | undefined
}): React.ReactElement | null {
  if (!kept)
    return (
      <p className="text-sm text-gray-600">
        Account number {printed} is kept with this account when you record the
        statement.
      </p>
    )
  if (sameAccountNumber(kept, printed)) return null
  return (
    <p role="alert" className="text-sm text-amber-700">
      This statement is of account {printed}, but this account is {kept}. Check
      that you chose the right one.
    </p>
  )
}
