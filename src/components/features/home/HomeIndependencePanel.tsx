import React from "react"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import type { PanelItem } from "@lib/home/homeState"
import { independenceAnswer, oddsLine } from "@lib/home/twoQuestions"
import type { SurvivalTone } from "@lib/independence/survivalTone"
import ProjectionFailure from "@components/features/independence/ProjectionFailure"
import type { HomeDialog } from "./HomeActionControl"
import HomePanel, {
  PanelLoading,
  PanelQuestion,
  PanelUnavailable,
  ProportionLine,
} from "./HomePanel"
import { useHomeIndependence } from "./useHomeIndependence"

const ODDS_TONE: Record<SurvivalTone, string> = {
  positive: "text-gain",
  warning: "text-warning",
  negative: "text-loss",
}

/** Later stages are lighter; the legend under the bar names them in order. */
const STAGE_SHADES = [
  "bg-independence-800",
  "bg-independence-600",
  "bg-independence-400",
  "bg-independence-200",
]

/**
 * "Can I stop working?": the journey's verdict, how it fares in bad markets,
 * and its stages. The market test arrives after the verdict and never holds
 * it back.
 */
export default function HomeIndependencePanel({
  items,
  onOpen,
}: {
  items: PanelItem[]
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  const { projection, neverSell, failed, error, test } = useHomeIndependence()
  const { hideValues } = usePrivacyMode()
  const answer = independenceAnswer({
    projection,
    neverSell,
    failed,
    reason: error?.message,
    hidden: hideValues,
  })
  const odds = oddsLine(test)
  return (
    <HomePanel area="independence" items={items} onOpen={onOpen}>
      {answer.kind === "loading" ? (
        <PanelLoading label="Working out your plan…" />
      ) : (
        <PanelQuestion>{answer.question}</PanelQuestion>
      )}
      {answer.kind === "unavailable" && (
        <PanelUnavailable
          message={
            error && !projection ? (
              <ProjectionFailure error={error} message={answer.message} />
            ) : (
              answer.message
            )
          }
        />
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
              bar={answer.stages}
              shades={STAGE_SHADES}
              testId="home-stages"
            />
          )}
        </>
      )}
    </HomePanel>
  )
}
