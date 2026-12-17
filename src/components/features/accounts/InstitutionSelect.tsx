import React, { useId, useState } from "react"
import Alert from "@components/ui/Alert"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import { useInstitutions } from "@components/features/accounts/useInstitutions"
import { NO_INSTITUTION, cleanInstitutionName } from "@lib/assets/institutions"
import { toErrorMessage } from "@lib/formatters"

interface InstitutionSelectProps {
  /** The chosen institution's id; empty for none. */
  value: string
  onChange: (institutionId: string) => void
  disabled?: boolean
}

/**
 * Picks the institution a bank account or fund is held with, or none, and
 * adds a new one by name without leaving the form.
 */
export default function InstitutionSelect({
  value,
  onChange,
  disabled = false,
}: InstitutionSelectProps): React.ReactElement {
  const selectId = useId()
  const { institutions, error: loadError, add } = useInstitutions()
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const name = cleanInstitutionName(newName)

  const closeAdd = (): void => {
    setAdding(false)
    setNewName("")
    setAddError(null)
  }

  const handleAdd = async (): Promise<void> => {
    if (!name) return
    setIsSaving(true)
    setAddError(null)
    try {
      const created = await add(name)
      onChange(created.id)
      closeAdd()
    } catch (err) {
      setAddError(toErrorMessage(err, "Failed to add the institution"))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div>
      <label
        htmlFor={selectId}
        className="block text-sm font-medium text-gray-700 mb-1"
      >
        {"Institution"}
      </label>
      <div className="flex gap-2">
        <select
          id={selectId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled || !institutions}
          className={ASSET_FORM_INPUT_CLASS}
        >
          <option value="">{NO_INSTITUTION}</option>
          {institutions?.map((institution) => (
            <option key={institution.id} value={institution.id}>
              {institution.name}
            </option>
          ))}
        </select>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            disabled={disabled}
            className="shrink-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
          >
            {"Add new"}
          </button>
        )}
      </div>
      {adding && (
        <div className="mt-2 flex gap-2">
          <input
            type="text"
            aria-label="New institution name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Bank or fund house"
            disabled={isSaving}
            className={ASSET_FORM_INPUT_CLASS}
          />
          <button
            type="button"
            onClick={() => void handleAdd()}
            disabled={!name || isSaving}
            className="shrink-0 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
          >
            {isSaving ? "Adding..." : "Add"}
          </button>
          <button
            type="button"
            onClick={closeAdd}
            disabled={isSaving}
            className="shrink-0 rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            {"Cancel"}
          </button>
        </div>
      )}
      {(addError ?? loadError?.message) && (
        <Alert className="mt-2">{addError ?? loadError?.message}</Alert>
      )}
      <p className="mt-1 text-xs text-gray-500">
        {"The bank or fund house it is held with. Optional."}
      </p>
    </div>
  )
}
