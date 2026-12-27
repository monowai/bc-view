import React, { useId, useState } from "react"
import Dialog from "@components/ui/Dialog"
import { INPUT_CLS } from "@utils/ui/formClasses"

const MAX_NAME = 100

interface NewCategoryDialogProps {
  currency: string
  /** The names the budget already has. */
  taken: string[]
  /** Saves the category; answers why it could not, or null once saved. */
  onSave: (name: string, monthlyAmount: number) => Promise<string | null>
  onClose: () => void
}

/** Names and budgets a category of the owner's own. Nothing is kept until Save. */
export default function NewCategoryDialog({
  currency,
  taken,
  onSave,
  onClose,
}: NewCategoryDialogProps): React.ReactElement {
  const id = useId()
  const [name, setName] = useState("")
  const [amount, setAmount] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = name.trim()
  const figure = parseFloat(amount)
  const existing = taken.find((t) => t.toLowerCase() === trimmed.toLowerCase())
  const ready = Boolean(trimmed) && !existing && figure > 0 && !saving

  const save = async (): Promise<void> => {
    if (!ready) return
    setSaving(true)
    const failure = await onSave(trimmed, figure)
    if (failure === null) {
      onClose()
      return
    }
    setError(failure)
    setSaving(false)
  }

  const saveOnEnter = (e: React.KeyboardEvent): void => {
    // An Enter that ends IME composition belongs to the text being typed.
    if (e.key === "Enter" && !e.nativeEvent.isComposing) void save()
  }

  const message = existing ? `Your budget already has ${existing}` : error

  return (
    <Dialog
      title="New budget category"
      onClose={onClose}
      maxWidth="sm"
      zClass="z-[60]"
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} />
          <Dialog.SubmitButton
            onClick={save}
            label="Save"
            loadingLabel="Saving..."
            isSubmitting={saving}
            disabled={!ready}
            variant="blue"
          />
        </>
      }
    >
      <div>
        <label
          htmlFor={`${id}-name`}
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Name
        </label>
        <input
          id={`${id}-name`}
          type="text"
          maxLength={MAX_NAME}
          autoComplete="off"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setError(null)
          }}
          onKeyDown={saveOnEnter}
          className={INPUT_CLS}
        />
      </div>
      <div>
        <label
          htmlFor={`${id}-amount`}
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Monthly budget ({currency})
        </label>
        <input
          id={`${id}-amount`}
          type="number"
          min={0}
          step="any"
          placeholder="0"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value)
            setError(null)
          }}
          onKeyDown={saveOnEnter}
          className={`${INPUT_CLS} text-right font-mono tabular-nums`}
        />
      </div>
      {message && (
        <div role="alert">
          <Dialog.ErrorAlert message={message} />
        </div>
      )}
    </Dialog>
  )
}
