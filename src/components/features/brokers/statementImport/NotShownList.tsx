import React from "react"
import { formatQuantity } from "@utils/formatters"
import { isSellable } from "./statementRows"
import type { HeldNotShown } from "types/beancounter"

/**
 * Holdings at the brokerage account that the screenshot does not show. A
 * screenshot can be partial, so only the user can say one is sold: then all of
 * it is taken out.
 */
export default function NotShownList({
  notShown,
  sold,
  disabled,
  onSold,
}: {
  notShown: HeldNotShown[]
  /** The asset ids ticked as sold. */
  sold: string[]
  disabled: boolean
  onSold: (assetId: string, sold: boolean) => void
}): React.ReactElement | null {
  if (notShown.length === 0) return null
  return (
    <section aria-label="Held at this account but not in the image">
      <h3 className="font-semibold text-gray-900">
        Held at this account but not in the image
      </h3>
      <p className="text-gray-600 mt-1">
        An image may not show every holding, so these stay unless you tick Sold.
        That takes the holding out on the record date, with no sale price or
        gain. To record those, enter the sale instead.
      </p>
      <ul className="mt-2 space-y-1 text-gray-900">
        {notShown.map((holding) => {
          const isSold = sold.includes(holding.assetId)
          return (
            <li
              key={holding.assetId}
              className="flex flex-wrap items-center gap-x-4"
            >
              <span>
                {`${holding.code} (${holding.market}): ${formatQuantity(holding.quantity)} held`}
              </span>
              {isSellable(holding) && (
                <label className="inline-flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    aria-label={`Sold ${holding.code}`}
                    checked={isSold}
                    disabled={disabled}
                    onChange={(event) =>
                      onSold(holding.assetId, event.target.checked)
                    }
                  />
                  Sold
                </label>
              )}
              {isSold && (
                <span className="font-medium tabular-nums text-red-700">
                  {`-${formatQuantity(holding.quantity)}`}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
