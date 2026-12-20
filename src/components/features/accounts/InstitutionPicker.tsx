import React, { useState } from "react"
import type { Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import Dialog from "@components/ui/Dialog"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import {
  AddInstitutionFields,
  useAddInstitution,
  type AddInstitution,
} from "@components/features/accounts/AddInstitution"
import {
  choiceLabel,
  institutionGroups,
  institutionLabel,
  NO_INSTITUTION,
} from "@lib/assets/institutions"

/** The option that opens the add modal; never an institution's id. */
const ADD = "__add__"

/**
 * Names a new institution, with its country, and adds it. Stays open, with
 * the reason, when the add fails; mounted per opening, so it always starts
 * with no name and on [country].
 */
function AddInstitutionDialog({
  add,
  country,
  onAdded,
  onClose,
}: {
  add: AddInstitution
  /** The asset's country; undefined with no asset, for the user's own. */
  country: string | undefined
  onAdded: (institution: Institution) => void
  onClose: () => void
}): React.ReactElement {
  const adder = useAddInstitution(add, country)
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
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} />
          <Dialog.SubmitButton
            onClick={() => void handleAdd()}
            label="Add"
            loadingLabel="Adding..."
            isSubmitting={adder.isAdding}
            disabled={!adder.name || !adder.country}
            variant="blue"
          />
        </>
      }
    >
      {/* Enter adds here; it must not submit a form this sits inside. */}
      <div
        className="flex flex-col gap-2"
        onKeyDown={(e) => {
          if (e.key !== "Enter") return
          e.preventDefault()
          void handleAdd()
        }}
      >
        <AddInstitutionFields state={adder} />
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
  /**
   * Adds one by name and country; svc-data may answer with one that already
   * has both.
   */
  add: AddInstitution
  /**
   * The country a new one starts on: the asset's, as svc-data decided it
   * (empty when it could not). Left out with no asset: the user's own.
   */
  defaultCountry?: string
  disabled?: boolean
  id?: string
  "aria-label"?: string
  className?: string
}

/**
 * The dropdown of institutions: none, those the user's assets already name,
 * then the others under a heading per country, in svc-data's order. Its last
 * option adds one by name and country in a modal and selects what svc-data
 * answers with.
 */
export default function InstitutionPicker({
  value,
  onChange,
  institutions,
  add,
  defaultCountry,
  disabled = false,
  className = ASSET_FORM_INPUT_CLASS,
  ...select
}: InstitutionPickerProps): React.ReactElement {
  const [adding, setAdding] = useState(false)
  const groups = institutionGroups(institutions ?? [])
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
        {groups.map((group) => (
          // One country can head two runs, so the first id keys the group.
          <optgroup key={group.institutions[0].id} label={group.label}>
            {group.institutions.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {/* Used ones share a heading that names no country: theirs tells them apart. */}
                {institution.used
                  ? institutionLabel(institution)
                  : choiceLabel(institution)}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={ADD}>{"Add institution…"}</option>
      </select>
      {adding && (
        <AddInstitutionDialog
          add={add}
          country={defaultCountry}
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
