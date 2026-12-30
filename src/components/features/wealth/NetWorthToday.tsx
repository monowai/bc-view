import React from "react"
import { FormatValue } from "@components/ui/MoneyUtils"
import LeftOutNote from "@components/ui/LeftOutNote"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import {
  formatKnown,
  formatSignedNumber,
  formatSignedPercent,
  NO_FIGURE,
  signClass,
  signOf,
} from "@lib/formatters"
import { addKnown, lessKnown, partOf, timesKnown } from "@lib/known"
import { changeLeftOut } from "@lib/leftOut"
import type { TodayChange } from "@lib/wealth/liquidityGroups"

/** "+$1,235" as plain text, for a tooltip: the symbol goes after the sign. */
const signedText = (value: number | null, symbol: string): string =>
  formatKnown(value, (known) => {
    const signed = formatSignedNumber(known, 0)
    return `${signed[0]}${symbol}${signed.slice(1)}`
  })

/** "+$1,235" with the privacy-aware amount. */
const SignedMoney: React.FC<{ value: number | null; symbol: string }> = ({
  value,
  symbol,
}) =>
  value === null ? (
    <>{NO_FIGURE}</>
  ) : (
    <>
      {signOf(value)}
      {symbol}
      <FormatValue value={Math.abs(value)} scale={0} />
    </>
  )

/** One signed money figure of today's change, in the data face. */
const Figure: React.FC<{
  value: number | null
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
 * The day's move as a fraction, null when there is nothing to measure it
 * against. An older svc-position does not send it: it is then measured against
 * yesterday's net worth, which backs out both the move and the external cash
 * flows, so today's spending does not distort it.
 */
function gainFraction({
  totalValue,
  totalGainOnDay: gain,
  gainOnDayPercent,
  flowsOnDay: flows,
}: TodayChange): number | null {
  if (gainOnDayPercent !== undefined) return timesKnown(gainOnDayPercent, 0.01)
  return partOf(gain, lessKnown(lessKnown(totalValue, gain), flows))
}

/**
 * Today's change of the net worth, as the wealth page and the home page show
 * it: the market's move with its percent, and when cash moved, Markets + Cash
 * flow = Net. A holding restated today is not in it, and is named. Nothing
 * shows on a day nothing moved, or in hide-values mode; a move that is not
 * known shows a dash.
 */
const NetWorthToday: React.FC<{ change: TodayChange; symbol: string }> = ({
  change,
  symbol,
}) => {
  const {
    totalGainOnDay: gain,
    flowsOnDay: flows,
    flowsInOnDay,
    flowsOutOnDay,
    leftOut,
    standaloneCompositeValue,
  } = change
  const { hideValues } = usePrivacyMode()
  const notCounted = changeLeftOut(leftOut)
  const isStill = gain === 0 && flows === 0 && notCounted.length === 0
  if (isStill || hideValues) return null
  const fraction = gainFraction(change)
  // The portfolio list measures its percent without the outside accounts.
  const percentIsOf = standaloneCompositeValue === 0 ? "" : " of net worth"
  const gainPercent = fraction !== null && (
    <span className="ml-1.5 font-normal">
      ({formatSignedPercent(fraction)}
      {percentIsOf})
    </span>
  )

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
                value={addKnown(gain, flows)}
                symbol={symbol}
                tone={signClass(addKnown(gain, flows))}
              />
            </Term>
          )}
        </>
      )}
      <LeftOutNote leftOut={notCounted} />
    </p>
  )
}

export default NetWorthToday
