import React from "react"
import Link from "next/link"
import { useRouter } from "next/router"
import { editPhaseHref } from "@lib/independence/editPhase"

interface PlanViewHeaderProps {
  /** Plan name to display */
  planName: string
  /** Plan ID for edit link */
  planId: string
  /** Planning horizon in years */
  planningHorizonYears: number
  /** Callback when export is clicked */
  onExport: () => void
}

/**
 * Compact header for plan view with navigation and actions.
 */
export default function PlanViewHeader({
  planName,
  planId,
  planningHorizonYears,
  onExport,
}: PlanViewHeaderProps): React.ReactElement {
  const router = useRouter()

  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-4">
        <Link
          href="/independence"
          className="text-gray-500 hover:text-independence-800 transition-colors"
          title="Back to Plans"
        >
          <i className="fas fa-arrow-left"></i>
        </Link>
        {/* Horizon sits inline with the name to cut vertical chrome. */}
        <div className="flex items-baseline gap-2">
          <h1 className="text-xl font-bold text-gray-900">{planName}</h1>
          <span className="text-sm text-gray-500">
            · {planningHorizonYears} year horizon
          </span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={onExport}
          className="text-gray-500 hover:text-gray-600 p-2"
          title="Export plan as JSON"
        >
          <i className="fas fa-download"></i>
        </button>
        <Link
          href={editPhaseHref(planId, router.asPath)}
          className="text-independence-700 hover:text-independence-800 text-sm font-medium"
        >
          <i className="fas fa-edit mr-1"></i>
          Edit
        </Link>
      </div>
    </div>
  )
}
