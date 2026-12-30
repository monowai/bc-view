import React, { useCallback, useMemo, useState } from "react"
import { Currency, HoldingContract } from "types/beancounter"
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts"
import {
  WealthSummary,
  barShare,
  knownShares,
  liquidityColor,
} from "@lib/wealth/liquidityGroups"
import { formatPercentValue } from "@lib/formatters"
import { drawable, notDrawnNote } from "@lib/known"
import {
  transformToAllocationSlices,
  GroupingMode,
} from "@lib/allocation/aggregateHoldings"
import { FormatValue } from "@components/ui/MoneyUtils"
import Spinner from "@components/ui/Spinner"
import LeftOutNote from "@components/ui/LeftOutNote"
import OutsideAccountsNote from "@components/features/wealth/OutsideAccountsNote"
import WealthSection from "@components/features/wealth/WealthSection"
import AllocationControls from "@components/features/allocation/AllocationControls"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { leavesOutDebt, mergeLeftOut, valueLeftOut } from "@lib/leftOut"
import { getLocalValue, setLocalValue } from "@lib/storage/localState"

const GROUP_BY_STORAGE_KEY = "wealth-allocation-groupby"
const PAGE_SIZE = 10

const wholeNumber = (value: number): string =>
  value.toLocaleString(undefined, { maximumFractionDigits: 0 })

const GROUP_LABELS: Record<GroupingMode, string> = {
  category: "Category",
  sector: "Sector",
  asset: "Asset",
  market: "Market",
}

interface AssetAllocationChartsProps {
  summary: WealthSummary
  /** Those of the net worth, with their PORTFOLIO values in the display currency. */
  holdings: HoldingContract | undefined
  /** The holdings are still to come. */
  isLoading?: boolean
  displayCurrency: Currency | null
  collapsed: boolean
  onToggle: () => void
}

