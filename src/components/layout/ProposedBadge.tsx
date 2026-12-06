import React from "react"
import Link from "next/link"
import { useProposedCount } from "@hooks/useProposedCount"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"
import { badgeCount } from "@lib/ui/badgeCount"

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
      <span className="absolute -top-0.5 -right-0.5 bg-red-600 text-white text-xs font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
        {badgeCount(count)}
      </span>
    </Link>
  )
}
