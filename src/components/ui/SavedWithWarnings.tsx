import React from "react"

interface SavedWithWarningsProps {
  warnings: string[]
  dismissLabel: string
  onDismiss: () => void
}

/**
 * Trades were saved, but bc-data warned about them: the matching cash transfer
 * was skipped, say, or leaves the funding portfolio overdrawn. The caller keeps
 * its form or page open so they can be read. Renders nothing without warnings.
 */
export default function SavedWithWarnings({
  warnings,
  dismissLabel,
  onDismiss,
}: SavedWithWarningsProps): React.ReactElement | null {
  if (warnings.length === 0) return null
  return (
    <div
      role="status"
      className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3"
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
        <i className="fas fa-triangle-exclamation"></i>
        Saved with warnings
      </div>
      <ul className="list-inside list-disc space-y-1 text-xs text-amber-900">
        {warnings.map((warning, i) => (
          <li key={i}>{warning}</li>
        ))}
      </ul>
      <button
        type="button"
        className="text-xs font-semibold text-amber-800 underline"
        onClick={onDismiss}
      >
        {dismissLabel}
      </button>
    </div>
  )
}
