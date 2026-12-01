import React, { useState } from "react"
import useSwr, { useSWRConfig } from "swr"
import type { Portfolio } from "types/beancounter"
import type { SpendAccountRef } from "types/independence"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { portfoliosKey } from "@utils/api/client/portfolios"
import { getAssetPositions } from "@utils/api/client/assets"
import {
  isSpendKey,
  updateIndependenceSettings,
} from "@utils/api/client/independence"
import { zenSolePortfolio } from "@lib/user/zenMode"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import type { SpendAccount } from "@components/features/wealth/useSpendLog"

const SELECT_CLS =
  "w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-independence-500"

/** Account id → the ids of the portfolios holding it. */
type Holdings = Record<string, string[]>

/** Where each account is held, every lookup in flight at once. */
async function fetchHoldings(accountIds: string[]): Promise<Holdings> {
  const held = await Promise.all(
    accountIds.map(async (id) => {
      const res = await getAssetPositions(id)
      if (!res.ok) throw new Error(`Where-held lookup failed: ${res.status}`)
      const body: { data?: Array<{ portfolio?: { id: string } }> } =
        await res.json()
      const ids = (body.data ?? []).flatMap((p) =>
        p.portfolio ? [p.portfolio.id] : [],
      )
      return [id, ids] as const
    }),
  )
  return Object.fromEntries(held)
}

/** The user's portfolios, those holding a bank account first. */
function rankPortfolios(
  portfolios: Portfolio[],
  holdings: Holdings,
): Portfolio[] {
  const holding = new Set(Object.values(holdings).flat())
  return [
    ...portfolios.filter((p) => holding.has(p.id)),
    ...portfolios.filter((p) => !holding.has(p.id)),
  ]
}

/** The accounts a portfolio may debit: those it holds and those nothing holds. */
function accountsFor(
  portfolioId: string,
  accounts: SpendAccount[],
  holdings: Holdings,
): SpendAccount[] {
  return accounts.filter((a) => {
    const held = holdings[a.id] ?? []
    return held.length === 0 || held.includes(portfolioId)
  })
}

/** The one choice when there is exactly one, else nothing. */
const onlyOne = <T extends { id: string }>(items: T[]): string =>
  items.length === 1 ? items[0].id : ""

const label = (a: SpendAccount): string => `${a.name} (${a.currency})`

interface SpendAccountStepProps {
  /** The user's bank accounts, in any currency. */
  accounts: SpendAccount[]
  /** The month's spend currency: svc-retire debits only an account in it. */
  currency: string
  /** The account to open on, when changing one already chosen. */
  current: SpendAccountRef | null
  /** Returns to the form without changing the account; absent before one is chosen. */
  onBack?: () => void
  /** The account is saved and the sheets refreshed. */
  onChosen: (account: SpendAccountRef) => void
}

/**
 * Asks which bank account expenses come from, before any are recorded, and
 * keeps it in the user's retirement settings. In zen mode there is one
 * portfolio, so only the account is asked for. Otherwise the user's bank
 * accounts are looked up to find the portfolios holding them, and the
 * portfolio is asked for first. Only accounts in the month's spend currency
 * are offered: svc-retire refuses a debit from any other. Shown in place of
 * the month's entry grid, so the History tab stays open.
 */
