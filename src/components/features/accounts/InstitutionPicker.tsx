import React, { useState } from "react"
import type { Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import Dialog from "@components/ui/Dialog"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import {
  AddInstitutionFields,
  useAddInstitution,
} from "@components/features/accounts/AddInstitution"
import {
  choiceLabel,
  institutionChoices,
  NO_INSTITUTION,
} from "@lib/assets/institutions"

/** The option that opens the add modal; never an institution's id. */
const ADD = "__add__"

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

interface InstitutionPickerProps {
  /** The chosen institution's id; empty for none. */
  value: string
  onChange: (institutionId: string) => void
  /** In svc-data's order; undefined until loaded. */
  institutions: Institution[] | undefined
  /** Adds one by name; svc-data may answer with one that already has the name. */
  add: (name: string) => Promise<Institution>
  disabled?: boolean
  id?: string
  "aria-label"?: string
  className?: string
}

/**
 * The dropdown of institutions: none, those the user's assets already name,
 * then all the others, in svc-data's order. Its last option adds one by name
 * in a modal and selects what svc-data answers with.
 */
export default function InstitutionPicker({
  value,
  onChange,
  institutions,
  add,
  disabled = false,
  className = ASSET_FORM_INPUT_CLASS,
  ...select
}: InstitutionPickerProps): React.ReactElement {
  const [adding, setAdding] = useState(false)
  const { used, others } = institutionChoices(institutions ?? [])
  return (
    <>
      <select
        {...select}
        value={value}
        onChange={(e) =>
          e.target.value === ADD ? setAdding(true) : onChange(e.target.value)
        }
        disabled={disabled || !institutions}
        className={className}
      >
        <option value="">{NO_INSTITUTION}</option>
        {used.length > 0 && (
          <optgroup label="Used by you">
            {used.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {institution.name}
              </option>
            ))}
          </optgroup>
        )}
        {others.length > 0 && (
          <optgroup label="All institutions">
            {others.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {choiceLabel(institution)}
              </option>
            ))}
          </optgroup>
        )}
        <option value={ADD}>{"Add institution…"}</option>
      </select>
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
    </>
  )
}
