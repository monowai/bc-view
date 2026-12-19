import React from "react"
import useSwr from "swr"
import type { PriceHistoryResponse } from "types/beancounter"
import Alert from "@components/ui/Alert"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { priceHistoryKey } from "@utils/api/client/prices"
import {
  latestPrices,
  priceHistoryRange,
  shownPricesText,
} from "@lib/assets/priceHistory"
import { formatDate, formatPrice, todayIso } from "@lib/formatters"

interface PriceHistoryDialogProps {
  assetId: string
  name: string
  currency: string
  onClose: () => void
}

/** A fund's stored prices, newest first: as many as fit in one view. */
export default function PriceHistoryDialog({
  assetId,
  name,
  currency,
  onClose,
}: PriceHistoryDialogProps): React.ReactElement {
  const { from, to } = priceHistoryRange(todayIso())
  const key = priceHistoryKey(assetId, from, to)
  const { data, error } = useSwr<PriceHistoryResponse>(key, simpleFetcher(key))
  const { shown, total } = latestPrices(data?.prices ?? [])
  const cut = shownPricesText(shown.length, total)

  return (
    <Dialog
      title="Price history"
      onClose={onClose}
      maxWidth="md"
      footer={<Dialog.CancelButton onClick={onClose} label="Close" />}
    >
      <p className="text-sm text-gray-600">{`${name} · prices in ${currency}`}</p>
      {error ? (
        <Alert>{"Could not load the price history"}</Alert>
      ) : !data ? (
        <p role="status" className="py-4 text-center text-gray-600">
          <Spinner label="Loading…" />
        </p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-gray-600">{"No prices recorded yet"}</p>
      ) : (
        <ol className="gap-x-8 text-sm sm:columns-2">
          {shown.map((price) => (
            <li
              key={price.priceDate}
              className="flex break-inside-avoid justify-between gap-4 py-1"
            >
              <span className="text-gray-600">
                {formatDate(price.priceDate)}
              </span>
              <span className="tabular-nums text-gray-900">
                {formatPrice(price.close)}
              </span>
            </li>
          ))}
        </ol>
      )}
      {cut && <p className="text-xs text-gray-500">{cut}</p>}
    </Dialog>
  )
}
