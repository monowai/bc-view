import React from "react"
import { countOf } from "@lib/formatters"

/** The sold holdings that the total beside it counts and no row shows. */
export default function SoldNote({
  count,
  className = "text-sm text-gray-500",
}: {
  count: number
  className?: string
}): React.ReactElement | null {
  if (count === 0) return null
  return (
    <span
      className={className}
      title={'No longer held; switch off "Open Only" to see them'}
    >
      {`incl. ${countOf(count, "sold holding")}`}
    </span>
  )
}
