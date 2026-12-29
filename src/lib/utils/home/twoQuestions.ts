/**
 * The answers to the home page's two questions, once the user is set up:
 * "What do I have?" and "Can I stop working?". Every figure is the backend's;
 * these functions only choose the words, the tone and the shape of the bars.
 * The components draw what they return.
 */
import type { NetWorth, NetWorthClassification } from "types/beancounter"
import type {
  CompositePhaseInfo,
  CompositeProjectionResult,
} from "types/independence"
import {
  countOf,
  formatPercentValue,
  signClass,
  signOf,
} from "@utils/formatters"
import {
  barShare,
  knownShares,
  liquidityColor,
} from "@lib/wealth/liquidityGroups"
import {
  VALUATION_NOT_KNOWN,
  compositeOutlook,
  lacksValuation,
} from "@lib/independence/compositeOutlook"
import { propertyNotes } from "@lib/independence/propertySales"
import { planWarnings } from "@lib/independence/planNotes"
import { isJourneyRetired } from "@lib/independence/retiredMetrics"
import { survivalTone, type SurvivalTone } from "@lib/independence/survivalTone"

/** One entry of a bar's legend: its words, then its figure in the data face. */
export interface LegendEntry {
  text: string
  figure: string
}

/** One stretch of a bar, as wide as its weight. */
export interface BarSegment {
  weight: number
  /** A colour value; without one the bar shades the segment by its place. */
  color?: string
}

/** A one-line bar of proportions, with the words that say the same thing. */
export interface ProportionBar {
  /** The bar read aloud. */
  label: string
  legend: LegendEntry[]
  segments: BarSegment[]
}

/** The 30-day move: an arrow and a word as well as a colour, never colour alone. */
export interface WealthChange {
  arrow: "▲" | "▼" | ""
  word: "Up" | "Down" | ""
  /** Unsigned: the arrow carries the direction. */
  amount: number
  /** The text colour class of a gain, a loss or no move. */
  tone: string
}

/** How many portfolios the total spans: "<lead> <portfolios>". */
export interface WealthSpread {
  lead: string
  /** The count in words: "4 portfolios". */
  portfolios: string
  /** Where the count leads when there are several to choose from. */
  href: string | null
}

/** The list of the user's portfolios. */
export const PORTFOLIOS_PATH = "/portfolios"

export type WealthAnswer =
  | { kind: "loading" }
  | { kind: "unavailable"; message: string }
  | {
      kind: "ready"
      /** Null when something held has no known value. */
      total: number | null
      change: WealthChange | null
      /** What follows the change, or stands alone without one. */
      spread: WealthSpread
      split: ProportionBar | null
    }

export const WEALTH_QUESTION = "What do I have?"

/**
 * How the total splits by liquidity group, percentages as the backend sent
 * them. Without a share for each there is no bar: it would show parts of a
 * total that is not known, or that is zero or less.
 */
export function wealthSplit(
  breakdown: NetWorthClassification[],
): ProportionBar | null {
  if (breakdown.length === 0) return null
  const legend = breakdown.map((group) => ({
    text: group.classification,
    figure: formatPercentValue(group.percentage, 0),
  }))
  return {
    label: breakdown
      .map(({ classification, percentage }) =>
        percentage === null
          ? `${classification} without a share`
          : `${classification} ${percentage.toFixed(0)} percent`,
      )
      .join(", "),
    legend,
    segments: knownShares(breakdown).map(({ classification, percentage }) => ({
      weight: barShare(percentage),
      color: liquidityColor(classification),
    })),
  }
}

/** The arrow and word of a move, by its {@link signOf}. */
const DIRECTION: Record<string, Pick<WealthChange, "arrow" | "word">> = {
  "+": { arrow: "▲", word: "Up" },
  "-": { arrow: "▼", word: "Down" },
  "": { arrow: "", word: "" },
}

function wealthChange(monthChange: number): WealthChange {
  return {
    ...DIRECTION[signOf(monthChange)],
    amount: Math.abs(monthChange),
    tone: signClass(monthChange),
  }
}

/**
 * "What do I have?": the backend's total, its 30-day move when known, and how
 * many portfolios it spans. In hide-values mode the move is left out whole:
 * its arrow and colour would tell what the hidden amount does not.
 */
export function wealthAnswer({
  netWorth,
  failed,
  hidden,
}: {
  netWorth: NetWorth | undefined
  failed: boolean
  hidden: boolean
}): WealthAnswer {
  if (!netWorth)
    return failed
      ? {
          kind: "unavailable",
          message: "Your total could not be worked out just now.",
        }
      : { kind: "loading" }
  const change =
    netWorth.monthChange == null || hidden
      ? null
      : wealthChange(netWorth.monthChange)
  return {
    kind: "ready",
    total: netWorth.totalValue,
    change,
    spread: {
      lead: change ? "in the last 30 days, across" : "Across",
      portfolios: countOf(netWorth.portfolioCount, "portfolio"),
      href: netWorth.portfolioCount > 1 ? PORTFOLIOS_PATH : null,
    },
    split: wealthSplit(netWorth.classificationBreakdown),
  }
}

