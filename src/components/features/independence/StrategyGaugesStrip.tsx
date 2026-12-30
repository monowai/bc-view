import React from "react"
import type { FiMetrics, HeadlineMetric } from "types/independence"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import PensionGauge, { type PensionGaugeProps } from "./PensionGauge"
import type { StrategyView } from "./strategyView"
import {
  RETIREMENT_PROGRESS_TOOLTIP,
  RETIREMENT_PROGRESS_OFFTRACK_TOOLTIP,
} from "@lib/independence/gaugeTooltips"

export interface StrategyGaugesStripProps {
  /** Live FiMetrics from the latest projection. Undefined while calculating. */
  fiMetrics?: FiMetrics
  /**
   * When true, lays out the gauges in a 2-column grid (suitable for the
   * sticky ScenarioBar). When false, stacks them vertically (suitable for
   * the Metrics tab Pension/Self-funded sections).
   */
  compact?: boolean
  /**
   * Active strategy view. Promotes the matching gauge to the headline slot
   * (first position). "ALL" falls back to FIRE for the headline.
   */
  view?: StrategyView
  /**
   * When true, renders only the headline gauge (single bar) instead of the
   * full strip. Used by the sticky ScenarioBar so the header stays compact.
   */
  singleHeadline?: boolean
  /**
   * The plan's effective headline metric from the projection. When its gauge
   * has data it wins the headline slot, so this strip reports the same
   * percentage as the plans-list card and the Wealth tab (both of which pick
   * via `pickHeadlineGauge`). Omit it to let `view` alone drive the headline —
   * the page does that once the user picks a view explicitly.
   */
  headlineMetric?: HeadlineMetric
  /**
   * Backend says the plan depletes before life expectancy. When set, the
   * Retirement-Age FI gauge is caveated ("based on the 4% rule") so a high %
   * can't read as success while the off-track header carries the real
   * headline. Other gauges are unaffected.
   */
  offTrack?: boolean
}

/**
 * Inline strip of the four pension-saver gauges: FIRE Progress,
 * Retirement-Age FI, Income Coverage, Self-funded years.
 *
 * Renders a placeholder when fiMetrics is undefined so the strip keeps its
 * layout slot during projection recalculations — avoids layout shift.
 */
export default function StrategyGaugesStrip({
  fiMetrics,
  compact = false,
  view = "ALL",
  singleHeadline = false,
  headlineMetric,
  offTrack = false,
}: StrategyGaugesStripProps): React.ReactElement {
  const { hideValues } = usePrivacyMode()
  const ordered = orderGauges(
    buildGauges(fiMetrics, hideValues, offTrack, view),
    view,
    headlineMetric,
  )
  const gauges = singleHeadline ? ordered.slice(0, 1) : ordered

  const containerClass = compact
    ? "grid grid-cols-1 sm:grid-cols-2 gap-3"
    : "space-y-3"

  return (
    <div className={containerClass}>
      {gauges.map(({ key, ...rest }) => (
        <PensionGauge key={key} {...rest} />
      ))}
    </div>
  )
}

/**
 * Headline-slot gauge per view, in priority order — the first one that exists
 * wins. Coast FI sits ahead of the static FIRE Progress so the headline
 * responds to the scenario's blended return (FIRE Progress is a today snapshot
 * and never moves with returns).
 */
const VIEW_HEADLINE_KEYS: Record<StrategyView, string[]> = {
  FIRE: ["coast-fi", "fire"],
  // Pensions have no FI — the meaningful progress is how much of retirement
  // expenses guaranteed income covers. Fall back to retirement-age FI when
  // income coverage isn't available.
  PENSION: ["income-coverage", "retirement-age-fi", "coast-fi", "fire"],
  HYBRID: ["bridge", "coast-fi", "fire"],
  ALL: ["coast-fi", "fire"],
}

/** Gauge that carries each backend headline metric. */
const METRIC_GAUGE_KEYS: Record<HeadlineMetric, string> = {
  EARLY_RETIREMENT_PROGRESS: "fire",
  RETIREMENT_AGE_FI: "retirement-age-fi",
  INCOME_COVERAGE: "income-coverage",
  BRIDGE_PROGRESS: "bridge",
}

