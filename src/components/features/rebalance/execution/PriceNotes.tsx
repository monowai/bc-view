import React from "react"
import Alert from "@components/ui/Alert"
import { ExecutionItemDto } from "types/rebalance"

/** Marks a price that is not the market's: the plan's own, which may be old. */
export function PlanPriceNote({
  item,
}: {
  item: Pick<ExecutionItemDto, "priceSource" | "priceDate">
}): React.ReactElement | null {
  if (item.priceSource !== "PLAN") return null
  return (
    <div
      className="text-micro text-amber-700"
      title="No market price was found, so this is the price saved in the plan"
    >
      {"Plan price"} {item.priceDate}
    </div>
  )
}

/** Names the assets that are in no total or weight because they have no price. */
export function UnpricedAlert({
  names,
  children,
}: {
  names: string[]
  children: React.ReactNode
}): React.ReactElement | null {
  if (names.length === 0) return null
  return (
    <Alert variant="warning" className="mb-4">
      <div>
        {"No price for"} <strong>{names.join(", ")}</strong>
        {". "}
        {children}
      </div>
    </Alert>
  )
}
