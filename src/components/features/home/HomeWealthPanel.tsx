import React from "react"
import Spinner from "@components/ui/Spinner"
import { FormatValue } from "@components/ui/MoneyUtils"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import type { PanelNeeds } from "@lib/home/homeState"
import { WEALTH_QUESTION, wealthAnswer } from "@lib/home/twoQuestions"
import type { HomeDialog } from "./HomeActionControl"
import HomePanel, { ProportionLine } from "./HomePanel"
import { useHomeWealth } from "./useHomeWealth"

/** "What do I have?": the total, its 30-day move and how it is split. */
export default function HomeWealthPanel({
  needs,
  onOpen,
}: {
  needs: PanelNeeds
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  const { netWorth, failed, symbol } = useHomeWealth()
  const { hideValues } = usePrivacyMode()
  const answer = wealthAnswer({ netWorth, failed, hidden: hideValues })
  return (
    <HomePanel area="wealth" needs={needs} onOpen={onOpen}>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
        {WEALTH_QUESTION}
      </h2>
      {answer.kind === "loading" && (
        <p role="status" className="mt-3 text-sm text-gray-600">
          <Spinner label="Adding up what you have…" />
        </p>
      )}
      {answer.kind === "unavailable" && (
        <p className="mt-3 text-sm text-gray-700">{answer.message}</p>
      )}
      {answer.kind === "ready" && (
        <>
          {/* FormatValue hides each amount in hide-values mode. */}
          <p className="mt-3 font-mono text-4xl font-semibold tabular-nums text-gray-900">
            {symbol}
            <FormatValue value={answer.total} scale={0} />
          </p>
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
            {answer.spread}
          </p>
          {answer.split && (
            <ProportionLine
              label={answer.split.label}
              segments={answer.split.segments}
              legend={answer.split.legend}
              testId="home-split"
            />
          )}
        </>
      )}
    </HomePanel>
  )
}
