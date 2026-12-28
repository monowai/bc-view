import React from "react"
import Alert from "@components/ui/Alert"
import type { LeftOut } from "types/beancounter"
import {
  VALUATION_NOT_KNOWN,
  lacksValuation,
  leftOutWarning,
} from "@lib/independence/compositeOutlook"

/** Says when a plan was worked out without all, or some, of what is held. */
export default function PlanValuationAlert({
  projection,
  className,
}: {
  projection: { warnings?: string[]; leftOut?: LeftOut[] }
  className?: string
}): React.ReactElement | null {
  const text = lacksValuation(projection)
    ? VALUATION_NOT_KNOWN
    : leftOutWarning(projection)
  if (!text) return null
  return (
    <Alert variant="warning" className={className}>
      {text}
    </Alert>
  )
}
