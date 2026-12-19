import React, { useState } from "react"
import type { Institution } from "types/beancounter"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import { cleanInstitutionName } from "@lib/assets/institutions"
import { COUNTRIES } from "@lib/countries"
import { toErrorMessage } from "@lib/formatters"

/** A secondary button beside an institution field. */
export const QUIET_BUTTON =
  "shrink-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"

/** Adds an institution by name and country (ISO alpha-2). */
export type AddInstitution = (
  name: string,
  country: string,
) => Promise<Institution>

export interface AddInstitutionState {
  newName: string
  setNewName: (name: string) => void
  /** The typed name, fit to save; null while it is blank. */
  name: string | null
  /** The chosen country's code; empty until one is chosen. */
  country: string
  setCountry: (code: string) => void
  isAdding: boolean
  error: string | null
  /** Adds the typed name; resolves to what was added, or undefined if it failed. */
  submit: () => Promise<Institution | undefined>
  clearError: () => void
}

/**
 * Adding an institution by name and country: what was typed and chosen, the
 * request, and its failure. The country starts on [initialCountry], if any.
 */
export function useAddInstitution(
  add: AddInstitution,
  initialCountry = "",
): AddInstitutionState {
  const [newName, setNewName] = useState("")
  const [country, setCountry] = useState(initialCountry)
  const [isAdding, setIsAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = cleanInstitutionName(newName)

  const submit = async (): Promise<Institution | undefined> => {
    // A second Enter while the first add runs must not add it twice.
    if (!name || !country || isAdding) return undefined
    setIsAdding(true)
    setError(null)
    try {
      const created = await add(name, country)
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
    country,
    setCountry,
    isAdding,
    error,
    submit,
    clearError: () => setError(null),
  }
}

/** Chooses a country by name; the empty choice stands for none chosen. */
export function CountrySelect({
  value,
  onChange,
  label,
  disabled = false,
  className = ASSET_FORM_INPUT_CLASS,
}: {
  value: string
  onChange: (code: string) => void
  label: string
  disabled?: boolean
  className?: string
}): React.ReactElement {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      required
      className={className}
    >
      <option value="">{"Choose a country"}</option>
      {COUNTRIES.map((country) => (
        <option key={country.code} value={country.code}>
          {country.name}
        </option>
      ))}
    </select>
  )
}

/** The new institution's name, its country and the Add button, side by side. */
export function AddInstitutionFields({
  state,
  onAdd,
  disabled = false,
  label = "New institution name",
  countryLabel = "Country",
}: {
  state: AddInstitutionState
  onAdd: () => void
  /** Something else is in flight, so none of them can be used. */
  disabled?: boolean
  /** What the name field is called. */
  label?: string
  /** What the country field is called. */
  countryLabel?: string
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
      <CountrySelect
        value={state.country}
        onChange={state.setCountry}
        label={countryLabel}
        disabled={busy}
      />
      <button
        type="button"
        onClick={onAdd}
        disabled={!state.name || !state.country || busy}
        className="shrink-0 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
      >
        {state.isAdding ? "Adding..." : "Add"}
      </button>
    </>
  )
}
