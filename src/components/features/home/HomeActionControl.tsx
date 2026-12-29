import React from "react"
import Link from "next/link"
import Alert from "@components/ui/Alert"
import SavedWithWarnings from "@components/ui/SavedWithWarnings"
import type { HomeLink, HomeTarget } from "@lib/home/homeState"
import AcceptPayslipButton from "@components/features/independence/AcceptPayslipButton"
import { useSettlePayslip } from "@components/features/independence/useSettlePayslip"

/** A payslip settled where it is listed: no route, no dialog. */
type SettlePayslipTarget = Extract<HomeTarget, { kind: "settlePayslip" }>

/**
 * A dialog the home page opens: every {@link HomeTarget} that is neither a
 * route nor done in place.
 */
export type HomeDialog = Exclude<
  HomeTarget,
  { kind: "link" } | SettlePayslipTarget
>

/** How an action looks: `primary` is the one blue button of its region. */
export type HomeActionLook = "primary" | "secondary" | "plain"

/** The focus ring every link and button on the home page shows. */
export const FOCUS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"

const LOOKS: Record<HomeActionLook, string> = {
  primary: `inline-flex items-center justify-center rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 ${FOCUS}`,
  secondary: `inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-6 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 ${FOCUS}`,
  plain: `rounded py-2.5 text-left text-sm font-semibold text-blue-700 hover:text-blue-800 hover:underline ${FOCUS}`,
}

/**
 * Accepts a payslip where it is listed. Its failure takes a line of its own
 * under the item, which wraps.
 */
function SettlePayslipButton({
  label,
  target,
  look,
}: {
  label: string
  target: SettlePayslipTarget
  look: HomeActionLook
}): React.ReactElement {
  const { accept, pending, error, warnings, dismissWarnings } =
    useSettlePayslip(target)
  if (warnings.length > 0)
    return (
      <div className="order-last basis-full">
        <SavedWithWarnings
          warnings={warnings}
          dismissLabel="Done"
          onDismiss={dismissWarnings}
        />
      </div>
    )
  return (
    <>
      <AcceptPayslipButton
        accept={accept}
        pending={pending}
        label={label}
        className={LOOKS[look]}
      />
      {error && <Alert className="order-last basis-full">{error}</Alert>}
    </>
  )
}

/**
 * One action: a link for a route, a button for a dialog or for something
 * done in place.
 */
export default function HomeActionControl({
  action,
  look,
  onOpen,
}: {
  action: HomeLink
  look: HomeActionLook
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  const { label, target } = action
  if (target.kind === "link")
    return (
      <Link href={target.href} className={LOOKS[look]}>
        {label}
      </Link>
    )
  if (target.kind === "settlePayslip")
    return <SettlePayslipButton label={label} target={target} look={look} />
  return (
    <button
      type="button"
      onClick={() => onOpen(target)}
      className={LOOKS[look]}
    >
      {label}
    </button>
  )
}
