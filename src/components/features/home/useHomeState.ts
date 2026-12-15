import useSwr from "swr"
import type {
  RecordedStatement,
  WorkScenariosResponse,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  spendStatementsKey,
  workScenariosKey,
} from "@utils/api/client/independence"
import {
  recurringPayslipKey,
  type RecurringPayslipResponse,
} from "@utils/api/client/payslips"
import { usePayslips } from "@components/features/independence/usePayslips"
import { useIndependenceSettings } from "@components/features/independence/useIndependenceSettings"
import { useSpendLog } from "@components/features/wealth/useSpendLog"
import { useIndependencePlans } from "@hooks/useIndependencePlans"
import { useProposedCountResult } from "@hooks/useProposedCount"
import { isProfileIncomplete } from "@lib/independence/age"
import {
  isJourneyPhased,
  primaryJourney,
} from "@lib/independence/journeyPhases"
import { homeView, loggedSpendMonths, type HomeView } from "@lib/home/homeState"

export interface HomeState {
  /** Undefined until every fact is known: a step is never guessed at. */
  view: HomeView | undefined
  /** A fact could not be loaded, so no view can be trusted. */
  unavailable: boolean
}

/**
 * Gathers what the services know about the user and asks {@link homeView} what
 * the home page says. It decides nothing itself. The portfolio count comes from
 * the page, which already loads the portfolios; undefined while it does, and
 * for good when that request failed, which `portfoliosFailed` says.
 */
export function useHomeState(
  portfolioCount: number | undefined,
  portfoliosFailed: boolean,
): HomeState {
  const payslips = usePayslips()
  const spend = useSpendLog()
  const plans = useIndependencePlans()
  const settings = useIndependenceSettings()
  const proposed = useProposedCountResult()
  const scenarios = useSwr<WorkScenariosResponse>(
    workScenariosKey,
    simpleFetcher(workScenariosKey),
  )
  const recurring = useSwr<RecurringPayslipResponse>(
    recurringPayslipKey,
    simpleFetcher(recurringPayslipKey),
  )
  const statements = useSwr<{ data: RecordedStatement[] }>(
    spendStatementsKey,
    simpleFetcher(spendStatementsKey),
  )

  const unavailable =
    portfoliosFailed ||
    Boolean(payslips.error) ||
    spend.spendUnavailable ||
    Boolean(plans.error) ||
    Boolean(settings.settingsError) ||
    (Boolean(proposed.error) && proposed.count === undefined) ||
    [scenarios, recurring, statements].some((s) => s.error && !s.data)
  if (
    unavailable ||
    portfolioCount === undefined ||
    payslips.isLoading ||
    spend.isLoading ||
    plans.isLoading ||
    !settings.settings ||
    !scenarios.data ||
    !recurring.data ||
    !statements.data ||
    proposed.count === undefined
  )
    return { view: undefined, unavailable }

  return {
    unavailable: false,
    view: homeView({
      portfolioCount,
      payslipDates: payslips.payslips.map((p) => p.payDate),
      payslipTemplate:
        scenarios.data.data.find((s) => s.isCurrent)?.payslipTemplate ?? null,
      hasRecurringPayslip: recurring.data.data !== null,
      spendMonthCount: loggedSpendMonths(spend.sheets),
      profileComplete: !isProfileIncomplete(settings.settings),
      workScenarioCount: scenarios.data.data.length,
      journeyPhased: isJourneyPhased(primaryJourney(plans.plans)),
      statements: statements.data.data,
      proposedCount: proposed.count,
    }),
  }
}
