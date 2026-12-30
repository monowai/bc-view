import React from "react"
import Link from "next/link"
import Dialog from "@components/ui/Dialog"
import { formatPercentValue } from "@lib/formatters"
import { PortfolioWeight } from "@lib/holdings/aggregatedActions"

interface AggregatedPortfoliosPopupProps {
  weights: PortfolioWeight[]
  onClose: () => void
}

const AggregatedPortfoliosPopup: React.FC<AggregatedPortfoliosPopupProps> = ({
  weights,
  onClose,
}) => (
  <Dialog
    title="Portfolios in this view"
    onClose={onClose}
    maxWidth="md"
    scrollable
  >
    {weights.length === 0 && (
      <p className="px-2 py-3 text-sm text-gray-500">
        No portfolios in this view
      </p>
    )}
    <ul className="divide-y divide-gray-100">
      {weights.map((row) => (
        <li key={row.portfolioId}>
          <Link
            href={`/holdings/${row.portfolioCode}`}
            onClick={onClose}
            className="flex items-center justify-between gap-3 px-2 py-3 rounded-md hover:bg-slate-50 focus:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
          >
            <span className="min-w-0">
              <span className="block font-semibold text-gray-900">
                {row.portfolioCode}
              </span>
              <span className="block text-sm text-gray-500 truncate">
                {row.portfolioName}
              </span>
            </span>
            <span className="font-medium text-gray-900 tabular-nums shrink-0">
              {formatPercentValue(row.weight)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </Dialog>
)

export default AggregatedPortfoliosPopup
