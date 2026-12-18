import React from "react"
import Link from "next/link"
import { FormatValue } from "@components/ui/MoneyUtils"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import type { PanelItem } from "@lib/home/homeState"
import { WEALTH_QUESTION, wealthAnswer } from "@lib/home/twoQuestions"
import { FOCUS, type HomeDialog } from "./HomeActionControl"
import HomePanel, {
  PanelLoading,
  PanelQuestion,
  PanelUnavailable,
  ProportionLine,
} from "./HomePanel"
import { useHomeWealth } from "./useHomeWealth"

/** "What do I have?": the total, its moves today and over 30 days, and how it is split. */
export default function HomeWealthPanel({
  items,
  onOpen,
}: {
  items: PanelItem[]
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  const { netWorth, failed, symbol, holdingsHref } = useHomeWealth()
  const { hideValues } = usePrivacyMode()
  const answer = wealthAnswer({ netWorth, failed, hidden: hideValues })
  return (
    <HomePanel area="wealth" items={items} onOpen={onOpen}>
      <PanelQuestion>{WEALTH_QUESTION}</PanelQuestion>
      {answer.kind === "loading" && (
        <PanelLoading label="Adding up what you have…" />
      )}
      {answer.kind === "unavailable" && (
        <PanelUnavailable message={answer.message} />
      )}
      {answer.kind === "ready" && (
        <>
          {/* FormatValue hides each amount in hide-values mode. */}
          <p className="mt-3 font-mono text-4xl font-semibold tabular-nums text-gray-900">
            <Link
              href={holdingsHref}
              title="View all holdings contributing to your net worth"
              className={`rounded transition-colors hover:text-wealth-600 ${FOCUS}`}
            >
              {symbol}
              <FormatValue value={answer.total} scale={0} />
            </Link>
          </p>
          {answer.dayChange && (
            <p className="mt-1 text-sm text-gray-600">
              <span className="font-medium text-gray-500">Today</span>{" "}
              <span
                data-testid="home-day-change"
                className={`font-mono font-medium tabular-nums ${answer.dayChange.tone}`}
              >
                <span className="sr-only">{answer.dayChange.word} </span>
                <span aria-hidden="true">{answer.dayChange.arrow}</span>{" "}
                {symbol}
                <FormatValue value={answer.dayChange.amount} scale={0} />
              </span>
            </p>
          )}
          <p className="mt-1 text-sm text-gray-600">
            {answer.change && (
              <span
                data-testid="home-change"
                className={`font-mono font-medium tabular-nums ${answer.change.tone}`}
              >
                <span className="sr-only">{answer.change.word} </span>
                <span aria-hidden="true">{answer.change.arrow}</span> {symbol}
                <FormatValue value={answer.change.amount} scale={0} />{" "}
              </span>
            )}
            {answer.spread.lead}{" "}
            {answer.spread.href ? (
              <Link
                href={answer.spread.href}
                className={`rounded text-blue-700 hover:text-blue-800 hover:underline ${FOCUS}`}
              >
                {answer.spread.portfolios}
              </Link>
            ) : (
              answer.spread.portfolios
            )}
          </p>
          {answer.split && (
            <ProportionLine bar={answer.split} testId="home-split" />
          )}
        </>
      )}
    </HomePanel>
  )
}
