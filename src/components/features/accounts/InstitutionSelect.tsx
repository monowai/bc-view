import React, { useId, useState } from "react"
import Alert from "@components/ui/Alert"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import {
  AddInstitutionFields,
  QUIET_BUTTON,
  useAddInstitution,
} from "@components/features/accounts/AddInstitution"
import { useInstitutions } from "@components/features/accounts/useInstitutions"
import { NO_INSTITUTION } from "@lib/assets/institutions"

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
  const adder = useAddInstitution(add)

  const closeAdd = (): void => {
    setAdding(false)
    adder.reset()
  }

  const handleAdd = async (): Promise<void> => {
    const created = await adder.submit()
    if (!created) return
    onChange(created.id)
    setAdding(false)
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
            className={QUIET_BUTTON}
          >
            {"Add new"}
          </button>
        )}
      </div>
      {adding && (
        <div className="mt-2 flex gap-2">
          <AddInstitutionFields
            state={adder}
            onAdd={() => void handleAdd()}
            disabled={disabled}
          />
          <button
            type="button"
            onClick={closeAdd}
            disabled={disabled || adder.isAdding}
            className="shrink-0 rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            {"Cancel"}
          </button>
        </div>
      )}
      {(adder.error ?? loadError?.message) && (
        <Alert className="mt-2">{adder.error ?? loadError?.message}</Alert>
      )}
      <p className="mt-1 text-xs text-gray-500">
        {"The bank or fund house it is held with. Optional."}
      </p>
    </div>
  )
}