/**
 * Promotes the headline gauge to position 0 so it stays visible if the strip
 * is truncated. The plan's own headline metric wins when its gauge has data —
 * that keeps this strip agreeing with the plans-list card and the Wealth tab.
 * Otherwise the view's priority list decides; with view = ALL and no metric,
 * gauges keep their natural order.
 */
function orderGauges(
  gauges: PensionGaugeProps[],
  view: StrategyView,
  headlineMetric?: HeadlineMetric,
): PensionGaugeProps[] {
  const pinnedKey = headlineMetric ? METRIC_GAUGE_KEYS[headlineMetric] : null
  const headline =
    (pinnedKey ? gauges.find((g) => g.key === pinnedKey) : undefined) ??
    VIEW_HEADLINE_KEYS[view]
      .map((key) => gauges.find((g) => g.key === key))
      .find((g): g is PensionGaugeProps => g != null)
  if (!headline) return gauges
  const rest = gauges.filter((g) => g.key !== headline.key)
  return [headline, ...rest]
}

function buildGauges(
  fi: FiMetrics | undefined,
  hideValues: boolean,
  offTrack: boolean,
  view: StrategyView,
): PensionGaugeProps[] {
  const fiProgress = fi?.fiProgress ?? null
  const out: PensionGaugeProps[] = [
    {
      key: "fire",
      label: "FIRE Progress",
      tooltip:
        "Classic FIRE: liquid investments vs 25× net annual expenses (4% safe withdrawal rate). A snapshot of today's assets — not affected by return or inflation assumptions (those drive the on-track verdict and the My Path chart).",
      value: fiProgress,
      hideValues,
      format: (v) => `${v.toFixed(1)}%`,
    },
  ]

  // Coast FI: how close current assets are to compounding (no further
  // contributions) to the FI Number by retirement. Uses the plan's blended
  // return, so unlike FIRE Progress it MOVES as the scenario's return changes.
  if (fi?.coastFiProgress != null) {
    out.push({
      key: "coast-fi",
      label: "Coast FI Progress",
      tooltip:
        "How close your current liquid assets are to compounding — on the scenario's blended return, with no further contributions — to your FI Number by retirement age. Moves as you change the return assumptions.",
      value: fi.coastFiProgress,
      hideValues,
      format: (v) => `${v.toFixed(1)}%`,
    })
  }

  // Pension-strategy headline: liquid + the present value of guaranteed
  // pension income vs the FI Number. Only when pension income is configured.
  if (fi?.retirementAgeFiProgress != null) {
    out.push({
      key: "retirement-age-fi",
      label: "Retirement-Age Progress",
      tooltip: offTrack
        ? RETIREMENT_PROGRESS_OFFTRACK_TOOLTIP
        : RETIREMENT_PROGRESS_TOOLTIP,
      value: fi.retirementAgeFiProgress,
      hideValues,
      format: (v) => `${v.toFixed(1)}%`,
    })
  }

  if (fi?.incomeCoverageAtRetirement != null) {
    out.push({
      key: "income-coverage",
      // In the Pension view this gauge is the headline: a pension has no FI, so
      // the meaningful progress is how much of expenses guaranteed income covers.
      label: view === "PENSION" ? "Pension Progress" : "Income Coverage",
      tooltip:
        "Share of your retirement expenses covered by your guaranteed income (pension, social security, etc.) at retirement age.",
      value: fi.incomeCoverageAtRetirement,
      hideValues,
      format: (v) => `${v.toFixed(1)}%`,
    })
  }

  if (
    fi?.bridgeProgress != null &&
    fi.bridgeYears != null &&
    fi.bridgeYearsNeeded != null
  ) {
    const years = fi.bridgeYears
    const needed = fi.bridgeYearsNeeded
    out.push({
      key: "bridge",
      label: "Self-funded years",
      tooltip:
        "Years of full expenses your liquid pot covers vs years to your pension payout age.",
      value: fi.bridgeProgress,
      hideValues,
      format: () => `${years.toFixed(1)} / ${needed}y`,
    })
  }

  return out
}
