import React, { useId, useState } from "react"
import { useCurrencies } from "@lib/hooks/useDisplayCurrencyConversion"
import type { StatementProposal } from "types/independence"

interface UnknownCardProps {
  /** An unbilled read whose file does not say its currency, or the card of every line. */
  proposal: StatementProposal
  /** The spend log's currency, offered when the file does not say its own. */
  defaultCurrency: string
  disabled: boolean
  onSubmit: (card: { lastFour: string; currency: string }) => void
}

const FIELD = "w-24 rounded border border-gray-300 bg-white px-2 py-1"

/**
 * Asks for what a bank's CSV leaves out. Without the card's last digits its statement could not
 * take the place of these transactions, and the spend would count twice.
 */
export default function UnknownCard({
  proposal,
  defaultCurrency,
  disabled,
  onSubmit,
}: UnknownCardProps): React.ReactElement {
  const id = useId()
  const [lastFour, setLastFour] = useState("")
  const [currency, setCurrency] = useState(defaultCurrency)
  const { currencies } = useCurrencies()
  const codes = currencies.map(({ code }) => code)
  // The one chosen stays listed while the list loads, and none until one is.
  const options = codes.includes(currency) ? codes : [currency, ...codes]
  const askCard = proposal.cards.some((card) => !card.lastFour)
  const askCurrency = !proposal.currency
  const complete =
    (!askCard || /^\d{4}$/.test(lastFour)) && (!askCurrency || currency !== "")
  return (
    <form
      aria-label="About the card"
      onSubmit={(event) => {
        event.preventDefault()
        if (complete && !disabled) onSubmit({ lastFour, currency })
      }}
      className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-gray-900"
    >
      <p>
        The file does not say everything about the card.
        {askCard &&
          " Its last four digits let the card's statement take the place of these transactions later, so nothing counts twice."}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        {askCard && (
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-card`}>Last four digits</label>
            <input
              id={`${id}-card`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={lastFour}
              onChange={(event) =>
                setLastFour(event.target.value.replace(/\D/g, ""))
              }
              className={FIELD}
            />
          </div>
        )}
        {askCurrency && (
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-currency`}>Currency</label>
            <select
              id={`${id}-currency`}
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className={FIELD}
            >
              {options.map((code) => (
                <option key={code} value={code}>
                  {code || "Choose"}
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          type="submit"
          disabled={!complete || disabled}
          className="rounded bg-independence-600 px-3 py-1.5 font-medium text-white hover:bg-independence-700 disabled:opacity-50"
        >
          Continue
        </button>
      </div>
    </form>
  )
}
