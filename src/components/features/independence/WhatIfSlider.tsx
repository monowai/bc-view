import React from "react"

interface WhatIfSliderProps {
  label: string
  /** Null when not set: shown so, and nothing is reported until it is moved. */
  value: number | null
  onChange: (value: number) => void
  min: number
  max: number
  step: number
  unit: string
  formatValue?: (v: number) => string
}

export default function WhatIfSlider({
  label,
  value,
  onChange,
  min,
  max,
  step,
  unit,
  formatValue,
}: WhatIfSliderProps): React.ReactElement {
  const show = formatValue ?? ((v: number) => `${v > 0 ? "+" : ""}${v}${unit}`)
  const displayValue = value === null ? "Not set" : show(value)
  const isPositive = value !== null && value > 0
  const isNegative = value !== null && value < 0

  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <label className="text-sm font-medium text-gray-700">{label}</label>
        <span
          className={`text-sm font-semibold ${
            isPositive
              ? "text-green-700"
              : isNegative
                ? "text-red-600"
                : "text-gray-600"
          }`}
        >
          {displayValue}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        // The thumb has to rest somewhere; unset, it rests at the start.
        value={value ?? min}
        aria-valuetext={displayValue}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-orange-500 ${value === null ? "opacity-50" : ""}`}
      />
      <div className="flex justify-between text-xs text-gray-500">
        <span>{formatValue ? formatValue(min) : `${min}${unit}`}</span>
        <span>{show(max)}</span>
      </div>
    </div>
  )
}
