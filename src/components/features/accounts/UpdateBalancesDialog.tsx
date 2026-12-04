import React, { useMemo, useState } from "react"
import useSwr from "swr"
import { Asset, Portfolio } from "types/beancounter"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import MathInput from "@components/ui/MathInput"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import { calculateCashAdjustment } from "@lib/trns/tradeUtils"
import {
  balanceAdjustmentTrn,
  balanceAdjustmentTypes,
  CashType,
} from "@lib/trns/cashFormHelpers"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { formatCurrency } from "@lib/formatters"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import { assetsKey, getAssetPositions } from "@utils/api/client/assets"
import { createTrns } from "@utils/api/client/trns"
import { readServerMessage } from "@utils/api/client/request"

interface UpdateBalancesDialogProps {
  accounts: Asset[]
  onClose: () => void
  onComplete: () => void
}

interface BalanceRow {
  key: string
  account: Asset
  portfolio: Portfolio
  currency: string
  balance: number
}

interface RowEdit {
  target: string
  chosenType: CashType["value"] | null
}

/** Every account × portfolio holding, by account name then portfolio name. */
async function loadRows(
  accounts: Asset[],
): Promise<{ rows: BalanceRow[]; notHeld: Asset[] }> {
  const held = await Promise.all(
    accounts.map(async (account) => {
      const response = await getAssetPositions(account.id)
      if (!response.ok) {
        throw new Error(`Failed to load balances for ${account.name}`)
      }
      const body: {
        data: { portfolio: Portfolio | null; balance: number }[]
      } = await response.json()
      // A composite balance has no portfolio to post to, so it is not a row.
      const positions = body.data.flatMap(({ portfolio, balance }) =>
        portfolio ? [{ portfolio, balance }] : [],
      )
      return { account, positions }
    }),
  )
  const rows = held
    .flatMap(({ account, positions }) =>
      positions.map((p) => ({
        key: `${account.id}:${p.portfolio.id}`,
        account,
        portfolio: p.portfolio,
        currency: getAssetCurrency(account),
        balance: p.balance,
      })),
    )
    .sort(
      (a, b) =>
        compareByName(a.account, b.account) ||
        compareByName(a.portfolio, b.portfolio),
    )
  const notHeld = held
    .filter(({ positions }) => positions.length === 0)
    .map(({ account }) => account)
  return { rows, notHeld }
}

/**
 * Sets the balance of every bank account in every portfolio that holds it, in one
 * pass. A changed row can record its movement as a deposit or income (interest), or a
 * withdrawal or deduction (a fee).
 */
