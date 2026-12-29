import React, { useState } from "react"
import CurrencySelect from "@components/features/brokers/statementImport/CurrencySelect"
import { toErrorMessage } from "@lib/formatters"
import { INPUT_CLS_COMPACT } from "@utils/ui/formClasses"

const FIELD = `w-full ${INPUT_CLS_COMPACT}`

/** Longer than any account or portfolio needs to be called. */
const MAX_NAME = 50

/**
 * Makes what a list does not offer yet, beside that list: its name and its currency, which is only
 * shown when it is [currencyFixed], and a [note] on what else is kept. [onCreate] throws the reason when it cannot be made.
 */
export default function CreateInline({
  title,
  suggestedName = "",
  suggestedCurrency,
  currencyFixed = false,
  currencyHelp,
  note,
  onCreate,
  onCancel,
}: {
  title: string
  suggestedName?: string
  suggestedCurrency: string
  currencyFixed?: boolean
  currencyHelp?: string
  note?: string
  onCreate: (name: string, currency: string) => Promise<void>
  onCancel: () => void
}): React.ReactElement {
  const id = React.useId()
  const [name, setName] = useState(suggestedName)
  const [currency, setCurrency] = useState(suggestedCurrency)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async (): Promise<void> => {
    setCreating(true)
    setError(null)
    try {
      await onCreate(name.trim(), currency)
    } catch (err) {
      setError(toErrorMessage(err, `${title} could not be created.`))
      setCreating(false)
    }
  }

  return (
    <section
      aria-label={title}
      className="flex max-w-md flex-col gap-3 rounded-lg border border-gray-200 p-3 text-sm"
    >
      <h4 className="font-semibold text-gray-900">{title}</h4>
      <label className="flex flex-col gap-1 text-xs font-medium text-gray-700">
        Name
        <input
          type="text"
          autoFocus
          // The name of an account, not of a person: password managers are not to fill it.
          autoComplete="off"
          data-1p-ignore
          maxLength={MAX_NAME}
          value={name}
          disabled={creating}
          onChange={(e) => setName(e.target.value)}
          className={FIELD}
        />
      </label>
      {currencyFixed ? (
        <p className="text-xs text-gray-600">Currency: {currency}</p>
      ) : (
        <CurrencySelect
          id={`${id}-currency`}
          value={currency}
          disabled={creating}
          className={FIELD}
          help={currencyHelp}
          onChange={setCurrency}
        />
      )}
      {note && <p className="text-xs text-gray-600">{note}</p>}
      {error && (
        <p role="alert" className="text-sm text-loss">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={creating}
          className="rounded px-3 py-1 text-gray-700 hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void create()}
          disabled={creating || !name.trim()}
          className="rounded bg-independence-600 px-3 py-1 font-medium text-white hover:bg-independence-700 disabled:opacity-50"
        >
          {creating ? "Creating…" : "Create"}
        </button>
      </div>
    </section>
  )
}
