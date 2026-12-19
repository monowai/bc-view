import React, { useId, useState } from "react"
import type { Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import Dialog from "@components/ui/Dialog"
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
 * Names a new institution and adds it. Stays open, with the reason, when the
 * add fails; mounted per opening, so it always starts empty.
 */
function AddInstitutionDialog({
  add,
  onAdded,
  onClose,
}: {
  add: (name: string) => Promise<Institution>
  onAdded: (institution: Institution) => void
  onClose: () => void
}): React.ReactElement {
  const adder = useAddInstitution(add)
  const handleAdd = async (): Promise<void> => {
    const created = await adder.submit()
    if (created) onAdded(created)
  }
  return (
    <Dialog
      title="Add institution"
      onClose={onClose}
      maxWidth="sm"
      zClass="z-[60]"
      footer={<Dialog.CancelButton onClick={onClose} />}
    >
      {/* Enter adds here; it must not submit a form this sits inside. */}
      <div
        className="flex gap-2"
        onKeyDown={(e) => {
          if (e.key !== "Enter") return
          e.preventDefault()
          void handleAdd()
        }}
      >
        <AddInstitutionFields state={adder} onAdd={() => void handleAdd()} />
      </div>
      {adder.error && <Alert>{adder.error}</Alert>}
    </Dialog>
  )
}

/**
 * Picks the institution a bank account or fund is held with, or none, and
 * adds a new one by name in a modal over the form.
 */
export default function InstitutionSelect({
  value,
  onChange,
  disabled = false,
}: InstitutionSelectProps): React.ReactElement {
  const selectId = useId()
  const { institutions, error: loadError, add } = useInstitutions()
  const [adding, setAdding] = useState(false)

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
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={disabled}
          className={QUIET_BUTTON}
        >
          {"Add new"}
        </button>
      </div>
      {loadError && <Alert className="mt-2">{loadError.message}</Alert>}
      <p className="mt-1 text-xs text-gray-500">
        {"The bank or fund house it is held with. Optional."}
      </p>
      {adding && (
        <AddInstitutionDialog
          add={add}
          onAdded={(institution) => {
            onChange(institution.id)
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}