const UpdateBalancesDialog: React.FC<UpdateBalancesDialogProps> = ({
  accounts,
  onClose,
  onComplete,
}) => {
  // Keyed by account ids, so a fresh array of the same accounts does not reload.
  const { data: loaded, error: loadError } = useSwr(
    [`${assetsKey}/balances`, ...accounts.map((a) => a.id)],
    () => loadRows(accounts),
    { revalidateOnFocus: false },
  )
  const rows = loaded?.rows
  const [edits, setEdits] = useState<Record<string, RowEdit>>({})
  const [showZero, setShowZero] = useState(false)
  // A row typed into stays shown, so no entered change is ever hidden.
  const shown = (rows ?? []).filter(
    (row) => showZero || row.balance !== 0 || row.key in edits,
  )
  const zeroCount = (rows ?? []).filter((row) => row.balance === 0).length
  const { isSubmitting, submitError, submitSuccess, handleSubmit } =
    useDialogSubmit({
      onSuccess: onComplete,
      autoCloseDelay: 1500,
      fallbackError: "Failed to update balances",
    })

  // Each changed row with the trn type that moves it to its target.
  const changes = useMemo(
    () =>
      (rows ?? []).flatMap((row) => {
        const edit = edits[row.key]
        const target = parseFloat(edit?.target ?? "")
        if (isNaN(target) || target === row.balance) return []
        const adjustment = calculateCashAdjustment(row.balance, target)
        const { options, type } = balanceAdjustmentTypes(
          adjustment.type === "DEPOSIT" ? "in" : "out",
          edit?.chosenType ?? null,
        )
        return [{ row, adjustment, options, type }]
      }),
    [rows, edits],
  )
  const changeByKey = new Map(changes.map((c) => [c.row.key, c]))

  const edit = (key: string, patch: Partial<RowEdit>): void =>
    setEdits((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { target: "", chosenType: null }), ...patch },
    }))

  // One request per portfolio, carrying that portfolio's changed rows.
  const handleApply = async (): Promise<void> => {
    await handleSubmit(async () => {
      const byPortfolio = new Map<string, Record<string, unknown>[]>()
      for (const { row, adjustment, type } of changes) {
        const trns = byPortfolio.get(row.portfolio.id) ?? []
        trns.push(
          balanceAdjustmentTrn({
            assetId: row.account.id,
            trnType: type,
            amount: adjustment.amount,
            currency: row.currency,
            comments: `Set ${row.account.name} balance to ${row.currency} ${adjustment.newBalance.toFixed(2)}`,
          }),
        )
        byPortfolio.set(row.portfolio.id, trns)
      }
      for (const [portfolioId, data] of byPortfolio) {
        const response = await createTrns({ portfolioId, data })
        if (!response.ok) {
          throw new Error(
            (await readServerMessage(response)) ?? "Failed to set balance",
          )
        }
      }
    })
  }

  return (
    <Dialog
      title={"Update Balances"}
      onClose={onClose}
      maxWidth="4xl"
      scrollable={true}
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} label={"Cancel"} />
          {!submitSuccess && (
            <Dialog.SubmitButton
              onClick={handleApply}
              label={
                changes.length === 0
                  ? "No changes"
                  : `Apply (${changes.length})`
              }
              loadingLabel={"Applying changes..."}
              isSubmitting={isSubmitting}
              disabled={changes.length === 0}
              variant="blue"
            />
          )}
        </>
      }
    >
      <p className="text-sm text-gray-600">
        {
          "Enter the new balance for each account. Record interest as Income and fees as a Deduction."
        }
      </p>

      {zeroCount > 0 && (
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <input
            id="show-zero-balances"
            type="checkbox"
            checked={showZero}
            onChange={(e) => setShowZero(e.target.checked)}
          />
          <label htmlFor="show-zero-balances">
            {`Show zero balances (${zeroCount})`}
          </label>
        </div>
      )}

      <Dialog.ErrorAlert
        message={submitError ?? (loadError ? loadError.message : null)}
      />

      {!rows ? (
        !loadError && (
          <div className="flex items-center justify-center py-8">
            <Spinner size="2xl" className="text-blue-600" label="Loading..." />
          </div>
        )
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr className="text-xs font-medium uppercase tracking-wider text-gray-500">
                <th className="px-3 py-2 text-left">{"Account"}</th>
                <th className="px-3 py-2 text-left">{"Portfolio"}</th>
                <th className="px-3 py-2 text-right">{"Current"}</th>
                <th className="px-3 py-2 text-right">{"New balance"}</th>
                <th className="px-3 py-2 text-left">{"Type"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {shown.map((row) => {
                const change = changeByKey.get(row.key)
                return (
                  <tr key={row.key}>
                    <td className="px-3 py-2 font-medium text-gray-900">
                      {row.account.name}
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      {row.portfolio.name}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                      {row.currency} {formatCurrency(row.balance)}
                    </td>
                    <td className="px-3 py-2">
                      <MathInput
                        aria-label={`New balance for ${row.account.name} in ${row.portfolio.name}`}
                        value={edits[row.key]?.target ?? ""}
                        onChange={(value) =>
                          edit(row.key, { target: String(value) })
                        }
                        onClear={() => edit(row.key, { target: "" })}
                        placeholder={formatCurrency(row.balance)}
                        className="w-36 text-right border-gray-300 rounded-md shadow-sm px-2 py-1 border focus:ring-blue-500 focus:border-blue-500"
                        disabled={isSubmitting || submitSuccess}
                      />
                    </td>
                    <td className="px-3 py-2 min-w-48">
                      {change && (
                        <SegmentedChoice
                          name={`trn-type-${row.key}`}
                          legend={`Transaction type for ${row.account.name} in ${row.portfolio.name}`}
                          value={change.type}
                          options={change.options}
                          onChange={(value) =>
                            edit(row.key, { chosenType: value })
                          }
                        />
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {loaded && loaded.notHeld.length > 0 && (
        <p className="text-xs text-gray-500">
          {`Not held in any portfolio: ${loaded.notHeld.map((a) => a.name).join(", ")}. Use Set Balances on the account to add it to one.`}
        </p>
      )}

      {submitSuccess && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
          <i className="fas fa-check-circle text-green-700 text-2xl mb-2"></i>
          <p className="text-green-700 font-medium">
            {`Updated ${changes.length} balance(s)`}
          </p>
        </div>
      )}
    </Dialog>
  )
}

export default UpdateBalancesDialog
