import React from "react"
import { formatPercent, NO_FIGURE } from "@lib/formatters"
import { holdingYears, formatHoldingPeriod } from "@lib/holdings/holdingPeriod"

interface ProgressBarProps {
  value: number
  maxValue?: number
  showLabel?: boolean
  size?: "sm" | "md" | "lg"
  color?: "blue" | "green" | "red" | "purple" | "gray"
  className?: string
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  maxValue = 100,
  showLabel = true,
  size = "sm",
  color = "blue",
  className = "",
}) => {
  const percentage = Math.min((value / maxValue) * 100, 100)
  const displayValue = value * 100 // Assuming weight comes as decimal (0.15 = 15%)

  const sizeClasses = {
    sm: "h-1.5",
    md: "h-2",
    lg: "h-3",
  }

  const colorClasses = {
    blue: "bg-blue-600",
    green: "bg-green-600",
    red: "bg-red-600",
    purple: "bg-purple-600",
    gray: "bg-gray-500",
  }

  return (
    <div className={`flex items-center space-x-2 ${className}`}>
      {showLabel && (
        <span className="text-xs text-gray-600 min-w-[3rem] text-right">
          {displayValue.toFixed(1)}%
        </span>
      )}
      <div
        className={`flex-1 bg-gray-200 rounded-full ${sizeClasses[size]} min-w-[3rem]`}
      >
        <div
          className={`${sizeClasses[size]} ${colorClasses[color]} rounded-full transition-all duration-300 ease-out`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  )
}

interface AlphaProgressProps {
  /** Null when the holding has no return: no bar, and no figure. */
  irr: number | null
  lastTradeDate?: string
  className?: string
}

export const AlphaProgress: React.FC<AlphaProgressProps> = ({
  irr,
  lastTradeDate,
  className,
}) => {
  // Calculate time-weighted alpha
  const calculateTimeWeightedAlpha = (
    irr: number,
    lastTradeDate?: string,
  ): number => {
    const holdingPeriodYears = holdingYears(lastTradeDate)
    if (holdingPeriodYears === undefined) return irr

    // Apply time penalty/bonus to alpha
    // Shorter holding periods get penalty, longer periods get stability bonus
    let timeFactor = 1
    if (holdingPeriodYears < 0.25) {
      timeFactor = 0.7 // 30% penalty for positions held < 3 months
    } else if (holdingPeriodYears < 1) {
      timeFactor = 0.85 // 15% penalty for positions held < 1 year
    } else if (holdingPeriodYears > 3) {
      timeFactor = 1.1 // 10% bonus for positions held > 3 years
    }

    return irr * timeFactor
  }

  const timeWeightedAlpha =
    irr === null ? null : calculateTimeWeightedAlpha(irr, lastTradeDate)

  // Determine color based on time-weighted alpha performance
  const getColor = (alpha: number): "blue" | "green" | "purple" | "gray" => {
    if (alpha >= 0.15) return "green" // 15%+ = green (excellent)
    if (alpha >= 0.08) return "blue" // 8-15% = blue (good)
    if (alpha >= 0.03) return "purple" // 3-8% = purple (fair)
    return "gray" // <3% = gray (poor)
  }

  const holdingPeriod = formatHoldingPeriod(lastTradeDate)

  return (
    <div className={`relative group flex items-center space-x-2 ${className}`}>
      <div className="text-xs font-medium min-w-[2rem] text-right">
        {holdingPeriod || "N/A"}
      </div>
      <div className="flex-1">
        <ProgressBar
          value={Math.abs(timeWeightedAlpha ?? 0)}
          maxValue={0.3} // Show relative to 30% max for IRR scaling
          showLabel={false} // We'll show our own label
          size="sm"
          color={getColor(timeWeightedAlpha ?? 0)}
        />
      </div>

      {/* Hover tooltip */}
      <div
        className="absolute -top-16 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white text-xs rounded py-2 px-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none whitespace-nowrap shadow-lg border border-gray-600"
        style={{ zIndex: 9999 }}
      >
        <div className="font-semibold">Time-Weighted Alpha</div>
        <div>Raw IRR: {irr === null ? NO_FIGURE : formatPercent(irr, 1)}</div>
        <div>
          Adjusted Alpha:{" "}
          {timeWeightedAlpha === null
            ? NO_FIGURE
            : formatPercent(timeWeightedAlpha, 1)}
        </div>
        {lastTradeDate && (
          <div className="mt-1 text-gray-300">
            Position opened: {new Date(lastTradeDate).toLocaleDateString()}
          </div>
        )}
        <div className="mt-1 text-gray-300">
          {holdingPeriod
            ? `Held for ${holdingPeriod}`
            : "Unknown holding period"}
        </div>
      </div>
    </div>
  )
}

export default ProgressBar
