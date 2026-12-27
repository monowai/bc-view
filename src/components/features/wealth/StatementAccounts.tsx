import React from "react"
import type { BankRead } from "@lib/independence/bankStatement"
import { countOf } from "@utils/formatters"
import { money } from "./statementFormat"

/** One account a bank statement covers, and whether it is recorded already. */
export type AccountRead = BankRead & { recorded: boolean }

const nameOf = ({ proposal }: BankRead, index: number): string => {
  const lastFour = proposal.cards[0]?.lastFour
  return lastFour ? `Account ending ${lastFour}` : `Account ${index + 1}`
}

/**
 * The accounts of a bank statement that covers several, each to be reviewed and recorded into
 * its own cash account. One not imported is left as it is.
 */
export default function StatementAccounts({
  reads,
  disabled,
  onReview,
  onBack,
}: {
  reads: AccountRead[]
  disabled: boolean
  onReview: (index: number) => void
  onBack: () => void
}): React.ReactElement {
  return (
    <section
      aria-labelledby="statement-accounts"
      className="flex flex-col gap-2 text-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3
            id="statement-accounts"
            className="text-sm font-semibold text-gray-900"
          >
            This statement covers {countOf(reads.length, "account")}
          </h3>
          <p className="text-xs text-gray-600">
            Review each one you keep in Beancounter. Going back means reading
            the file again.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="whitespace-nowrap rounded px-2 py-1 text-independence-700 hover:bg-independence-50"
        >
          <span aria-hidden="true">← </span>Back
        </button>
      </div>
      <ul className="flex flex-col divide-y divide-gray-100">
        {reads.map((read, i) => {
          const { currency, cards } = read.proposal
          const name = nameOf(read, i)
          return (
            // The accounts of one read never change place, and may have no number.
            <li
              key={i}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span>
                <span className="font-medium text-gray-900">{name}</span>
                <span className="block text-xs text-gray-600">
                  {[
                    countOf(cards[0].lines.length, "line"),
                    read.closingBalance !== null &&
                      `closes at ${money(read.closingBalance, currency ?? "")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {read.recorded ? (
                <span className="text-gray-500">Recorded</span>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Review ${name}`}
                  onClick={() => onReview(i)}
                  className="rounded border border-independence-500 px-3 py-1 text-independence-700 hover:bg-independence-50 disabled:opacity-50"
                >
                  Review
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
