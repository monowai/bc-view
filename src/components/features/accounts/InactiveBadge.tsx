import React from "react"
import type { Asset } from "types/beancounter"
import { isActive } from "@lib/assets/userValued"

/**
 * Marks an asset svc-data has as inactive. Editing a bank account or fund and
 * ticking "Active" brings it back to Update values.
 */
export default function InactiveBadge({
  asset,
}: {
  asset: Asset
}): React.ReactElement | null {
  if (isActive(asset)) return null
  return (
    <span className="ml-2 whitespace-nowrap text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
      {"Inactive"}
    </span>
  )
}
