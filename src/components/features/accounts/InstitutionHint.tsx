import React from "react"
import type { Asset } from "types/beancounter"

/** The quiet "Add an institution" control; [name] is the asset it is for. */
export function AddInstitutionButton({
  name,
  onClick,
  className = "",
}: {
  name: string
  onClick: () => void
  className?: string
}): React.ReactElement {
  return (
    <button
      type="button"
      aria-label={`Add an institution to ${name}`}
      onClick={onClick}
      className={`whitespace-nowrap text-xs text-blue-700 hover:underline ${className}`}
    >
      {"Add an institution"}
    </button>
  )
}

/**
 * Points out an asset that can be held with an institution and has none, and
 * opens its editor. Whether an asset takes one is svc-data's `takesInstitution`.
 */
export default function InstitutionHint({
  asset,
  onEdit,
}: {
  asset: Asset
  onEdit: (asset: Asset) => void
}): React.ReactElement | null {
  if (!asset.takesInstitution || asset.institutionId) return null
  return (
    <AddInstitutionButton
      name={asset.name}
      onClick={() => onEdit(asset)}
      className="ml-2"
    />
  )
}
