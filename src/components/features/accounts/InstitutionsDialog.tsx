import React, { useState } from "react"
import type { Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import Dialog from "@components/ui/Dialog"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import { LoadingBlock } from "@components/features/accounts/BulkEditParts"
import { useInstitutions } from "@components/features/accounts/useInstitutions"
import { cleanInstitutionName } from "@lib/assets/institutions"
import { toErrorMessage } from "@lib/formatters"

const FIELD =
  "w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-blue-600 focus:border-blue-600"
const QUIET_BUTTON =
  "shrink-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"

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
        className={FIELD}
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
  const [newName, setNewName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Institution | null>(null)
  const name = cleanInstitutionName(newName)

  /** Runs one change; true when it landed. */
  const run = async (
    change: () => Promise<unknown>,
    fallback: string,
  ): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      await change()
      return true
    } catch (err) {
      setError(toErrorMessage(err, fallback))
      return false
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = async (): Promise<void> => {
    if (!name) return
    if (await run(() => add(name), "Failed to add the institution"))
      setNewName("")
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
          <input
            type="text"
            aria-label="New institution name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Bank or fund house"
            disabled={busy}
            className={FIELD}
          />
          <button
            type="button"
            onClick={() => void handleAdd()}
            disabled={!name || busy}
            className="shrink-0 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
          >
            {"Add"}
          </button>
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
