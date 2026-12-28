import React, { useState } from "react"
import type { LeftOut } from "types/beancounter"
import { countOf } from "@lib/formatters"

const MAX_NAMED = 3

const REASON: Record<LeftOut["reason"], string> = {
  NO_PRICE: "no price",
  NO_RATE: "no exchange rate",
  NO_COST: "what was paid in is not known",
}

const nameOf = ({ name, code }: LeftOut): string => name || code

const listOf = (names: string[]): string =>
  names.length < 2
    ? names.join()
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/**
 * What the total beside it leaves out: "without Acme", or "without 4
 * holdings" with the names on hover or tap. Nothing when it is complete, as
 * when an older service sends no list.
 */
export default function LeftOutNote({
  leftOut = [],
  noun = "holding",
  className = "text-sm text-gray-500",
}: {
  leftOut: LeftOut[] | undefined
  noun?: string
  className?: string
}): React.ReactElement | null {
  const [open, setOpen] = useState(false)
  if (leftOut.length === 0) return null
  const reasons = leftOut
    .map((item) => `${nameOf(item)}: ${REASON[item.reason] ?? "not known"}`)
    .join(", ")
  if (leftOut.length <= MAX_NAMED) {
    return (
      <span className={className} title={reasons}>
        {`without ${listOf(leftOut.map(nameOf))}`}
      </span>
    )
  }
  return (
    <span className={className}>
      <button
        type="button"
        title={reasons}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          setOpen(!open)
        }}
        className="underline decoration-dotted underline-offset-2"
      >
        {`without ${countOf(leftOut.length, noun)}`}
      </button>
      {open && <span className="block">{reasons}</span>}
    </span>
  )
}
