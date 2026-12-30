import React from "react"
import Link from "next/link"
import {
  propertyNotes,
  propertySales,
  type PropertyProjection,
} from "@lib/independence/propertySales"
import Alert from "@components/ui/Alert"
import type { PropertyChoice } from "./usePropertyChoice"

/**
 * The one tick that keeps property from being sold for want of money. It sits
 * above the projection and its stress test, as it changes both.
 */
export default function PropertySaleChoice({
  choice: { neverSell, isSaving, saveFailed, setNeverSell },
  disabled = false,
}: {
  choice: PropertyChoice
  disabled?: boolean
}): React.ReactElement {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 sm:px-6 dark:border-gray-800 dark:bg-gray-900">
      <label className="flex cursor-pointer select-none items-start gap-2.5">
        <input
          type="checkbox"
          checked={neverSell}
          onChange={(e) => setNeverSell(e.target.checked)}
          disabled={disabled || isSaving}
          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-independence-700 focus:ring-independence-500"
        />
        <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
          Never sell my property to cover spending
          <span className="mt-0.5 block text-xs font-normal text-gray-500 dark:text-gray-400">
            Applies to the projection and the stress test. A sale you planned
            still happens.
          </span>
        </span>
      </label>
      {saveFailed && (
        <Alert variant="warning" className="mt-3">
          This choice could not be saved, so it counts on this page only.
        </Alert>
      )}
    </div>
  )
}

/** The choice as a stage of a journey shows it: its journey makes it. */
export function StagePropertyChoice({
  neverSell,
  journeyId,
}: {
  neverSell: boolean
  /** Undefined for a plan someone shared, which has no page to change it on. */
  journeyId: string | undefined
}): React.ReactElement {
  return (
    <p className="text-sm text-gray-600">
      {neverSell
        ? "Property is never sold to cover spending."
        : "Property may be sold to cover spending."}
      {journeyId && (
        <>
          {" "}
          <Link
            href={`/independence?plan=${encodeURIComponent(journeyId)}`}
            className="text-independence-700 underline"
          >
            Change it for your whole plan
          </Link>
        </>
      )}
    </p>
  )
}

/** What one plan does with the home, where no headline says how long money lasts. */
export function PlanHomeNote({
  projection,
  neverSell,
}: {
  projection: PropertyProjection
  neverSell: boolean
}): React.ReactElement | null {
  const notes = propertyNotes(projection, neverSell)
  if (notes.length === 0) return null
  const kept = propertySales(projection).length === 0
  return (
    <p className="mb-4 text-sm font-medium text-gray-900">
      <i aria-hidden="true" className="fas fa-home mr-2" />
      {kept && `Money runs out at ${projection.depletionAge}. `}
      {notes.join(" ")}
    </p>
  )
}
