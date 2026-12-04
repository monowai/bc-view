import React, { useState } from "react"
import { Asset } from "types/beancounter"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import MathInput from "@components/ui/MathInput"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import { formatCurrency } from "@lib/formatters"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import {
  BalanceEdit,
  balanceChanges,
  saveBalanceChanges,
  shownBalanceRows,
  useBalanceRows,
} from "@lib/assets/balanceChanges"

interface UpdateBalancesDialogProps {
  accounts: Asset[]
  onClose: () => void
  onComplete: () => void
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
  const { loaded, error: loadError, refresh } = useBalanceRows(accounts)
  const rows = loaded?.rows
  const [edits, setEdits] = useState<Record<string, BalanceEdit>>({})
  const [showZero, setShowZero] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [appliedCount, setAppliedCount] = useState(0)
  // A row typed into stays shown, so no entered change is ever hidden.
  const shown = shownBalanceRows(rows ?? [], edits, showZero)
  const zeroCount = (rows ?? []).filter((row) => row.balance === 0).length
  const { isSubmitting, submitError, submitSuccess, handleSubmit } =
    useDialogSubmit({
      onSuccess: onComplete,
      autoCloseDelay: 1500,
      fallbackError: "Failed to update balances",
    })

  const changes = balanceChanges(rows ?? [], edits)
  const changeByKey = new Map(changes.map((c) => [c.row.key, c]))

  // Every way out (Cancel, the X, Escape, the backdrop) asks before losing edits.
  const requestClose = (): void => {
    if (changes.length > 0 && !submitSuccess) setConfirmDiscard(true)
    else onClose()
  }

  const edit = (key: string, patch: Partial<BalanceEdit>): void =>
    setEdits((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { target: "", chosenType: null }), ...patch },
    }))

  const handleApply = async (): Promise<void> => {
    setAppliedCount(changes.length)
    await handleSubmit(async () => {
      try {
        await saveBalanceChanges(changes)
      } finally {
        // Reread either way: a portfolio that saved then matches its new balance,
        // so it is no longer a change and a retry cannot post it twice.
        await refresh().catch(() => undefined)
      }
    })
  }

  return (
    <Dialog
      title={"Update Balances"}
      onClose={requestClose}
      maxWidth="4xl"
      scrollable={true}
      footer={
        confirmDiscard ? (
          <>
            <span role="alert" className="mr-auto text-sm text-gray-700">
              {`Discard ${changes.length} unsaved change(s)?`}
            </span>
            <Dialog.CancelButton
              onClick={() => setConfirmDiscard(false)}
              label={"Keep editing"}
            />
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded text-white bg-red-600 hover:bg-red-700"
            >
              {"Discard"}
            </button>
          </>
        ) : (
          <>
            <Dialog.CancelButton onClick={requestClose} label={"Cancel"} />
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
        )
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
                        value={edits[row.key]?.target ?? row.balance}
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
            {`Updated ${appliedCount} balance(s)`}
          </p>
        </div>
      )}
    </Dialog>
  )
}

export default UpdateBalancesDialog
