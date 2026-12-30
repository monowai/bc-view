import React from "react"
import Link from "next/link"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import { lacksValuation } from "@lib/independence/compositeOutlook"
import PlanWarnings from "@components/features/independence/PlanWarnings"
import type {
  RetirementPlan,
  UserIndependenceSettings,
} from "types/independence"
import { useCompositeProjection } from "@components/features/independence/useCompositeProjection"
import { useCompositeMonteCarloSimulation } from "@components/features/independence/useCompositeMonteCarloSimulation"
import {
  CompositeProjectionProvider,
  CompositeProjectionValue,
  useCompositeProjectionContext,
} from "./composite/CompositeProjectionContext"
import ProjectionFailure from "./ProjectionFailure"
import StagesNeedBirthDate from "./StagesNeedBirthDate"
import PropertySaleChoice from "./PropertySaleChoice"
import PlanVerdict from "./composite/PlanVerdict"
import WealthOverTime from "./composite/WealthOverTime"
import PhaseSpendList from "./composite/PhaseSpendList"
import YearByYearTable from "./composite/YearByYearTable"
import PhasesTab from "./composite/tabs/PhasesTab"
import WorkingYearsSection from "./scenarios/WorkingYearsSection"
import JourneyAssumptionsSection from "./composite/tabs/JourneyAssumptionsSection"
import dynamic from "next/dynamic"
import ChartPlaceholder from "@components/ui/ChartPlaceholder"

const NetWorthTab = dynamic(() => import("./composite/tabs/NetWorthTab"), {
  ssr: false,
  loading: () => <ChartPlaceholder heightClass="h-96" />,
})

/**
 * `plan` reads the projection; `stages`, `wealth` and `assumptions` change it.
 * The page keeps the two kinds apart — settings live behind Set up, never in
 * the same row as the charts — but both need this provider, so both are
 * rendered from here.
 */
type CompositeMode = "plan" | "stages" | "wealth" | "work" | "assumptions"

interface CompositeTabProps {
  plans: RetirementPlan[]
  settings: UserIndependenceSettings | undefined
  /**
   * Active independence plan ("journey") — the row that owns this composite.
   * Resolved by the page from `?plan=`; see useActiveIndependencePlan.
   */
  activePlanId?: string
  mode?: CompositeMode
}

/**
 * A phased independence plan, as one page.
 *
 * This used to be seven sub-tabs — Summary, Phases, Net Worth, FI Overview,
 * Wealth Journey, Stress Test, Year-by-Year — sitting under another five at
 * page level. Two of the seven were settings, three drew wealth against age,
 * and two ran the same Monte Carlo behind separate controls, so the reader had
 * to visit four of them to assemble an answer the tool already had.
 *
 * It now reads top to bottom as one argument: here is whether your plan works,
 * here is the picture it comes from, here is what it buys you — with the
 * ledger and the settings a deliberate step away rather than a peer of the
 * verdict.
 */
export default function CompositeTab({
  plans,
  settings,
  activePlanId,
  mode = "plan",
}: CompositeTabProps): React.ReactElement {
  const projectionState = useCompositeProjection(plans, settings, activePlanId)
  const { result, neverSellIlliquid, isRunning, error, runSimulation } =
    useCompositeMonteCarloSimulation()

  const { phases, displayCurrency, property } = projectionState
  const setNeverSell = (neverSell: boolean): void => {
    property.setNeverSell(neverSell)
    if (result) {
      void runSimulation({
        iterations: result.iterations,
        phases,
        displayCurrency,
        neverSellIlliquid: neverSell,
      })
    }
  }

  const contextValue: CompositeProjectionValue = {
    plans,
    ...projectionState,
    property: { ...property, setNeverSell },
    mc: { result, neverSellIlliquid, isRunning, error, run: runSimulation },
  }

  return (
    <CompositeProjectionProvider value={contextValue}>
      {renderMode(mode)}
    </CompositeProjectionProvider>
  )
}

