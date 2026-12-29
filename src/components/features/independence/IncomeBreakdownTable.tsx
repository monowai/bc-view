import React, { useState, useMemo } from "react"
import { YearlyProjection, ValueBasis } from "types/independence"
import { saleSentencesByAge } from "@lib/independence/propertySales"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { isStreamInflationIndexed } from "@lib/independence/valueBasis"

const HIDDEN_VALUE = "****"

/**
 * Small inline tag showing whether an income column goes up each year with
 * rising prices ("rises") or stays the same ("stays same"). Driven entirely by
 * the backend `valueBasis` flag (via {@link isStreamInflationIndexed}).
 * Renders nothing when the flag is unknown.
 */
function IndexationTag({
  indexed,
}: {
  indexed: boolean | undefined
}): React.ReactElement | null {
  if (indexed === undefined) return null
  return indexed ? (
    <span
      className="ml-1 align-middle text-micro font-medium text-emerald-700 bg-emerald-100 rounded px-1 py-0.5 cursor-help"
      title="Goes up each year to keep up with rising prices (inflation)."
    >
      rises
    </span>
  ) : (
    <span
      className="ml-1 align-middle text-micro font-medium text-amber-700 bg-amber-100 rounded px-1 py-0.5 cursor-help"
      title="Stays the same every year, so it buys less over time as prices rise."
    >
      stays same
    </span>
  )
}

interface IncomeBreakdownTableProps {
  projections: YearlyProjection[]
  embedded?: boolean
  /** Backend-supplied value basis driving the inflation-indexed indicators. */
  valueBasis?: ValueBasis
  /** Opens the year's sources-and-uses drill-down. */
  onSelectYear?: (projection: YearlyProjection) => void
  /** Years the drill-down can explain; all of them when omitted. */
  isYearSelectable?: (projection: YearlyProjection) => boolean
}

