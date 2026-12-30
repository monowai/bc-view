import React from "react"
import Alert from "@components/ui/Alert"
import {
  planWarnings,
  saleNotes,
  type PlanCaveats,
} from "@lib/independence/planNotes"

/** Says what a plan was worked out without, and what planned in it does not happen. */
export default function PlanWarnings({
  projection,
  className,
}: {
  projection: PlanCaveats
  className?: string
}): React.ReactElement | null {
  const notes = [...planWarnings(projection), ...saleNotes(projection)]
  if (notes.length === 0) return null
  return (
    <Alert variant="warning" className={className}>
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </Alert>
  )
}