/**
 * One mode, one surface.
 *
 * A switch rather than a row of `mode === "…" &&` guards: adding a mode to
 * {@link CompositeMode} and forgetting to render anything for it is then a
 * compile error here, instead of a silently blank section on the page.
 */
function renderMode(mode: CompositeMode): React.ReactElement {
  switch (mode) {
    case "stages":
      return <PhasesTab />
    case "wealth":
      return <NetWorthTab />
    case "work":
      return <WorkingYearsSection />
    case "assumptions":
      return <JourneyAssumptionsSection />
    case "plan":
      return <PlanNarrative />
    default: {
      const unhandled: never = mode
      return unhandled
    }
  }
}

function PlanNarrative(): React.ReactElement {
  const {
    projection,
    phases,
    needsBirthDate,
    isLoading,
    isSettled,
    error,
    property,
    mc,
  } = useCompositeProjectionContext()
  const hasRows = (projection?.yearlyProjections?.length ?? 0) > 0

  // Nothing is claimed until the hook has settled. Every state below is an
  // assertion about the plan — that it has no stages, that its projection
  // failed — and none of them are knowable while the journey is still being
  // read or its first request is still in the debounce. Rendering them early
  // flashed a failure notice on a perfectly good plan.
  if (!isSettled) {
    return (
      // role lives here rather than on Spinner: callers already wrap it in
      // their own status region, and nesting two live regions announces the
      // same thing twice.
      <div role="status" className="flex justify-center py-16">
        <Spinner label="Working out your projection..." size="lg" />
      </div>
    )
  }

  if (needsBirthDate) return <StagesNeedBirthDate />

  // Without stages there is no projection to run, and useCompositeProjection
  // returns early without setting an error — so every section below renders
  // null and the page goes silent. Say what's missing instead: this is the
  // state a new plan starts in, and an empty page teaches nobody anything.
  if (!error && phases.length === 0) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-10 text-center dark:border-gray-800 dark:bg-gray-900">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Nothing to project yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-gray-600 dark:text-gray-400">
          Your plan needs at least one stage — a stretch of years with its own
          spending — before we can work out whether the money lasts.
        </p>
        <Link
          href="/independence?view=phases"
          className="mt-5 inline-flex items-center rounded-lg bg-independence-700 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-independence-800 motion-reduce:transition-none"
        >
          <i aria-hidden="true" className="fas fa-sliders-h mr-2" />
          Set up your stages
        </Link>
      </div>
    )
  }

  // One projection, so one failure message. Reported here rather than inside
  // each section: the verdict and the chart both read the same `error`, so
  // letting each render it printed the same sentence twice.
  if (error)
    return (
      <Alert>
        <ProjectionFailure error={error} />
      </Alert>
    )

  // Stages exist but nothing came back and nothing is in flight — the
  // projection service is unreachable or refused the request. Previously this
  // also rendered as an empty page.
  if (!isLoading && !projection) {
    return (
      <Alert>
        We couldn&apos;t work out your projection just now. Refresh to try again
        — your plan and its stages are safe.
      </Alert>
    )
  }

  if (projection && lacksValuation(projection)) {
    return <PlanWarnings projection={projection} />
  }

  return (
    <div className="space-y-8">
      {projection && <PlanWarnings projection={projection} />}
      <PlanVerdict />
      <PropertySaleChoice choice={property} disabled={mc.isRunning} />
      <WealthOverTime />

      {hasRows && (
        <details className="group rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:text-gray-900 sm:px-6 dark:text-gray-300 dark:hover:text-gray-100">
            <i
              aria-hidden="true"
              className="fas fa-chevron-right text-xs text-gray-400 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
            />
            Show the year-by-year numbers
          </summary>
          <div className="border-t border-gray-100 px-4 py-4 sm:px-6 dark:border-gray-800">
            <YearByYearTable />
          </div>
        </details>
      )}

      <PhaseSpendList />
    </div>
  )
}
