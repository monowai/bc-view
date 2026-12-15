import React from "react"
import Spinner from "@components/ui/Spinner"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import type { PanelNeeds } from "@lib/home/homeState"
import { independenceAnswer, oddsLine } from "@lib/home/twoQuestions"
import type { SurvivalTone } from "@lib/independence/survivalTone"
import type { HomeDialog } from "./HomeActionControl"
import HomePanel, { ProportionLine } from "./HomePanel"
import { useHomeIndependence } from "./useHomeIndependence"

const ODDS_TONE: Record<SurvivalTone, string> = {
  positive: "text-gain",
  warning: "text-warning",
  negative: "text-loss",
}

/** Later stages are lighter; the legend under the bar names them in order. */
const STAGE_SHADES = [
  "bg-independence-700",
  "bg-independence-500",
  "bg-independence-200",
]

/**
 * "Can I stop working?": the journey's verdict, how it fares in bad markets,
 * and its stages. The market test arrives after the verdict and never holds
 * it back.
 */
export default function HomeIndependencePanel({
  needs,
  onOpen,
}: {
  needs: PanelNeeds
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  const { projection, failed, test } = useHomeIndependence()
  const { hideValues } = usePrivacyMode()
  const answer = independenceAnswer({ projection, failed, hidden: hideValues })
  const odds = oddsLine(test)
  return (
    <HomePanel area="independence" needs={needs} onOpen={onOpen}>
      {answer.kind === "loading" ? (
        <p role="status" className="mt-3 text-sm text-gray-600">
          <Spinner label="Working out your plan…" />
        </p>
      ) : (
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
          {answer.question}
        </h2>
      )}
      {answer.kind === "unavailable" && (
        <p className="mt-3 text-sm text-gray-700">{answer.message}</p>
      )}
      {answer.kind === "ready" && (
        <>
          <p className="mt-3 text-4xl font-bold tracking-tight text-gray-900">
            {answer.headline}
          </p>
          <p className="mt-1 text-sm text-gray-600">{answer.sentence}</p>
          {odds && (
            <p
              className={`mt-1 text-sm ${
                odds.tone
                  ? `font-medium ${ODDS_TONE[odds.tone]}`
                  : "text-gray-600"
              }`}
            >
              {odds.text}
            </p>
          )}
          {answer.stages && (
            <ProportionLine
              label={answer.stages.label}
              segments={answer.stages.segments.map((stage, i) => ({
                weight: stage.weight,
                className: STAGE_SHADES[i % STAGE_SHADES.length],
              }))}
              legend={answer.stages.legend}
              testId="home-stages"
            />
          )}
        </>
      )}
    </HomePanel>
  )
}
