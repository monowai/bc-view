import React, { useState } from "react"
import type { Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import Dialog from "@components/ui/Dialog"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import { LoadingBlock } from "@components/features/accounts/BulkEditParts"
import { useInstitutions } from "@components/features/accounts/useInstitutions"
import {
  AddInstitutionFields,
  QUIET_BUTTON,
  useAddInstitution,
} from "@components/features/accounts/AddInstitution"
import { cleanInstitutionName } from "@lib/assets/institutions"
import { toErrorMessage } from "@lib/formatters"

/** One institution: its name to edit, and its delete. */
function InstitutionRow({
  institution,
  busy,
  onRename,
  onDelete,
}: {
  institution: Institution
  busy: boolean
  onRename: (name: string) => void
  onDelete: () => void
}): React.ReactElement {
  const [draft, setDraft] = useState(institution.name)
  const name = cleanInstitutionName(draft)
  return (
    <li className="flex gap-2">
      <input
        type="text"
        aria-label={`Name of ${institution.name}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        disabled={busy}
        className={ASSET_FORM_INPUT_CLASS}
      />
      <button
        type="button"
        aria-label={`Rename ${institution.name}`}
        onClick={() => name && onRename(name)}
        disabled={busy || !name || name === institution.name}
        className={QUIET_BUTTON}
      >
        {"Rename"}
      </button>
      <button
        type="button"
        aria-label={`Delete ${institution.name}`}
        onClick={onDelete}
        disabled={busy}
        className={`${QUIET_BUTTON} text-red-600`}
      >
        {"Delete"}
      </button>
    </li>
  )
}

/** The user's institutions: add one, rename one, delete one. */
export default function InstitutionsDialog({
  onClose,
}: {
  onClose: () => void
}): React.ReactElement {
  const {
    institutions,
    error: loadError,
    add,
    rename,
    remove,
  } = useInstitutions()
  const adder = useAddInstitution(add)
  const [changing, setChanging] = useState(false)
  const [changeError, setChangeError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Institution | null>(null)
  // One change at a time, and one failure on show: the latest.
  const busy = changing || adder.isAdding
  const error = changeError ?? adder.error

  /** Runs a rename or a delete. */
  const run = async (
    change: () => Promise<unknown>,
    fallback: string,
  ): Promise<void> => {
    setChanging(true)
    setChangeError(null)
    adder.clearError()
    try {
      await change()
    } catch (err) {
      setChangeError(toErrorMessage(err, fallback))
    } finally {
      setChanging(false)
    }
  }

  const handleAdd = (): void => {
    setChangeError(null)
    void adder.submit()
  }

  const handleDelete = async (institution: Institution): Promise<void> => {
    await run(() => remove(institution.id), "Failed to delete the institution")
    setDeleting(null)
  }

  return (
    <Dialog
      title={"Institutions"}
      onClose={onClose}
      maxWidth="lg"
      scrollable={true}
      footer={<Dialog.CancelButton onClick={onClose} label={"Close"} />}
    >
      <p className="text-sm text-gray-600">
        {
          "The banks and fund houses you hold accounts and funds with. Update values groups them by institution."
        }
      </p>

      {(error ?? loadError?.message) && (
        <Alert>{error ?? loadError?.message}</Alert>
      )}

      {!institutions ? (
        !loadError && <LoadingBlock />
      ) : institutions.length === 0 ? (
        <p className="text-sm text-gray-600">
          {
            "No institutions yet. Add one below, then choose it when you edit a bank account or fund."
          }
        </p>
      ) : (
        <ul className="space-y-2">
          {institutions.map((institution) => (
            <InstitutionRow
              // A rename gives the row its new name to start from.
              key={`${institution.id}:${institution.name}`}
              institution={institution}
              busy={busy}
              onRename={(newName) =>
                void run(
                  () => rename(institution.id, newName),
                  "Failed to rename the institution",
                )
              }
              onDelete={() => setDeleting(institution)}
            />
          ))}
        </ul>
      )}

      {institutions && (
        <div className="flex gap-2 border-t border-gray-200 pt-4">
          <AddInstitutionFields
            state={adder}
            onAdd={handleAdd}
            disabled={changing}
          />
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          message={"Its accounts and funds stay, with no institution."}
          confirmLabel={"Delete"}
          loadingLabel={"Deleting..."}
          isSubmitting={busy}
          variant="red"
          onConfirm={() => void handleDelete(deleting)}
          onCancel={() => setDeleting(null)}
          zClass="z-[60]"
        />
      )}
    </Dialog>
  )
}
