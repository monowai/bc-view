import React from "react"
import Link from "next/link"
import { useProposedCount } from "@hooks/useProposedCount"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"
import CountBadge from "@components/ui/CountBadge"

/**
 * Header notification badge showing the count of proposed transactions
 * that need user review. Clicking navigates to the proposed transactions page.
 */
export default function ProposedBadge(): React.ReactElement | null {
  const count = useProposedCount()
  if (count === 0) return null

  return (
    <Link
      href={PROPOSED_PATH}
      className="relative p-2 text-gray-300 hover:text-white transition-colors"
      title={`${count} proposed transaction${count === 1 ? "" : "s"} to review`}
    >
      <i className="fas fa-bell text-lg"></i>
      <CountBadge count={count} className="absolute -top-0.5 -right-0.5" />
    </Link>
  )
}
