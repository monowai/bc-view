import React, { useState } from "react"
import type { LeftOut } from "types/beancounter"
import { countOf } from "@lib/formatters"
import { debtsLeftOut, nameOf, namesOf } from "@lib/leftOut"

const MAX_NAMED = 3

const REASON: Record<LeftOut["reason"], string> = {
  NO_PRICE: "no price",
  NO_RATE: "no exchange rate",
  NO_COST: "what was paid in is not known",
  NO_CHANGE: "what it changed on the day is not known",
  NO_VALUE: "no value to show",
}

const reasonOf = ({ reason }: LeftOut): string => REASON[reason] ?? "not known"

/** Why there is no total: each debt it would leave out, by its own reason. */
function noTotalText(debts: LeftOut[]): string {
  const reasons = [...new Set(debts.map(reasonOf))].map((reason) => {
    const items = debts.filter((item) => reasonOf(item) === reason)
    return `overdrawn ${namesOf(items)} ${items.length === 1 ? "has" : "have"} ${reason}`
  })
  return `No total: ${reasons.join(", ")}`
}

/**
 * What the total beside it leaves out: "without Acme", or "without 4
 * holdings" with the names on hover or tap. Without a debt there is no total,
 * and it says why. Nothing when it is complete, as when an older service sends
 * no list.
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
    .map((item) => `${nameOf(item)}: ${reasonOf(item)}`)
    .join(", ")
  const debts = debtsLeftOut(leftOut)
  if (debts.length > 0 || leftOut.length <= MAX_NAMED) {
    return (
      <span className={className} title={reasons}>
        {debts.length > 0 ? noTotalText(debts) : `without ${namesOf(leftOut)}`}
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
