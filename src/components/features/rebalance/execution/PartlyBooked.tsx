import React from "react"
import Alert from "@components/ui/Alert"
import { ExecutionActionsDto, ExecutionItemDto } from "types/rebalance"

const timeOf = (instant: string): string =>
  new Date(instant).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })

/**
 * Shown once a commit has begun and could not finish. The server takes no
 * edits then, because it could book a trade twice.
 */
export function PartlyBookedAlert({
  actions,
}: {
  actions?: ExecutionActionsDto
}): React.ReactElement {
  return (
    <Alert variant="warning" className="mb-6">
      {actions?.changeFrom
        ? `These trades were sent and not answered, so some may be booked. Book the rest to finish. If none turns out to be booked, they can be changed again from ${timeOf(actions.changeFrom)}.`
        : "Some of these trades are already booked, so they can no longer be changed. Book the rest to finish. If one keeps being refused, leave it out."}
    </Alert>
  )
}

/** Marks a booked trade, and lets one that is certainly not booked be left out. */
export function BookedOrLeaveOut({
  item,
  actions,
  leftOut,
  onToggle,
}: {
  item: Pick<ExecutionItemDto, "assetId" | "assetCode" | "locked">
  actions?: ExecutionActionsDto
  leftOut: string[]
  onToggle: (assetId: string) => void
}): React.ReactElement | null {
  if (item.locked)
    return <div className="text-xs font-normal text-gray-500">{"Booked"}</div>
  if (!actions?.leaveOut.includes(item.assetId)) return null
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
