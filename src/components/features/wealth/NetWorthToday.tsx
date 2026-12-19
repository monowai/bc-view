import React from "react"
import { FormatValue } from "@components/ui/MoneyUtils"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import {
  formatSignedNumber,
  formatSignedPercent,
  signClass,
  signOf,
} from "@lib/formatters"
import type { TodayChange } from "@lib/wealth/liquidityGroups"

/** "+$1,235" as plain text, for a tooltip: the symbol goes after the sign. */
const signedText = (value: number, symbol: string): string => {
  const signed = formatSignedNumber(value, 0)
  return `${signed[0]}${symbol}${signed.slice(1)}`
}

/** "+$1,235" with the privacy-aware amount. */
const SignedMoney: React.FC<{ value: number; symbol: string }> = ({
  value,
  symbol,
}) => (
  <>
    {signOf(value)}
    {symbol}
    <FormatValue value={Math.abs(value)} scale={0} />
  </>
)

/** One signed money figure of today's change, in the data face. */
const Figure: React.FC<{
  value: number
  symbol: string
  tone: string
  children?: React.ReactNode
}> = ({ value, symbol, tone, children }) => (
  <span className={`font-mono font-semibold tabular-nums ${tone}`}>
    <SignedMoney value={value} symbol={symbol} />
    {children}
  </span>
)

/**
 * A labelled term of the day's reconciliation, Markets + Cash flow = Net. The
 * operator leads its term so a wrapped line still reads as the sum.
 */
const Term: React.FC<{
  operator?: string
  label: string
  title?: string
  children: React.ReactNode
}> = ({ operator, label, title, children }) => (
  <span
    className="inline-flex items-baseline gap-1.5 whitespace-nowrap"
    title={title}
  >
    {operator && (
      <span aria-hidden="true" className="font-mono text-gray-500">
        {operator}
      </span>
    )}
    <span className="text-gray-500">{label}</span>
    {children}
  </span>
)

/**
 * Today's change of the net worth, as the wealth page and the home page show
 * it: the market's move with its percent, and when cash moved, Markets + Cash
 * flow = Net. Nothing shows on a day nothing moved, or in hide-values mode.
 */
const NetWorthToday: React.FC<{ change: TodayChange; symbol: string }> = ({
  change: {
    totalValue,
    totalGainOnDay: gain,
    flowsOnDay: flows,
    flowsInOnDay,
    flowsOutOnDay,
  },
  symbol,
}) => {
  const { hideValues } = usePrivacyMode()
  if ((gain === 0 && flows === 0) || hideValues) return null
  // Today's change = market movement (gain, cash excluded) + external cash
  // flows (deposits, income, withdrawals, spending). Yesterday's net worth backs
  // both out, so the market percent is not distorted by today's spending.
  const previousValue = totalValue - gain - flows
  const gainPercent =
    previousValue > 0 ? (
      <span className="ml-1.5 font-normal">
        ({formatSignedPercent(gain / previousValue)})
      </span>
    ) : null

  return (
    <p
      data-testid="net-worth-today"
      className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"
    >
      <span className="font-medium text-gray-500">Today</span>
      {flows === 0 ? (
        <Figure value={gain} symbol={symbol} tone={signClass(gain)}>
          {gainPercent}
        </Figure>
      ) : (
        <>
          {gain !== 0 && (
            <Term label="Markets">
              <Figure value={gain} symbol={symbol} tone={signClass(gain)}>
                {gainPercent}
              </Figure>
            </Term>
          )}
          <Term
            operator={gain !== 0 ? "+" : undefined}
            label="Cash flow"
            title={`In ${signedText(flowsInOnDay, symbol)} · Out ${signedText(flowsOutOnDay, symbol)}`}
          >
            <Figure value={flows} symbol={symbol} tone="text-gray-900" />
          </Term>
          {gain !== 0 && (
            <Term operator="=" label="Net">
              <Figure
                value={gain + flows}
                symbol={symbol}
                tone={signClass(gain + flows)}
              />
            </Term>
          )}
        </>
      )}
    </p>
  )
}

export default NetWorthToday
