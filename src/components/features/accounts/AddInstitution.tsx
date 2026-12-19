import React, { useState } from "react"
import type { Institution } from "types/beancounter"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import { cleanInstitutionName } from "@lib/assets/institutions"
import { toErrorMessage } from "@lib/formatters"

/** A secondary button beside an institution field. */
export const QUIET_BUTTON =
  "shrink-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"

export interface AddInstitutionState {
  newName: string
  setNewName: (name: string) => void
  /** The typed name, fit to save; null while it is blank. */
  name: string | null
  isAdding: boolean
  error: string | null
  /** Adds the typed name; resolves to what was added, or undefined if it failed. */
  submit: () => Promise<Institution | undefined>
  clearError: () => void
}

/** Adding an institution by name: what was typed, the request, and its failure. */
export function useAddInstitution(
  add: (name: string) => Promise<Institution>,
): AddInstitutionState {
  const [newName, setNewName] = useState("")
  const [isAdding, setIsAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = cleanInstitutionName(newName)

  const submit = async (): Promise<Institution | undefined> => {
    // A second Enter while the first add runs must not add it twice.
    if (!name || isAdding) return undefined
    setIsAdding(true)
    setError(null)
    try {
      const created = await add(name)
      setNewName("")
      return created
    } catch (err) {
      setError(toErrorMessage(err, "Failed to add the institution"))
      return undefined
    } finally {
      setIsAdding(false)
    }
  }

  return {
    newName,
    setNewName,
    name,
    isAdding,
    error,
    submit,
    clearError: () => setError(null),
  }
}

/** The new institution's name and its Add button, side by side. */
export function AddInstitutionFields({
  state,
  onAdd,
  disabled = false,
  label = "New institution name",
}: {
  state: AddInstitutionState
  onAdd: () => void
  /** Something else is in flight, so neither can be used. */
  disabled?: boolean
  /** What the name field is called. */
  label?: string
}): React.ReactElement {
  const busy = disabled || state.isAdding
  return (
    <>
      <input
        type="text"
        aria-label={label}
        value={state.newName}
        onChange={(e) => state.setNewName(e.target.value)}
        placeholder="Bank or fund house"
        disabled={busy}
        className={ASSET_FORM_INPUT_CLASS}
      />
      <button
        type="button"
        onClick={onAdd}
        disabled={!state.name || busy}
        className="shrink-0 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
      >
        {state.isAdding ? "Adding..." : "Add"}
      </button>
    </>
  )
}