const AssetAllocationCharts: React.FC<AssetAllocationChartsProps> = ({
  summary,
  holdings,
  isLoading = false,
  displayCurrency,
  collapsed,
  onToggle,
}) => {
  // Grouping preference persists across sessions; defaults to "asset".
  const [groupBy, setGroupBy] = useState<GroupingMode>(() =>
    getLocalValue<GroupingMode>(GROUP_BY_STORAGE_KEY, "asset"),
  )
  const [page, setPage] = useState(0)
  const handleGroupByChange = useCallback((next: GroupingMode): void => {
    setGroupBy(next)
    setLocalValue(GROUP_BY_STORAGE_KEY, next)
    setPage(0) // item count differs per grouping; restart paging
  }, [])

  const allocationData = useMemo(
    () =>
      holdings
        ? transformToAllocationSlices(
            holdings,
            groupBy,
            ValueIn.PORTFOLIO,
          ).filter(({ value }) => value !== 0) // sold: a row of nothing
        : [],
    [holdings, groupBy],
  )

  const leftOut = mergeLeftOut(allocationData.map((s) => s.leftOut))
  const drawn = drawable(allocationData)
  const notDrawn = notDrawnNote(allocationData)

  // Clamp the active page if the underlying data shrinks beneath it.
  const pageCount = Math.max(1, Math.ceil(allocationData.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageStart = safePage * PAGE_SIZE
  const pagedSlices = allocationData.slice(pageStart, pageStart + PAGE_SIZE)

  // The asset grouping always reads as a list (one row per holding) so every
  // holding stays legible; other groupings keep the pie while the slice count
  // is small and only fall back to the list for a long tail, or when there is no
  // total to share out. Pagination chrome shows once there is more than one
  // page, regardless of grouping.
  const asList =
    groupBy === "asset" ||
    allocationData.length > PAGE_SIZE ||
    leavesOutDebt(leftOut)
  const showPagination = allocationData.length > PAGE_SIZE

  if (summary.portfolioBreakdown.length === 0) return null

  return (
    <WealthSection
      title="Asset Allocation"
      icon="fa-chart-pie"
      collapsed={collapsed}
      onToggle={onToggle}
    >
      <>
        <AllocationControls
          groupBy={groupBy}
          onGroupByChange={handleGroupByChange}
          valueIn={ValueIn.PORTFOLIO}
          onValueInChange={() => {}}
          hideValueIn
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:divide-x lg:divide-gray-100">
          {/* Grouped Allocation — driven by the group-by control. The asset
                grouping always renders as a (paged) list so every holding is
                legible; other groupings show a pie while the slice count is
                short and fall back to the list only for a long tail. */}
          <div className="lg:pr-6">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">
              {`By ${GROUP_LABELS[groupBy]}`}{" "}
              <LeftOutNote
                leftOut={leftOut}
                className="font-normal text-gray-500"
              />
            </h3>
            {isLoading ? (
              <div className="flex items-center justify-center h-64">
                <Spinner label="Loading..." />
              </div>
            ) : allocationData.length === 0 ? (
              <div className="flex items-center justify-center h-64 text-gray-500">
                No allocation data available
              </div>
            ) : !asList ? (
              <>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={drawn}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={2}
                        dataKey="value"
                        nameKey="label"
                      >
                        {drawn.map((slice) => (
                          <Cell key={slice.key} fill={slice.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => [
                          `${displayCurrency?.symbol}${wholeNumber(Number(value))}`,
                          "Value",
                        ]}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                {notDrawn && (
                  <p className="mt-2 text-xs text-gray-500">{notDrawn}</p>
                )}
              </>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  {pagedSlices.map((slice) => (
                    <div
                      key={slice.key}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="text-sm text-gray-700 truncate">
                          {slice.label}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 shrink-0">
                        <span className="text-sm font-semibold text-gray-900 tabular-nums">
                          <FormatValue
                            symbol={displayCurrency?.symbol}
                            value={slice.value}
                            scale={0}
                          />
                        </span>
                        <span className="text-xs text-gray-500 tabular-nums w-12 text-right">
                          {formatPercentValue(slice.percentage)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {showPagination && (
                  <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-200">
                    <button
                      type="button"
                      onClick={() => setPage(safePage - 1)}
                      disabled={safePage === 0}
                      className="text-sm text-gray-600 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <i className="fas fa-chevron-left mr-1"></i>Prev
                    </button>
                    <span className="text-xs text-gray-500 tabular-nums">
                      {pageStart + 1}–
                      {Math.min(pageStart + PAGE_SIZE, allocationData.length)}{" "}
                      of {allocationData.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage(safePage + 1)}
                      disabled={safePage >= pageCount - 1}
                      className="text-sm text-gray-600 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Next<i className="fas fa-chevron-right ml-1"></i>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Liquidity Breakdown */}
          <div className="lg:pl-6">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">
              By Liquidity{" "}
              <LeftOutNote
                leftOut={valueLeftOut(summary.leftOut)}
                className="font-normal text-gray-500"
              />
            </h3>
            <div className="flex flex-col gap-3">
              {/* Stacked bar overview */}
              <div className="flex h-2 gap-px rounded-full overflow-hidden">
                {knownShares(summary.classificationBreakdown).map((item) => (
                  <div
                    key={item.classification}
                    className="transition-all"
                    style={{
                      width: `${barShare(item.percentage)}%`,
                      backgroundColor: liquidityColor(item.classification),
                    }}
                    title={`${item.classification}: ${item.percentage.toFixed(1)}%`}
                  />
                ))}
              </div>

              {/* Category rows */}
              <div className="flex flex-col gap-2 mt-1">
                {summary.classificationBreakdown.map((item) => (
                  <div
                    key={item.classification}
                    className="flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{
                          backgroundColor: liquidityColor(item.classification),
                        }}
                      />
                      <span className="text-sm text-gray-700">
                        {item.classification}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-gray-900 tabular-nums">
                        <FormatValue
                          symbol={displayCurrency?.symbol}
                          value={item.value}
                          scale={0}
                        />
                      </span>
                      <span className="text-xs text-gray-500 tabular-nums w-12 text-right">
                        {formatPercentValue(item.percentage)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Market exposure callout */}
              {(() => {
                const investment = summary.classificationBreakdown.find(
                  (c) => c.classification === "Investment",
                )
                return (
                  <div className="mt-2 pt-3 border-t border-gray-200">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">
                        Market Exposure
                      </span>
                      <span className="text-base font-semibold text-gray-900 tabular-nums">
                        {formatPercentValue(
                          investment ? investment.percentage : 0,
                        )}
                      </span>
                    </div>
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
        <OutsideAccountsNote
          value={summary.standaloneCompositeValue}
          symbol={displayCurrency?.symbol}
          where="charts"
          className="mt-4"
        />
      </>
    </WealthSection>
  )
}

export default AssetAllocationCharts
