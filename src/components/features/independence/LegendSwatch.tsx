import React from "react"

/** One entry of a legend beside a chart: its colour, as drawn, and its name. */
export default function LegendSwatch({
  color,
  label,
  line = false,
  dashed = false,
}: {
  color: string
  label: string
  line?: boolean
  dashed?: boolean
}): React.ReactElement {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={
          line || dashed
            ? "inline-block h-0.5 w-6"
            : "inline-block h-3 w-3 rounded-sm"
        }
        style={
          dashed
            ? {
                backgroundImage: `repeating-linear-gradient(to right, ${color} 0 6px, transparent 6px 10px)`,
              }
            : { backgroundColor: color }
        }
      />
      {label}
    </span>
  )
}
