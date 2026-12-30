import React from "react"
import { GroupedSubtotals } from "types/beancounter"
import { changeLeftOut, gainLeftOut, valueLeftOut } from "@lib/leftOut"
import LeftOutNote from "@components/ui/LeftOutNote"
import { FormatValue, ResponsiveFormatValue } from "@components/ui/MoneyUtils"
import { formatSignedPercent, signClass } from "@lib/formatters"
import { getSubTotalCellClasses as getCellClasses } from "@lib/holdings/cellClasses"

interface SubTotalProps extends GroupedSubtotals {
  positionCount: number
}

/**
 * Builds the 13 data cells (header indices 0-12) for a group's subtotals.
 * Shared by the group's SubTotal footer row and the collapsed GroupBar so the
 * two always show identical figures. The leading asset/label cell is rendered
 * separately by each caller.
 */
export function buildSubTotalCells({
  groupBy,
  subTotals,
  valueIn,
}: GroupedSubtotals): React.ReactNode[] {
  const gainOnDay = subTotals[valueIn].gainOnDay
  const isCashGroup = groupBy.toLowerCase() === "cash"

  // Don't show change values for Cash groups
  const gainOnDayElement = isCashGroup ? (
    "-"
  ) : (
    <React.Fragment key="gainOnDay">
      <span
        className={`tabular-nums ${signClass(gainOnDay, "text-slate-600")}`}
      >
        <ResponsiveFormatValue value={gainOnDay} />
      </span>
      <LeftOutNote
        leftOut={changeLeftOut(subTotals[valueIn].leftOut)}
        className="block text-xs font-normal"
      />
    </React.Fragment>
  )

  return [
    "-", // asset.price column
    gainOnDayElement, // asset.change - shows gainOnDay sum on mobile (hidden for Cash)
    gainOnDayElement, // gain.onday (hidden)
    "-", // quantity
    <ResponsiveFormatValue
      key="costValue"
      value={subTotals[valueIn].costValue}
    />, // cost
    <ResponsiveFormatValue
      key="marketValue"
      value={subTotals[valueIn].marketValue}
    />, // summary.value
    <span
      key="irr"
      data-testid="subtotal-irr"
      className={`tabular-nums ${signClass(subTotals[valueIn].irr, "text-slate-600")}`}
    >
      {formatSignedPercent(subTotals[valueIn].irr)}
    </span>,
    <ResponsiveFormatValue
      key="dividends"
      value={subTotals[valueIn].dividends}
    />, // summary.dividends
    <ResponsiveFormatValue
      key="unrealisedGain"
      value={subTotals[valueIn].unrealisedGain}
    />, // gain.unrealised
    <ResponsiveFormatValue
      key="realisedGain"
      value={subTotals[valueIn].realisedGain}
    />, // gain.realised
    <span
      key="weight"
      className={`tabular-nums ${signClass(subTotals[valueIn].weight, "text-slate-600")}`}
    >
      <FormatValue
        value={subTotals[valueIn].weight}
        multiplier={100}
        suffix="%"
        isPublic
      />
    </span>, // weight (swapped with irr)
    "-", // alpha
    <React.Fragment key="totalGain">
      <ResponsiveFormatValue value={subTotals[valueIn].totalGain} />
      <LeftOutNote
        leftOut={gainLeftOut(subTotals[valueIn].leftOut)}
        className="block text-xs font-normal"
      />
    </React.Fragment>, // gain
  ]
}

export default function SubTotal({
  groupBy,
  subTotals,
  valueIn,
  positionCount,
}: SubTotalProps): React.ReactElement | null {
  // Skip subtotal when there's only 1 position - it would duplicate the row values
  if (positionCount <= 1) {
    return null
  }

  const cells = buildSubTotalCells({ groupBy, subTotals, valueIn })

  return (
    <tbody className="font-medium">
      <tr>
        <td colSpan={14} className="border-t border-wealth-200"></td>
      </tr>
      <tr
        key={groupBy}
        className="holding-footer text-xs sm:text-sm bg-wealth-50/60 hover:bg-wealth-100/60 transition-colors duration-150"
      >
        <td className="px-0.5 py-1.5 sm:px-1 md:px-2 xl:px-3 text-left font-semibold text-wealth-700">
          Sub Total - {subTotals[valueIn].currency.code}{" "}
          <LeftOutNote
            leftOut={valueLeftOut(subTotals[valueIn].leftOut)}
            className="block text-xs font-normal"
          />
        </td>
        {cells.map((item, index) => (
          <td key={index} className={getCellClasses(index)}>
            {item}
          </td>
        ))}
      </tr>
    </tbody>
  )
}
