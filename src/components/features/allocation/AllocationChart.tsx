import React from "react"
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts"
import type { LeftOut } from "types/beancounter"
import { AllocationSlice, slicesTotal } from "@lib/allocation/aggregateHoldings"
import LeftOutNote from "@components/ui/LeftOutNote"
import { FormatValue } from "@components/ui/MoneyUtils"
import { formatPercentValue } from "@lib/formatters"
import { drawable, notDrawnNote, percentOf } from "@lib/known"
import { leavesOutDebt, mergeLeftOut } from "@lib/leftOut"

interface AllocationChartProps {
  data: AllocationSlice[]
  /** The service's total of all slices. */
  totalValue: number | null
  currencySymbol?: string
  excludedCategories?: Set<string>
  onToggleCategory?: (category: string) => void
}

interface TooltipPayload {
  payload: AllocationSlice
}

interface CustomTooltipProps {
  active?: boolean
  payload?: TooltipPayload[]
}

const CustomTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const slice = payload[0].payload
    return (
      <div className="bg-white border border-gray-200 rounded-lg shadow-lg p-3">
        <p className="font-semibold text-gray-900">{slice.label}</p>
        <p className="text-gray-600">
          <FormatValue value={slice.value} /> (
          {formatPercentValue(slice.percentage)})
        </p>
      </div>
    )
  }
  return null
}

interface AllocationLegendProps {
  data: AllocationSlice[]
  /** What the filtered total does not count. */
  leftOut: LeftOut[]
  currencySymbol: string
  filteredTotal: number | null
  totalValue: number | null
  /** A group shown is left out of the filtered total. */
  isFiltered: boolean
  excludedCategories?: Set<string>
  onToggleCategory?: (category: string) => void
}

const AllocationLegend: React.FC<AllocationLegendProps> = ({
  data,
  leftOut,
  currencySymbol,
  filteredTotal,
  totalValue,
  isFiltered,
  excludedCategories = new Set(),
  onToggleCategory,
}) => {
  return (
    <div className="flex flex-col h-full justify-center">
      {onToggleCategory && (
        <p className="text-xs text-gray-500 mb-2">Click to exclude/include</p>
      )}
      <div className="space-y-1.5">
        {data.map((slice, index) => {
          const isExcluded = excludedCategories.has(slice.key)
          return (
            <div
              key={index}
              className={`flex items-center justify-between ${
                onToggleCategory
                  ? "cursor-pointer hover:bg-gray-50 rounded px-2 py-1 -mx-2"
                  : ""
              } ${isExcluded ? "opacity-40" : ""}`}
              onClick={() => onToggleCategory?.(slice.key)}
            >
              <div className="flex items-center min-w-0">
                <div
                  className={`w-3 h-3 rounded-sm mr-2 flex-shrink-0 ${isExcluded ? "bg-gray-300" : ""}`}
                  style={{
                    backgroundColor: isExcluded ? undefined : slice.color,
                  }}
                />
                <span
                  className={`text-sm truncate ${isExcluded ? "text-gray-500 line-through" : "text-gray-700"}`}
                >
                  {slice.label}
                </span>
              </div>
              <div className="flex items-center space-x-3 flex-shrink-0 ml-2">
                <span
                  className={`text-sm font-medium tabular-nums ${isExcluded ? "text-gray-500" : "text-gray-900"}`}
                >
                  <FormatValue symbol={currencySymbol} value={slice.value} />
                </span>
                <span className="text-sm w-14 text-right tabular-nums text-gray-500">
                  {isExcluded ? "-" : formatPercentValue(slice.percentage)}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      {/* Total section */}
      <div className="mt-4 pt-3 border-t border-gray-200">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-gray-700">
            {isFiltered ? "Filtered Total" : "Total"}
          </span>
          <span className="text-lg font-bold text-gray-900 tabular-nums">
            <FormatValue symbol={currencySymbol} value={filteredTotal} />
          </span>
        </div>
        <div className="text-right">
          <LeftOutNote leftOut={leftOut} />
        </div>
        {isFiltered && (
          <div className="flex items-center justify-between mt-1">
            <span className="text-xs text-gray-500">Full Total</span>
            <span className="text-sm text-gray-500 tabular-nums">
              <FormatValue symbol={currencySymbol} value={totalValue} />
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

const AllocationChart: React.FC<AllocationChartProps> = ({
  data,
  totalValue,
  currencySymbol = "$",
  excludedCategories = new Set(),
  onToggleCategory,
}) => {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No allocation data available
      </div>
    )
  }

  // Filter out excluded categories for the chart
  const filteredData = data.filter(
    (slice) => !excludedCategories.has(slice.key),
  )

  // Recalculate percentages based on filtered total
  const isFiltered = filteredData.length < data.length
  const filteredTotal = isFiltered ? slicesTotal(filteredData) : totalValue
  const leftOut = mergeLeftOut(filteredData.map((slice) => slice.leftOut))
  const notDrawn = notDrawnNote(filteredData)
  const chartData = drawable(filteredData).map((slice) => ({
    ...slice,
    percentage: percentOf(slice.value, filteredTotal),
  }))

  return (
    <div className="w-full">
      {/* Side-by-side layout: Legend on left, Chart on right */}
      <div className="flex flex-col-reverse lg:flex-row lg:items-center lg:gap-8">
        {/* Legend */}
        <div className="flex-1 lg:w-1/2 mt-4 lg:mt-0">
          <AllocationLegend
            data={data.map((slice) => {
              // Recalculate percentage for included items based on filtered total
              if (!excludedCategories.has(slice.key)) {
                return {
                  ...slice,
                  percentage: percentOf(slice.value, filteredTotal),
                }
              }
              return slice
            })}
            leftOut={leftOut}
            currencySymbol={currencySymbol}
            filteredTotal={filteredTotal}
            totalValue={totalValue}
            isFiltered={isFiltered}
            excludedCategories={excludedCategories}
            onToggleCategory={onToggleCategory}
          />
        </div>

        {/* Donut Chart, or why there are no shares to draw */}
        <div className="flex-shrink-0 lg:w-1/2">
          {leavesOutDebt(leftOut) ? (
            <LeftOutNote leftOut={leftOut} />
          ) : (
            <>
              <div className="h-64 lg:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="value"
                      nameKey="label"
                    >
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              {notDrawn && <p className="text-xs text-gray-500">{notDrawn}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default AllocationChart