export default function IncomeBreakdownTable({
  projections,
  embedded = false,
  valueBasis,
  onSelectYear,
  isYearSelectable,
}: IncomeBreakdownTableProps): React.ReactElement {
  const [isExpanded, setIsExpanded] = useState(false)
  const { hideValues } = usePrivacyMode()

  // Determine which columns have data across all projections
  const columnVisibility = useMemo(() => {
    const hasData = {
      investment: false,
      workingIncome: false,
      pension: false,
      assetPensions: false,
      lumpSum: false,
      socialSecurity: false,
      otherIncome: false,
      rentalIncome: false,
      lifeEvents: false,
    }

    for (const projection of projections) {
      const breakdown = projection.incomeBreakdown
      if (!breakdown) continue

      if (breakdown.investmentReturns > 0) hasData.investment = true
      if ((breakdown.workingIncome ?? 0) > 0) hasData.workingIncome = true
      if (breakdown.pension > 0) hasData.pension = true
      if ((breakdown.assetPensions ?? 0) > 0) hasData.assetPensions = true
      if ((breakdown.lumpSumPayout ?? 0) > 0) hasData.lumpSum = true
      if (breakdown.socialSecurity > 0) hasData.socialSecurity = true
      if (breakdown.otherIncome > 0) hasData.otherIncome = true
      if (breakdown.rentalIncome > 0) hasData.rentalIncome = true
      if (
        (breakdown.lifeEventIncome ?? 0) > 0 ||
        (breakdown.lifeEventExpense ?? 0) > 0
      )
        hasData.lifeEvents = true
    }

    return hasData
  }, [projections])

  const salesByAge = useMemo(
    () => saleSentencesByAge({ yearlyProjections: projections }),
    [projections],
  )

  // Count visible income columns for colSpan calculation
  const visibleIncomeColumns =
    1 + // Age (always visible)
    (columnVisibility.investment ? 1 : 0) +
    (columnVisibility.workingIncome ? 1 : 0) +
    (columnVisibility.pension ? 1 : 0) +
    (columnVisibility.assetPensions ? 1 : 0) +
    (columnVisibility.lumpSum ? 1 : 0) +
    (columnVisibility.socialSecurity ? 1 : 0) +
    (columnVisibility.otherIncome ? 1 : 0) +
    (columnVisibility.rentalIncome ? 1 : 0) +
    (columnVisibility.lifeEvents ? 1 : 0) +
    4 // Total Income, Expenses, Withdrawals, End Balance (always visible)

  const formatCurrency = (value: number): string => {
    if (hideValues) return HIDDEN_VALUE
    if (value === 0) return "-"
    return `$${Math.round(value).toLocaleString()}`
  }

  if (!projections || projections.length === 0) {
    return <></>
  }

  // Only show first few and last few years when collapsed
  // Six or fewer years fit as they are; slicing first and last three would
  // show the overlap twice.
  const displayProjections =
    isExpanded || projections.length <= 6
      ? projections
      : [
          ...projections.slice(0, 3),
          null, // null represents "..." row
          ...projections.slice(-3),
        ]

  const expandButton = (
    <button
      onClick={() => setIsExpanded(!isExpanded)}
      className="text-sm text-blue-600 hover:text-blue-700"
    >
      {isExpanded ? (
        <>
          <i className="fas fa-compress-alt mr-1"></i>
          Collapse
        </>
      ) : (
        <>
          <i className="fas fa-expand-alt mr-1"></i>
          Expand All ({projections.length} years)
        </>
      )}
    </button>
  )

  const tableContent = (
    <>
      <p className="mb-3 text-xs text-gray-600 flex items-start gap-1.5">
        <i className="fas fa-info-circle text-gray-400 mt-0.5"></i>
        <span>
          All amounts are shown in{" "}
          <span className="font-semibold">future dollars</span> — what
          you&apos;d actually receive or spend in each year, not today&apos;s
          prices. Income marked{" "}
          <span className="text-emerald-700 font-medium">rises</span> goes up
          each year to keep up with rising prices;{" "}
          <span className="text-amber-700 font-medium">stays same</span> is a
          flat amount that buys less over time.
        </span>
      </p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="text-left py-2 px-2 font-medium text-gray-600 border-r border-gray-200">
                Age
              </th>
              {columnVisibility.investment && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span
                    className="text-green-700 cursor-help"
                    title="Net-of-fee return your investment portfolio (cash + equities) earns each year. Compounds every year, including in independence — while you also draw down capital (see Withdrawals). CPF, pensions and property grow separately in their own columns."
                  >
                    Investment Growth
                  </span>
                </th>
              )}
              {columnVisibility.workingIncome && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span
                    className="text-sky-600 cursor-help"
                    title="Salary you are still earning in this year — credited until the age you stop working."
                  >
                    Salary
                  </span>
                </th>
              )}
              {columnVisibility.pension && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-blue-600">Pension</span>
                  <IndexationTag
                    indexed={isStreamInflationIndexed(valueBasis, "pension")}
                  />
                </th>
              )}
              {columnVisibility.assetPensions && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-indigo-600">Private Pension</span>
                  <IndexationTag
                    indexed={isStreamInflationIndexed(
                      valueBasis,
                      "assetPensions",
                    )}
                  />
                </th>
              )}
              {columnVisibility.lumpSum && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-pink-600">Lump Sum</span>
                </th>
              )}
              {columnVisibility.socialSecurity && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-purple-600">Govt Benefits</span>
                  <IndexationTag
                    indexed={isStreamInflationIndexed(
                      valueBasis,
                      "socialSecurity",
                    )}
                  />
                </th>
              )}
              {columnVisibility.otherIncome && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-independence-700">Other</span>
                  <IndexationTag
                    indexed={isStreamInflationIndexed(
                      valueBasis,
                      "otherIncome",
                    )}
                  />
                </th>
              )}
              {columnVisibility.rentalIncome && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-teal-600">Rental</span>
                  <IndexationTag
                    indexed={isStreamInflationIndexed(
                      valueBasis,
                      "rentalIncome",
                    )}
                  />
                </th>
              )}
              {columnVisibility.lifeEvents && (
                <th className="text-right py-2 px-2 font-medium text-gray-600">
                  <span className="text-amber-700">Life Events</span>
                </th>
              )}
              <th className="text-right py-2 px-2 font-medium text-gray-700 border-l border-gray-200">
                Total Income
              </th>
              <th className="text-right py-2 px-2 font-medium text-gray-600">
                Expenses
              </th>
              <th className="text-right py-2 px-2 font-medium text-red-600">
                Withdrawals
              </th>
              <th className="text-right py-2 px-2 font-medium text-gray-700 border-l border-gray-200">
                End Balance
              </th>
            </tr>
          </thead>
          <tbody>
            {displayProjections.map((projection, index) => {
              if (projection === null) {
                return (
                  <tr key={`gap-${index}`} className="border-b border-gray-100">
                    <td
                      colSpan={visibleIncomeColumns}
                      className="text-center py-2 text-gray-500 italic"
                    >
                      ...
                    </td>
                  </tr>
                )
              }

              const breakdown = projection.incomeBreakdown
              const isNegativeBalance = projection.endingBalance <= 0
              const homeSold = salesByAge.get(projection.age ?? NaN) ?? []
              const hasLumpSum = (breakdown?.lumpSumPayout ?? 0) > 0
              const hasLifeEvent =
                (breakdown?.lifeEventIncome ?? 0) > 0 ||
                (breakdown?.lifeEventExpense ?? 0) > 0

              return (
                <tr
                  key={projection.year}
                  className={`border-b border-gray-100 hover:bg-gray-50 ${
                    isNegativeBalance ? "bg-red-50" : ""
                  } ${homeSold.length > 0 ? "bg-purple-50" : ""} ${hasLumpSum ? "bg-pink-50" : ""} ${hasLifeEvent ? "bg-amber-50" : ""}`}
                >
                  <td className="py-2 px-2 font-medium border-r border-gray-200">
                    {onSelectYear &&
                    (isYearSelectable?.(projection) ?? true) ? (
                      <button
                        type="button"
                        onClick={() => onSelectYear(projection)}
                        aria-label={`Show where the money goes at age ${projection.age}`}
                        className="rounded px-1 text-independence-700 underline decoration-dotted underline-offset-2 hover:bg-independence-50"
                      >
                        {projection.age}
                      </button>
                    ) : (
                      projection.age
                    )}
                    {homeSold.map((sale) => (
                      <span
                        key={sale}
                        className="block min-w-40 text-xs font-normal text-purple-800"
                      >
                        <i aria-hidden="true" className="fas fa-home mr-1"></i>
                        {sale}
                      </span>
                    ))}
                    {hasLumpSum && (
                      <i
                        className="fas fa-gift text-pink-500 ml-1"
                        title="Lump sum payout received"
                      ></i>
                    )}
                    {hasLifeEvent && (
                      <i
                        className="fas fa-calendar-day text-amber-700 ml-1"
                        title="Life event"
                      ></i>
                    )}
                  </td>
                  {columnVisibility.investment && (
                    <td className="text-right py-2 px-2 text-green-700">
                      {breakdown
                        ? formatCurrency(breakdown.investmentReturns)
                        : "-"}
                    </td>
                  )}
                  {columnVisibility.workingIncome && (
                    <td className="text-right py-2 px-2 text-sky-600">
                      {breakdown?.workingIncome
                        ? formatCurrency(breakdown.workingIncome)
                        : "-"}
                    </td>
                  )}
                  {columnVisibility.pension && (
                    <td className="text-right py-2 px-2 text-blue-600">
                      {breakdown ? formatCurrency(breakdown.pension) : "-"}
                    </td>
                  )}
                  {columnVisibility.assetPensions && (
                    <td className="text-right py-2 px-2 text-indigo-600">
                      {breakdown?.assetPensions
                        ? formatCurrency(breakdown.assetPensions)
                        : "-"}
                    </td>
                  )}
                  {columnVisibility.lumpSum && (
                    <td className="text-right py-2 px-2 text-pink-600 font-medium">
                      {breakdown?.lumpSumPayout
                        ? formatCurrency(breakdown.lumpSumPayout)
                        : "-"}
                    </td>
                  )}
                  {columnVisibility.socialSecurity && (
                    <td className="text-right py-2 px-2 text-purple-600">
                      {breakdown
                        ? formatCurrency(breakdown.socialSecurity)
                        : "-"}
                    </td>
                  )}
                  {columnVisibility.otherIncome && (
                    <td className="text-right py-2 px-2 text-independence-700">
                      {breakdown ? formatCurrency(breakdown.otherIncome) : "-"}
                    </td>
                  )}
                  {columnVisibility.rentalIncome && (
                    <td className="text-right py-2 px-2 text-teal-600">
                      {breakdown ? formatCurrency(breakdown.rentalIncome) : "-"}
                    </td>
                  )}
                  {columnVisibility.lifeEvents &&
                    (() => {
                      const income = breakdown?.lifeEventIncome ?? 0
                      const expense = breakdown?.lifeEventExpense ?? 0
                      const net = income - expense
                      if (net === 0)
                        return (
                          <td className="text-right py-2 px-2 text-gray-500">
                            -
                          </td>
                        )
                      return (
                        <td
                          className={`text-right py-2 px-2 font-medium ${net > 0 ? "text-green-700" : "text-red-600"}`}
                        >
                          {hideValues
                            ? HIDDEN_VALUE
                            : `${net > 0 ? "+" : "-"}$${Math.abs(Math.round(net)).toLocaleString()}`}
                        </td>
                      )
                    })()}
                  <td className="text-right py-2 px-2 font-medium border-l border-gray-200">
                    {breakdown ? formatCurrency(breakdown.totalIncome) : "-"}
                  </td>
                  <td className="text-right py-2 px-2 text-gray-600">
                    {formatCurrency(projection.inflationAdjustedExpenses)}
                  </td>
                  <td className="text-right py-2 px-2 text-red-600">
                    {projection.withdrawals > 0
                      ? formatCurrency(projection.withdrawals)
                      : "-"}
                  </td>
                  <td
                    className={`text-right py-2 px-2 font-medium border-l border-gray-200 ${
                      isNegativeBalance ? "text-red-600" : "text-gray-900"
                    }`}
                  >
                    {formatCurrency(projection.endingBalance)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 text-xs text-gray-500">
        <p className="flex flex-wrap gap-x-3">
          {columnVisibility.investment && (
            <span>
              <span className="font-medium text-green-700">
                Investment Growth:
              </span>{" "}
              Net-of-fee return on your investment portfolio (cash + equities) —
              compounds each year, including in independence while you also draw
              down capital. Excludes CPF, pensions &amp; property.
            </span>
          )}
          {columnVisibility.pension && (
            <span>
              <span className="font-medium text-blue-600">Pension:</span>{" "}
              Employer pension
            </span>
          )}
          {columnVisibility.assetPensions && (
            <span>
              <span className="font-medium text-indigo-600">
                Private Pension:
              </span>{" "}
              From pension/insurance assets
            </span>
          )}
          {columnVisibility.lumpSum && (
            <span>
              <span className="font-medium text-pink-600">Lump Sum:</span>{" "}
              One-time policy payouts
            </span>
          )}
          {columnVisibility.socialSecurity && (
            <span>
              <span className="font-medium text-purple-600">
                Govt Benefits:
              </span>{" "}
              Rises with inflation
            </span>
          )}
          {columnVisibility.otherIncome && (
            <span>
              <span className="font-medium text-independence-700">Other:</span>{" "}
              Stays the same
            </span>
          )}
          {columnVisibility.rentalIncome && (
            <span>
              <span className="font-medium text-teal-600">Rental:</span>{" "}
              Property income
            </span>
          )}
          {columnVisibility.lifeEvents && (
            <span>
              <span className="font-medium text-amber-700">Life Events:</span>{" "}
              One-off income/expenses
            </span>
          )}
          <span>
            <span className="font-medium text-red-600">Withdrawals:</span> Drawn
            from portfolio
          </span>
        </p>
      </div>
    </>
  )

  if (embedded) {
    return (
      <div>
        <div className="flex justify-end mb-4">{expandButton}</div>
        {tableContent}
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl shadow-md p-6">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold text-gray-900">
          <i className="fas fa-table text-blue-600 mr-2"></i>
          Income Breakdown
        </h3>
        {expandButton}
      </div>
      {tableContent}
    </div>
  )
}