export default function SpendAccountStep({
  accounts: bankAccounts,
  currency,
  current,
  onBack,
  onChosen,
}: SpendAccountStepProps): React.ReactElement {
  // No FX: the withdrawal must equal the recorded total.
  const accounts = bankAccounts.filter((a) => a.currency === currency)
  const { preferences } = useUserPreferences()
  const { mutate } = useSWRConfig()
  const { data: portfolioData, error: portfoliosError } = useSwr<{
    data: Portfolio[]
  }>(portfoliosKey, simpleFetcher(portfoliosKey))
  const allPortfolios = portfolioData?.data ?? []
  const portfolios = allPortfolios.filter((p) => p.active !== false)
  const zen = portfolioData
    ? zenSolePortfolio(allPortfolios, preferences)
    : null
  const holdingsKey =
    portfolioData && !zen && accounts.length > 0
      ? ["spend-account-holdings", ...accounts.map((a) => a.id)]
      : null
  const { data: holdings, error: holdingsError } = useSwr<Holdings>(
    holdingsKey,
    () => fetchHoldings(accounts.map((a) => a.id)),
  )
  const [portfolioPick, setPortfolioPick] = useState<string | null>(null)
  const [accountPick, setAccountPick] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ranked = holdings ? rankPortfolios(portfolios, holdings) : []
  const heldIn = ranked.filter((p) =>
    Object.values(holdings ?? {}).some((ids) => ids.includes(p.id)),
  )
  const portfolioId =
    zen?.id ??
    portfolioPick ??
    (ranked.some((p) => p.id === current?.portfolioId)
      ? (current?.portfolioId as string)
      : onlyOne(heldIn))
  const offered = zen
    ? accounts
    : holdings && portfolioId
      ? accountsFor(portfolioId, accounts, holdings)
      : []
  const cashAssetId =
    accountPick ??
    (offered.some((a) => a.id === current?.cashAssetId)
      ? (current?.cashAssetId as string)
      : onlyOne(offered))
  const chosen = offered.some((a) => a.id === cashAssetId) ? cashAssetId : ""

  const save = async (): Promise<void> => {
    const spendAccount = { portfolioId, cashAssetId: chosen }
    setSaving(true)
    setError(null)
    try {
      const res = await updateIndependenceSettings({ spendAccount })
      if (!res.ok) throw new Error(`Saving the account failed: ${res.status}`)
      // Every sheet carries the account: refetch before showing the form.
      await mutate(isSpendKey)
      onChosen(spendAccount)
    } catch {
      setError("Could not save the account. Try again later.")
      setSaving(false)
    }
  }

  const loading =
    accounts.length > 0 &&
    !portfoliosError &&
    !holdingsError &&
    (!portfolioData || (holdingsKey !== null && !holdings))
  const failed = accounts.length > 0 && (portfoliosError || holdingsError)
  const canSave = accounts.length > 0 && !loading && !failed

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="font-medium text-gray-900">
        Which bank account do your expenses come from?
      </p>
      {bankAccounts.length === 0 ? (
        <p className="text-gray-600">Add a bank account to record expenses</p>
      ) : accounts.length === 0 ? (
        <p className="text-gray-600">
          Add a {currency} bank account to record expenses
        </p>
      ) : failed ? (
        <p className="text-loss">
          Could not look up your bank accounts. Try again later.
        </p>
      ) : loading ? (
        <Spinner label="Loading…" />
      ) : (
        <>
          <Dialog.ErrorAlert message={error} />
          {!zen && (
            <label className="flex flex-col gap-1 text-gray-700">
              Portfolio
              <select
                aria-label="Portfolio"
                value={portfolioId}
                onChange={(e) => {
                  setPortfolioPick(e.target.value)
                  setAccountPick(null)
                }}
                className={SELECT_CLS}
              >
                {portfolioId === "" && (
                  <option value="">Choose a portfolio</option>
                )}
                {ranked.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code}
                  </option>
                ))}
              </select>
            </label>
          )}
          {portfolioId !== "" && (
            <label className="flex flex-col gap-1 text-gray-700">
              Bank account
              <select
                aria-label="Bank account"
                value={chosen}
                onChange={(e) => setAccountPick(e.target.value)}
                className={SELECT_CLS}
              >
                {chosen === "" && <option value="">Choose an account</option>}
                {offered.map((a) => (
                  <option key={a.id} value={a.id}>
                    {label(a)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {portfolioId !== "" && offered.length === 0 && (
            <p className="text-gray-600">
              No bank account can be debited in this portfolio.
            </p>
          )}
        </>
      )}
      {(onBack || canSave) && (
        <div className="flex justify-end gap-2">
          {onBack && <Dialog.CancelButton onClick={onBack} label="Back" />}
          {canSave && (
            <Dialog.SubmitButton
              onClick={save}
              label="Use this account"
              loadingLabel="Saving…"
              isSubmitting={saving}
              disabled={portfolioId === "" || chosen === ""}
              variant="green"
            />
          )}
        </div>
      )}
    </div>
  )
}
