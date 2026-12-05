import React from "react"

/** Every day a month can have; a shorter month uses its last day. */
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

interface DueDaySelectProps {
  categoryName: string
  /** The day of the month the expense leaves the account; null pays it with the rest. */
  value: number | null
  onChange: (dueDay: number | null) => void
  /** False until the expense has an amount. */
  enabled: boolean
  disabled?: boolean
  className: string
}

/**
 * The day of the month an expense is paid on, shared by the Budget dialog and
 * a stage's Expenses step so both read and set the same thing.
 */
export default function DueDaySelect({
  categoryName,
  value,
  onChange,
  enabled,
  disabled = false,
  className,
}: DueDaySelectProps): React.ReactElement {
  return (
    <select
      aria-label={`${categoryName} paid on`}
      title={
        enabled
          ? "The day it leaves your account each month"
          : "Give it an amount first"
      }
      disabled={!enabled || disabled}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      className={`${className} disabled:bg-gray-50 disabled:text-gray-300`}
    >
      <option value="">With the rest</option>
      {DAYS.map((d) => (
        <option key={d} value={d}>
          Day {d}
        </option>
      ))}
    </select>
  )
}
