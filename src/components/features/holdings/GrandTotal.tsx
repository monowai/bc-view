import { HoldingsInCurrency } from "types/beancounter"
import React, { ReactElement } from "react"
import { changeLeftOut, gainLeftOut, valueLeftOut } from "@lib/leftOut"
import LeftOutNote from "@components/ui/LeftOutNote"
import SoldNote from "@components/ui/SoldNote"
import { FormatValue, ResponsiveFormatValue } from "@components/ui/MoneyUtils"
import { formatSignedPercent } from "@lib/formatters"
import { headers, HEADER_INDICES } from "./Header"
import { GRANDTOTAL_LAYOUT } from "./constants"

interface GrandTotalProps extends HoldingsInCurrency {
  /** Totals converted to a currency that is none of the "Value in" ones. */
  isCustomCurrency?: boolean
}

// Totals all subtotal values.
export default function GrandTotal({
  holdings,
  valueIn,
  isCustomCurrency = false,
}: GrandTotalProps): ReactElement {
  if (!holdings.viewTotals) return <tbody />

  const totalsLabel =
    holdings.totalsIn === valueIn && !isCustomCurrency
      ? valueIn
      : holdings.viewTotals.currency.code

  // GrandTotal data: skips first column (Price), maps to headers[1-12]
  const gainOnDay = holdings.viewTotals.gainOnDay
  const data: {
    /** Null when not known; undefined where a column has no total. */
    value: number | null | undefined
    colSpan: number
    multiplier?: number
  }[] = [
    { value: gainOnDay, colSpan: 1 }, // Maps to CHANGE% (headers[1]) - shows gainOnDay sum on mobile
    { value: gainOnDay, colSpan: 1 }, // Maps to GAIN_ON_DAY (headers[2]) - hidden
    { value: undefined, colSpan: 1 }, // Maps to QUANTITY (headers[3]) - no total for quantity
    { value: holdings.viewTotals.costValue, colSpan: 1 }, // Maps to COST (headers[4])
    { value: holdings.viewTotals.marketValue, colSpan: 1 }, // Maps to MARKET_VALUE (headers[5])
    { value: holdings.viewTotals.irr, colSpan: 1 }, // Maps to IRR (headers[6])
    { value: holdings.viewTotals.dividends, colSpan: 1 }, // Maps to DIVIDENDS (headers[7])
    { value: holdings.viewTotals.unrealisedGain, colSpan: 1 }, // Maps to UNREALISED_GAIN (headers[8])
    { value: holdings.viewTotals.realisedGain, colSpan: 1 }, // Maps to REALISED_GAIN (headers[9])
    { value: holdings.viewTotals.weight, colSpan: 1, multiplier: 100 }, // Maps to WEIGHT (headers[10]) - swapped with irr
    { value: undefined, colSpan: 1 }, // Maps to ALPHA (headers[11])
    { value: holdings.viewTotals.totalGain, colSpan: 1 }, // Maps to TOTAL_GAIN (headers[12])
  ]

  return (
    <tfoot
      className="grand-totals sticky bottom-0 z-30 bg-blue-50"
      key={holdings.portfolio.code + "totals"}
    >
      <tr>
        <td
          colSpan={GRANDTOTAL_LAYOUT.TOTAL_CELLS}
          className="h-px p-0 bg-blue-200"
        />
      </tr>
      <tr
        key={valueIn}
        className="holding-footer text-sm bg-blue-50 text-blue-600 border-b border-blue-100"
      >
        <td className="px-0.5 py-1.5 sm:px-1 md:px-2 xl:px-3 text-sm font-semibold text-left text-blue-900 bg-blue-100/80">
          <div>{`Value in ${totalsLabel}`}</div>
          <LeftOutNote
            leftOut={valueLeftOut(holdings.viewTotals.leftOut)}
            className="text-xs font-normal"
          />
          <SoldNote
            count={holdings.soldHidden}
            className="block text-xs font-normal"
          />
        </td>
        {/* Skip Price column - hidden on mobile portrait, visible on landscape (640px+) */}
        <td colSpan={1} className="hidden sm:table-cell bg-blue-100/60" />
        {data.map((item, index) => {
          // Explicit mapping for each data position to ensure correct alignment
          // Data array order matches header order: Change, GainOnDay, Quantity, Cost, MarketValue, Weight, Dividends, etc.
          let headerIndex
          switch (index) {
            case 0:
              headerIndex = HEADER_INDICES.CHANGE
              break // change (gainOnDay sum on mobile)
            case 1:
              headerIndex = HEADER_INDICES.GAIN_ON_DAY
              break // gainOnDay (hidden)
            case 2:
              headerIndex = HEADER_INDICES.QUANTITY
              break // quantity (empty - no total)
            case 3:
              headerIndex = HEADER_INDICES.COST
              break // costValue
            case 4:
              headerIndex = HEADER_INDICES.MARKET_VALUE
              break // marketValue
            case 5:
              headerIndex = HEADER_INDICES.IRR
              break // irr (swapped with weight)
            case 6:
              headerIndex = HEADER_INDICES.DIVIDENDS
              break // dividends
            case 7:
              headerIndex = HEADER_INDICES.UNREALISED_GAIN
              break // unrealisedGain
            case 8:
              headerIndex = HEADER_INDICES.REALISED_GAIN
              break // realisedGain
            case 9:
              headerIndex = HEADER_INDICES.WEIGHT
              break // weight (swapped with irr)
            case 10:
              headerIndex = HEADER_INDICES.ALPHA
              break // alpha (no total)
            case 11:
              headerIndex = HEADER_INDICES.TOTAL_GAIN
              break // totalGain
            default:
              headerIndex = index + 1
          }

          const header = headers[headerIndex]

          // All columns follow header rules exactly
          let visibility
          if (header && "hidden" in header && header.hidden) {
            visibility = "hidden" // Hidden on all screens
          } else if (header?.mobile) {
            visibility = "" // Visible on all screens if mobile: true
          } else if (header?.medium) {
            visibility = "hidden sm:table-cell" // Hidden on mobile portrait, visible on landscape (640px+)
          } else {
            visibility = "hidden xl:table-cell"
          }

          // Get alignment from headers array
          const alignment = header?.align || "right"

          // Determine color for gainOnDay, change, IRR, and weight columns
          // Use lighter tints for better contrast on blue background
          let colorClass = ""
          if (
            (headerIndex === HEADER_INDICES.GAIN_ON_DAY ||
              headerIndex === HEADER_INDICES.CHANGE ||
              headerIndex === HEADER_INDICES.IRR ||
              headerIndex === HEADER_INDICES.WEIGHT) &&
            typeof item.value === "number"
          ) {
            if (item.value < 0) {
              colorClass = "text-red-600"
            } else if (item.value > 0) {
              colorClass = "text-emerald-700"
            }
          }

          // Add monospace for numeric columns
          const isNumeric =
            headerIndex === HEADER_INDICES.COST ||
            headerIndex === HEADER_INDICES.MARKET_VALUE ||
            headerIndex === HEADER_INDICES.DIVIDENDS ||
            headerIndex === HEADER_INDICES.UNREALISED_GAIN ||
            headerIndex === HEADER_INDICES.REALISED_GAIN ||
            headerIndex === HEADER_INDICES.TOTAL_GAIN
          const fontClass = isNumeric ? "tabular-nums" : ""

          // Apply same padding logic as Header and Rows
          const padding = "px-0.5 py-1.5 sm:px-1 md:px-2 xl:px-3"

          return (
            <td
              key={index}
              colSpan={item.colSpan}
              className={`${padding} bg-blue-100/60 text-xs md:text-sm font-medium text-${alignment} ${visibility} ${colorClass} ${fontClass}`}
            >
              {headerIndex === HEADER_INDICES.IRR ? (
                formatSignedPercent(item.value)
              ) : item.value !== undefined ? (
                <>
                  {/* Use ResponsiveFormatValue for monetary amounts, FormatValue for percentages */}
                  {headerIndex === HEADER_INDICES.WEIGHT ? (
                    <FormatValue
                      value={item.value}
                      multiplier={100}
                      suffix="%"
                      isPublic
                    />
                  ) : (
                    <ResponsiveFormatValue
                      value={
                        headerIndex === HEADER_INDICES.CHANGE &&
                        item.value !== null
                          ? Math.abs(item.value)
                          : item.value
                      }
                    />
                  )}
                </>
              ) : (
                ""
              )}
              {(headerIndex === HEADER_INDICES.CHANGE ||
                headerIndex === HEADER_INDICES.GAIN_ON_DAY) && (
                <LeftOutNote
                  leftOut={changeLeftOut(holdings.viewTotals.leftOut)}
                  className="block text-xs font-normal"
                />
              )}
              {headerIndex === HEADER_INDICES.TOTAL_GAIN && (
                <LeftOutNote
                  leftOut={gainLeftOut(holdings.viewTotals.leftOut)}
                  className="block text-xs font-normal"
                />
              )}
            </td>
          )
        })}
      </tr>
    </tfoot>
  )
}
