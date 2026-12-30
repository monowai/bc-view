import React, { ReactElement } from "react"
import { FormatNumber } from "types/app"
import { NumericFormat } from "react-number-format"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { NO_FIGURE } from "@lib/formatters"

const HIDDEN_VALUE = "****"

export function FormatValue({
  value,
  scale,
  multiplier,
  defaultValue = " ",
  symbol,
  suffix,
  isPublic = false,
}: FormatNumber): ReactElement {
  const { hideValues } = usePrivacyMode()

  if (hideValues && !isPublic) {
    return (
      <>
        {symbol}
        <span className="text-gray-500">{HIDDEN_VALUE}</span>
      </>
    )
  }

  if (typeof value === "number") {
    return (
      <>
        {symbol}
        <NumericFormat
          value={value * (multiplier ? multiplier : 1)}
          displayType={"text"}
          decimalScale={scale ?? 2}
          fixedDecimalScale={true}
          thousandSeparator={true}
          suffix={suffix}
        />
      </>
    )
  }
  return <span>{value === null ? NO_FIGURE : defaultValue}</span>
}

/**
 * Responsive FormatValue that shows dollars only on mobile portrait, full precision on landscape+
 * Mobile portrait (< 640px): No cents
 * Mobile landscape+ (>= 640px): Full precision with cents
 */
export function ResponsiveFormatValue({
  value,
  scale,
  multiplier,
  defaultValue = " ",
  symbol,
  suffix,
  isPublic = false,
}: FormatNumber): ReactElement {
  const { hideValues } = usePrivacyMode()

  if (hideValues && !isPublic) {
    return (
      <>
        {symbol}
        <span className="text-gray-500">{HIDDEN_VALUE}</span>
      </>
    )
  }

  if (typeof value !== "number") {
    return <span>{value === null ? NO_FIGURE : defaultValue}</span>
  }

  const computedValue = value * (multiplier ? multiplier : 1)
  const computedScale = scale !== undefined ? scale : 2

  return (
    <>
      {symbol}
      {/* Mobile portrait: No decimals (dollars only) */}
      <span className="sm:hidden">
        <NumericFormat
          value={computedValue}
          displayType={"text"}
          decimalScale={0}
          fixedDecimalScale={false}
          thousandSeparator={true}
          suffix={suffix}
        />
      </span>
      {/* Mobile landscape and above: Full precision */}
      <span className="hidden sm:inline">
        <NumericFormat
          value={computedValue}
          displayType={"text"}
          decimalScale={computedScale}
          fixedDecimalScale={true}
          thousandSeparator={true}
          suffix={suffix}
        />
      </span>
    </>
  )
}

interface PrivateQuantityProps {
  value: number
  precision?: number
}

/**
 * Privacy-aware quantity display component.
 * Shows "****" when privacy mode is enabled.
 */
export function PrivateQuantity({
  value,
  precision = 0,
}: PrivateQuantityProps): ReactElement {
  const { hideValues } = usePrivacyMode()

  if (hideValues) {
    return <span className="text-gray-500">{HIDDEN_VALUE}</span>
  }

  return (
    <NumericFormat
      value={value}
      displayType="text"
      decimalScale={precision}
      fixedDecimalScale
      thousandSeparator
    />
  )
}
