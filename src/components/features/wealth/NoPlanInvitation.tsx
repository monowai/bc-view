import React, { useState } from "react"
import Link from "next/link"
import LogSpendButton from "@components/features/wealth/LogSpendButton"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"

/**
 * Where the Independence Metrics sit when the user has no plan: a door to
 * build one, and the spend log, which records against the standard
 * categories with or without a plan.
 */
export default function NoPlanInvitation(): React.ReactElement {
  const [showSpend, setShowSpend] = useState(false)
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6 mb-4 text-center">
      <div className="w-12 h-12 bg-independence-100 rounded-full flex items-center justify-center mx-auto mb-3">
        <i className="fas fa-compass text-xl text-independence-700"></i>
      </div>
      <h3 className="text-lg font-semibold text-gray-900 mb-1">
        {"No independence plan yet"}
      </h3>
      <p className="text-sm text-gray-600 mb-4">
        {"Map out your stages and we'll show when work becomes optional."}
      </p>
      <Link
        href="/independence"
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-independence-700 text-white text-sm font-medium hover:bg-independence-800 transition-colors"
      >
        {"Plan your independence"}
      </Link>
      <div className="mt-3">
        <LogSpendButton onClick={() => setShowSpend(true)} />
      </div>
      {showSpend && <SpendLogDialog onClose={() => setShowSpend(false)} />}
    </div>
  )
}
