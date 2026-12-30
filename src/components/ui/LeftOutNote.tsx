import React, { useState } from "react"
import type { LeftOut } from "types/beancounter"
import { countOf } from "@lib/formatters"
import { debtsLeftOut, nameOf, namesOf } from "@lib/leftOut"

const MAX_NAMED = 3

const NOT_MEASURED = "NOT_MEASURED"

const REASON: Record<
  Exclude<LeftOut["reason"], typeof NOT_MEASURED>,
  string
> = {
  NO_PRICE: "no price",
  NO_RATE: "no exchange rate",
  NO_COST: "what was paid in is not known",
  NO_CHANGE: "what it changed on the day is not known",
  NO_VALUE: "no value to show",
}

const reasonOf = ({ reason }: LeftOut): string =>
  (reason !== NOT_MEASURED && REASON[reason]) || "not known"

/** Why there is no total: each debt it would leave out, by its own reason. */
function noTotalText(debts: LeftOut[]): string {
  const reasons = [...new Set(debts.map(reasonOf))].map((reason) => {
    const items = debts.filter((item) => reasonOf(item) === reason)
    return `overdrawn ${namesOf(items)} ${items.length === 1 ? "has" : "have"} ${reason}`
  })
  return `No total: ${reasons.join(", ")}`
}

/** `short`, with `names` on hover; on tap too when `short` only counts them. */
const Named: React.FC<{
  short: string
  names: string
  isCount: boolean
  className: string
}> = ({ short, names, isCount, className }) => {
  const [open, setOpen] = useState(false)
  if (!isCount) {
    return (
      <span className={className} title={names}>
        {short}
      </span>
    )
  }
  return (
    <span className={className}>
      <button
        type="button"
        title={names}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          setOpen(!open)
        }}
        className="underline decoration-dotted underline-offset-2"
      >
        {short}
      </button>
      {open && <span className="block">{names}</span>}
    </span>
  )
}

/**
 * What the total beside it leaves out: "without Acme", or "without 4
 * holdings" with the names on hover or tap. Without a debt there is no total,
 * and it says why. What its owner keeps out of performance is said to be, as
 * nothing of it is missing. Nothing when it is complete, as when an older
 * service sends no list.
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
  if (leftOut.length === 0) return null
  const missing = leftOut.filter(({ reason }) => reason !== NOT_MEASURED)
  const kept = leftOut.filter(({ reason }) => reason === NOT_MEASURED)
  const debts = debtsLeftOut(missing)
  const shortOf = (items: LeftOut[]): string =>
    items.length > MAX_NAMED ? countOf(items.length, noun) : namesOf(items)
  return (
    <>
      {missing.length > 0 && (
        <Named
          short={
            debts.length > 0
              ? noTotalText(debts)
              : `without ${shortOf(missing)}`
          }
          names={missing
            .map((item) => `${nameOf(item)}: ${reasonOf(item)}`)
            .join(", ")}
          isCount={debts.length === 0 && missing.length > MAX_NAMED}
          className={className}
        />
      )}
      {missing.length > 0 && kept.length > 0 && " · "}
      {kept.length > 0 && (
        <Named
          short={`${shortOf(kept)} ${kept.length === 1 ? "is" : "are"} kept out of performance`}
          names={namesOf(kept)}
          isCount={kept.length > MAX_NAMED}
          className={className}
        />
      )}
    </>
  )
}
