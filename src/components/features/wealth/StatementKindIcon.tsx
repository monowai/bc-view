import React from "react"
import type { StatementKind } from "types/independence"

/** "Card statement" or "Bank statement". */
export const kindName = (kind: StatementKind): string =>
  kind === "BANK" ? "Bank statement" : "Card statement"

/** A credit card for a card statement, a bank for a bank statement; named for a screen reader. */
export default function StatementKindIcon({
  kind,
}: {
  kind: StatementKind
}): React.ReactElement {
  const name = kindName(kind)
  return (
    <span title={name} className="inline-flex text-gray-500">
      <i
        aria-hidden="true"
        className={`fas ${kind === "BANK" ? "fa-building-columns" : "fa-credit-card"}`}
      />
      <span className="sr-only">{name}</span>
    </span>
  )
}
