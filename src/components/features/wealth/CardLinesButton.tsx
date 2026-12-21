import React from "react"

/** A card figure that opens the statement lines behind it; it takes the cell's own colour. */
export default function CardLinesButton({
  label,
  onClick,
  children,
}: {
  /** The accessible name: the figure alone says nothing of what it opens. */
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.ReactElement {
  // -mx-1 cancels px-1, so the figure keeps its cell's edge: change them together.
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="-mx-1 rounded px-1 tabular-nums underline decoration-gray-300 decoration-dotted underline-offset-4 hover:bg-gray-100 hover:text-independence-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
    >
      {children}
    </button>
  )
}
