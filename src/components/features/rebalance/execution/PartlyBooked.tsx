import React from "react"
import Alert from "@components/ui/Alert"
import { ExecutionItemDto } from "types/rebalance"

/**
 * Shown once a commit has begun and could not finish. The server takes no more
 * edits then, because it could book a trade twice.
 */
export function PartlyBookedAlert(): React.ReactElement {
  return (
    <Alert variant="warning" className="mb-6">
      {
        "Some of these trades are already booked, or were sent and not answered, so they can no longer be changed. Book the rest to finish. If one keeps being refused, leave it out."
      }
    </Alert>
  )
}

/** Marks a booked trade, and lets one that is not booked be left out. */
export function BookedOrLeaveOut({
  item,
  leftOut,
  onToggle,
}: {
  item: Pick<ExecutionItemDto, "assetId" | "assetCode" | "locked">
  leftOut: string[]
  onToggle: (assetId: string) => void
}): React.ReactElement {
  if (item.locked)
    return <div className="text-xs font-normal text-gray-500">{"Booked"}</div>
  return (
    <label className="flex items-center gap-1 text-xs font-normal text-gray-500">
      <input
        type="checkbox"
        aria-label={`Leave out ${item.assetCode || item.assetId}`}
        checked={leftOut.includes(item.assetId)}
        onChange={() => onToggle(item.assetId)}
      />
      {"Leave out"}
    </label>
  )
}
