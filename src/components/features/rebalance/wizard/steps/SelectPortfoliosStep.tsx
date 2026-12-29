import React, { useEffect } from "react"
import Alert from "@components/ui/Alert"
import useSwr from "swr"
import { portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
import { PortfolioResponses } from "types/beancounter"
import { TableSkeletonLoader } from "@components/ui/SkeletonLoader"
import { FormatValue } from "@components/ui/MoneyUtils"
import LeftOutNote from "@components/ui/LeftOutNote"
import { valueLeftOut } from "@lib/leftOut"
import { portfolioValue } from "@lib/portfolio/portfolioFigures"

interface SelectPortfoliosStepProps {
  selectedPortfolioIds: string[]
  onChange: (portfolioIds: string[]) => void
  preselectedIds?: string[]
}

const SelectPortfoliosStep: React.FC<SelectPortfoliosStepProps> = ({
  selectedPortfolioIds,
  onChange,
  preselectedIds,
}) => {
  const { data, error, isLoading } = useSwr<PortfolioResponses>(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )

  // Preselect portfolios if provided
  useEffect(() => {
    if (
      preselectedIds &&
      preselectedIds.length > 0 &&
      selectedPortfolioIds.length === 0
    ) {
      onChange(preselectedIds)
    }
  }, [preselectedIds, selectedPortfolioIds.length, onChange])

  const handleToggle = (portfolioId: string): void => {
    if (selectedPortfolioIds.includes(portfolioId)) {
      onChange(selectedPortfolioIds.filter((id) => id !== portfolioId))
    } else {
      onChange([...selectedPortfolioIds, portfolioId])
    }
  }

  const handleSelectAll = (): void => {
    if (data?.data) {
      onChange(data.data.map((p) => p.id))
    }
  }

  const handleSelectNone = (): void => {
    onChange([])
  }

  if (isLoading) {
    return <TableSkeletonLoader rows={3} />
  }

  if (error) {
    return <Alert variant="error">{"Error retrieving portfolios"}</Alert>
  }

  const portfolios = data?.data || []

  // Distinct report currencies among the SELECTED portfolios (not the whole
  // list) — #1156. The wizard doesn't block a mixed-currency selection
  // (svc-rebalance values the execution in one enforced currency), but the
  // user should know up front that it's happening rather than discovering it
  // from unlabelled numbers on the execute screen.
  const selectedCurrencies = Array.from(
    new Set(
      portfolios
        .filter((p) => selectedPortfolioIds.includes(p.id))
        .map((p) => p.currency.code),
    ),
  )
  const hasMixedCurrencies = selectedCurrencies.length > 1

  if (portfolios.length === 0) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center">
        <p className="text-gray-600">{"You have no portfolios"}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-gray-900">
          {"Select Portfolios"}
        </h3>
        <p className="text-sm text-gray-600 mt-1">
          {"Choose which portfolios to include in this rebalance plan."}
        </p>
      </div>

      {/* Select all / none */}
      <div className="flex gap-4 text-sm">
        <button
          type="button"
          onClick={handleSelectAll}
          className="text-blue-600 hover:text-blue-800"
        >
          {"Select All"}
        </button>
        <button
          type="button"
          onClick={handleSelectNone}
          className="text-blue-600 hover:text-blue-800"
        >
          {"Select None"}
        </button>
      </div>

      {hasMixedCurrencies && (
        <Alert variant="warning">
          {`Selected portfolios report in different currencies (${selectedCurrencies.join(", ")}). This rebalance execution will value everything in a single currency.`}
        </Alert>
      )}

      {/* Portfolio list */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="min-w-full">
          <thead className="bg-gray-100">
            <tr>
              <th className="px-4 py-3 w-10"></th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {"Code"}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {"Name"}
              </th>
              <th className="px-4 py-3 text-right text-sm font-medium text-gray-700">
                {"Market Value"}
              </th>
              <th className="px-4 py-3 text-center text-sm font-medium text-gray-700">
                {"Report"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {portfolios.map((portfolio) => (
              <tr
                key={portfolio.id}
                onClick={() => handleToggle(portfolio.id)}
                className={`hover:bg-slate-100 transition-colors cursor-pointer ${
                  selectedPortfolioIds.includes(portfolio.id)
                    ? "bg-blue-50"
                    : ""
                }`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedPortfolioIds.includes(portfolio.id)}
                    onChange={() => handleToggle(portfolio.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="w-4 h-4 text-blue-600 rounded border-gray-300"
                  />
                </td>
                <td className="px-4 py-3 font-medium text-blue-600">
                  {portfolio.code}
                </td>
                <td className="px-4 py-3 text-gray-900">{portfolio.name}</td>
                <td className="px-4 py-3 text-right">
                  <FormatValue
                    symbol={portfolio.currency.symbol}
                    value={portfolioValue(portfolio)}
                  />
                  <LeftOutNote
                    leftOut={valueLeftOut(portfolio.leftOut)}
                    className="block text-xs text-gray-500"
                  />
                </td>
                <td className="px-4 py-3 text-center text-gray-600">
                  {portfolio.currency.code}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selection summary */}
      <div className="text-sm text-gray-600">
        {`${selectedPortfolioIds.length} portfolio(s) selected`}
      </div>
    </div>
  )
}

export default SelectPortfoliosStep
