import React from "react"

/**
 * The balance a bank statement closes at, which the account is set to. It starts from the printed one,
 * else from what the lines come to, and the user can put another in its place.
 */
export default function ClosingBalance({
  typed,
  printed,
  closing,
  onChange,
}: {
  /** What the user has typed; null until they do. */
  typed: string | null
  printed: number | null
  /** The balance the account would be set to; null while it is not known. */
  closing: number | null
  onChange: (typed: string) => void
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex items-center gap-2">
        <span className="font-semibold text-gray-900">Closing balance</span>
        <input
          type="number"
          step="0.01"
          value={typed ?? closing ?? ""}
          onChange={(e) => onChange(e.target.value)}
          className="w-36 rounded border border-gray-300 px-2 py-1 text-right font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-independence-500"
        />
      </label>
      <p className="text-gray-600">
        The account is set to this at the end of the statement.
      </p>
      {closing === null ? (
        <p className="text-amber-700">Enter the one on your statement.</p>
      ) : (
        printed === null &&
        typed === null && (
          <p className="text-amber-700">
            Calculated balance: none was read, so this is what the lines come
            to. A missing line would not show in it. Check it against your
            statement.
          </p>
        )
      )}
    </div>
  )
}
