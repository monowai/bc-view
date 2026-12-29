import React from "react"
import { FormatValue } from "@components/ui/MoneyUtils"

/**
 * The part of the net worth that `where` does not count: accounts, such as a
 * pension, that no portfolio holds. Nothing when there are none.
 */
export default function OutsideAccountsNote({
  value,
  symbol,
  where,
  className = "",
}: {
  value: number | null
  symbol: string | undefined
  where: "bar" | "charts" | "total"
  className?: string
}): React.ReactElement | null {
  if (!value) return null
  return (
    <p className={`text-sm text-gray-500 ${className}`}>
      {`Not in the ${where}: `}
      <FormatValue symbol={symbol} value={value} scale={0} />
      {" in accounts outside your portfolios"}
    </p>
  )
}
