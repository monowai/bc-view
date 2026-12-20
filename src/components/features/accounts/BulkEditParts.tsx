import React, { useId } from "react"
import MathInput from "@components/ui/MathInput"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import { todayIso } from "@lib/formatters"
import { PriceEdit } from "@lib/assets/priceChanges"

export const FIELD_CLASS =
  "border-gray-300 rounded-md shadow-sm px-2 py-1 border focus:ring-blue-500 focus:border-blue-500"
export const AMOUNT_INPUT_CLASS = `w-32 text-right ${FIELD_CLASS}`
/** The quiet text button for a secondary action or link, with a visible focus ring. */
export const TEXT_BUTTON =
  "rounded text-sm text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:text-gray-400 disabled:no-underline dark:text-blue-400"
/** A flat card: the white surface a list sits on. */
export const CARD_CLASS = "bg-white shadow rounded-lg"
/** The yellow status pill for what is waiting on the user: Due, or a missing country. */
export const DUE_PILL =
  "rounded-full bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-700"

/** The checkbox that reveals zero balances, with how many there are. */
export function ShowZeroToggle({
  count,
  checked,
  onChange,
}: {
  count: number
  checked: boolean
  onChange: (checked: boolean) => void
}): React.ReactElement {
  const id = useId()
  return (
    <div className="flex items-center gap-2 text-sm text-gray-600">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id}>{`Show zero balances (${count})`}</label>
    </div>
  )
}

/**
 * The bar over an editable table: anything [leading] on the left, the Save button on
 * the right, and the save or load failure beneath.
 */
export function BulkSaveBar({
  label,
  count,
  isSaving,
  onSave,
  error,
  leading,
}: {
  label: string
  count: number
  isSaving: boolean
  onSave: () => void
  error: string | null
  leading?: React.ReactNode
}): React.ReactElement {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {leading}
        <button
          type="button"
          onClick={onSave}
          disabled={count === 0 || isSaving}
          className="ml-auto px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
        >
          {isSaving ? "Saving..." : count === 0 ? label : `${label} (${count})`}
        </button>
      </div>
      {error && <Alert className="p-3">{error}</Alert>}
    </>
  )
}

/** A new price and the date it applies from, as two table cells. */
export function PriceInputCells({
  label,
  edit,
  onEdit,
  disabled,
}: {
  /** The asset's name, as the inputs' accessible labels read it. */
  label: string
  edit: PriceEdit
  onEdit: (patch: Partial<PriceEdit>) => void
  disabled: boolean
}): React.ReactElement {
  return (
    <>
      <td className="px-4 py-2">
        <MathInput
          aria-label={`New price for ${label}`}
          value={edit.price}
          onChange={(value) => onEdit({ price: value ?? "" })}
          className={AMOUNT_INPUT_CLASS}
          disabled={disabled}
        />
      </td>
      <td className="px-4 py-2 min-w-48">
        <input
          type="date"
          aria-label={`Price date for ${label}`}
          value={edit.date}
          max={todayIso()}
          onChange={(e) => onEdit({ date: e.target.value })}
          className={FIELD_CLASS}
          disabled={disabled}
        />
      </td>
    </>
  )
}

/** The spinner shown while current balances or prices load. */
export function LoadingBlock(): React.ReactElement {
  return (
    <div className="flex items-center justify-center py-8">
      <Spinner size="2xl" className="text-blue-600" label="Loading..." />
    </div>
  )
}
