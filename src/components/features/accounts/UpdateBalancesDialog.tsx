import React, { useState } from "react"
import { Asset } from "types/beancounter"
import Dialog from "@components/ui/Dialog"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import MathInput from "@components/ui/MathInput"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import {
  LoadingBlock,
  ShowZeroToggle,
} from "@components/features/accounts/BulkEditParts"
import { formatCurrency } from "@lib/formatters"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import { saveThenRefresh } from "@hooks/useBulkSave"
import {
  saveBalanceChanges,
  useBalanceEdits,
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
  const rows = loaded?.rows ?? []
  const {
    edits,
    edit,
    showZero,
    setShowZero,
    shown,
    zeroCount,
    changes,
    changeByKey,
  } = useBalanceEdits(rows)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [appliedCount, setAppliedCount] = useState(0)
  const { isSubmitting, submitError, submitSuccess, handleSubmit } =
    useDialogSubmit({
      onSuccess: onComplete,
      autoCloseDelay: 1500,
      fallbackError: "Failed to update balances",
    })

  // Every way out (Cancel, the X, Escape, the backdrop) asks before losing edits.
  const requestClose = (): void => {
    if (changes.length > 0 && !submitSuccess) setConfirmDiscard(true)
    else onClose()
  }

  const handleApply = async (): Promise<void> => {
    setAppliedCount(changes.length)
    await handleSubmit(() =>
      saveThenRefresh(() => saveBalanceChanges(changes), refresh),
    )
  }

  return (
    <Dialog
      title={"Update Balances"}
      onClose={requestClose}
      maxWidth="4xl"
      scrollable={true}
      footer={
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
      }
    >
      <p className="text-sm text-gray-600">
        {
          "Enter the new balance for each account. Record interest as Income and fees as a Deduction."
        }
      </p>

      {zeroCount > 0 && (
        <ShowZeroToggle
          count={zeroCount}
          checked={showZero}
          onChange={setShowZero}
        />
      )}

      <Dialog.ErrorAlert
        message={submitError ?? (loadError ? loadError.message : null)}
      />

      {!loaded ? (
        !loadError && <LoadingBlock />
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

      {confirmDiscard && (
        <ConfirmDialog
          title={"Unsaved changes"}
          message={`Discard ${changes.length} unsaved change(s)?`}
          confirmLabel={"Discard"}
          cancelLabel={"Keep editing"}
          variant="red"
          onConfirm={onClose}
          onCancel={() => setConfirmDiscard(false)}
          zClass="z-[60]"
        />
      )}
    </Dialog>
  )
}

export default UpdateBalancesDialog
