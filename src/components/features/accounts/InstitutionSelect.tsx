import React, { useId } from "react"
import Alert from "@components/ui/Alert"
import InstitutionPicker from "@components/features/accounts/InstitutionPicker"
import { useInstitutions } from "@components/features/accounts/useInstitutions"

interface InstitutionSelectProps {
  /** The chosen institution's id; empty for none. */
  value: string
  onChange: (institutionId: string) => void
  disabled?: boolean
}

/**
 * The institution field of an asset form: picks the one a bank account or
 * fund is held with, or none, or adds a new one by name and country.
 */
export default function InstitutionSelect({
  value,
  onChange,
  disabled = false,
}: InstitutionSelectProps): React.ReactElement {
  const selectId = useId()
  const { institutions, error: loadError, add } = useInstitutions()

  return (
    <div>
      <label
        htmlFor={selectId}
        className="block text-sm font-medium text-gray-700 mb-1"
      >
        {"Institution"}
      </label>
      <InstitutionPicker
        id={selectId}
        value={value}
        onChange={onChange}
        institutions={institutions}
        add={add}
        disabled={disabled}
      />
      {loadError && <Alert className="mt-2">{loadError.message}</Alert>}
      <p className="mt-1 text-xs text-gray-500">
        {"The bank or fund house it is held with. Optional."}
      </p>
    </div>
  )
}