/** A stage of no years still shows, as its legend entry does. */
const MIN_STAGE_YEARS = 1

/** The plan's stages in age order, each as wide as its years. */
export function stageBar(
  phases: Pick<CompositePhaseInfo, "planName" | "fromAge" | "toAge">[],
): ProportionBar | null {
  if (phases.length === 0) return null
  const ordered = [...phases].sort((a, b) => a.fromAge - b.fromAge)
  return {
    label: `Plan stages: ${ordered
      .map((phase) => `${phase.planName} to ${phase.toAge}`)
      .join(", ")}`,
    legend: ordered.map((phase) => ({
      text: `${phase.planName} to`,
      figure: String(phase.toAge),
    })),
    segments: ordered.map((phase) => ({
      weight: Math.max(phase.toAge - phase.fromAge, MIN_STAGE_YEARS),
    })),
  }
}

export type IndependenceAnswer =
  | { kind: "loading" }
  | { kind: "unavailable"; question: string; message: string }
  | {
      kind: "ready"
      question: string
      headline: string
      sentence: string
      stages: ProportionBar | null
    }

const WORKING_QUESTION = "Can I stop working?"
const RETIRED_QUESTION = "Will my money last?"

function verdictHeadline(
  projection: CompositeProjectionResult,
  retired: boolean,
): string {
  if (!projection.isSustainable) return retired ? "Not as planned" : "Not yet"
  return retired || projection.retirementAge == null
    ? "Yes"
    : `Yes, at ${projection.retirementAge}`
}

/**
 * "Can I stop working?", or for a retired owner "Will my money last?", from
 * the journey's projection. Hide-values mode hides the verdict, its ages and
 * the stages with the money, as the plan page does: an age the money runs out
 * at discloses as much as a balance.
 */
export function independenceAnswer({
  projection,
  neverSell,
  failed,
  reason,
  hidden,
}: {
  projection: CompositeProjectionResult | null
  /** The owner's choice never to sell property for want of money. */
  neverSell: boolean
  failed: boolean
  /** Why it failed, where the service said. */
  reason?: string
  hidden: boolean
}): IndependenceAnswer {
  if (projection && lacksValuation(projection))
    return {
      kind: "unavailable",
      question: isJourneyRetired(projection)
        ? RETIRED_QUESTION
        : WORKING_QUESTION,
      message: VALUATION_NOT_KNOWN,
    }
  const outlook = compositeOutlook(projection ?? undefined)
  if (!projection || !outlook)
    return failed
      ? {
          kind: "unavailable",
          question: WORKING_QUESTION,
          message: reason
            ? `Your plan could not be worked out: ${reason}`
            : "Your plan could not be worked out just now.",
        }
      : { kind: "loading" }
  const retired = isJourneyRetired(projection)
  const question = retired ? RETIRED_QUESTION : WORKING_QUESTION
  if (hidden)
    return {
      kind: "ready",
      question,
      headline: "Your plan is hidden.",
      sentence: "Turn off privacy mode to see where this plan lands.",
      stages: null,
    }
  return {
    kind: "ready",
    question,
    headline: verdictHeadline(projection, retired),
    sentence: [
      outlook.headline,
      ...propertyNotes(projection, neverSell),
      ...planWarnings(projection),
    ].join(" "),
    stages: stageBar(projection.phases),
  }
}

/** The line under the verdict: the test running, or its result. */
export interface OddsLine {
  text: string
  /** Null while the test runs: nothing to tone yet. */
  tone: SurvivalTone | null
}

const ALMOST_ALL = 99

/** The rate as markets in 100: all 100 only when every run lasted. */
function marketsLasted(successRate: number): number {
  return successRate >= 100
    ? 100
    : Math.min(ALMOST_ALL, Math.round(successRate))
}

/**
 * How the plan fared against simulated markets. `test` is null until there is
 * a projection to test. A failed test says nothing: the verdict stands alone.
 */
export function oddsLine(
  test: { successRate: number | undefined; failed: boolean } | null,
): OddsLine | null {
  if (!test || test.failed) return null
  if (test.successRate === undefined)
    return { text: "Testing against bad markets…", tone: null }
  return {
    text: `Lasts in ${marketsLasted(test.successRate)} of 100 simulated markets`,
    tone: survivalTone(test.successRate),
  }
}
