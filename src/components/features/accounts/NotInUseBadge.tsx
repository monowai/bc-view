import React from "react"
import type { Asset } from "types/beancounter"
import { showsNotInUse } from "@lib/assets/userValued"

/**
 * Marks a bank account or fund left out of Update values. Editing the asset
 * and unticking "No longer in use" brings it back.
 */
export default function NotInUseBadge({
  asset,
}: {
  asset: Asset
}): React.ReactElement | null {
  if (!showsNotInUse(asset)) return null
  return (
    <span className="ml-2 whitespace-nowrap text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
      {"Not in use"}
    </span>
  )
}
