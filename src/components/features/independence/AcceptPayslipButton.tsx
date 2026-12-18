import React from "react"
import Spinner from "@components/ui/Spinner"

/**
 * The button that accepts a payslip recorded for its owner. It draws what
 * {@link useSettlePayslip} reports: busy, with nothing to click, while the
 * settle is on its way. The caller gives it the look of its own screen.
 */
export default function AcceptPayslipButton({
  accept,
  pending,
  label,
  className,
  ariaLabel,
}: {
  accept: () => Promise<void>
  pending: boolean
  label: string
  className: string
  /** Names the payslip where the label alone would not. */
  ariaLabel?: string
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={accept}
      disabled={pending}
      aria-busy={pending}
      aria-label={ariaLabel}
      className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {pending ? <Spinner label="Accepting…" /> : label}
    </button>
  )
}
