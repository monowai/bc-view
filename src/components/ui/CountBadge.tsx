import React from "react"
import { badgeCount } from "@lib/ui/badgeCount"

/** Red count pill for items waiting on the user; set in the data face. */
export default function CountBadge({
  count,
  className = "",
}: {
  count: number
  className?: string
}): React.ReactElement {
  return (
    <span
      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-xs font-semibold tabular-nums text-white ${className}`}
    >
      {badgeCount(count)}
    </span>
  )
}
