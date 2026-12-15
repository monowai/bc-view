import React from "react"
import Link from "next/link"
import type { HomeLink, HomeTarget } from "@lib/home/homeState"

/** A dialog the home page opens: every {@link HomeTarget} that is not a route. */
export type HomeDialog = Exclude<HomeTarget["kind"], "link">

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

/** One action: a link for a route, a button for a dialog. */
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
  return (
    <button
      type="button"
      onClick={() => onOpen(target.kind)}
      className={LOOKS[look]}
    >
      {label}
    </button>
  )
}
