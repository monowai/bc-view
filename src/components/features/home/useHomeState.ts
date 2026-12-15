import useSwr from "swr"
import type { Portfolio } from "types/beancounter"
import type {
  RecordedStatement,
  WorkScenariosResponse,
} from "types/independence"
import { portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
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
import { useSpendSheets } from "@components/features/wealth/useSpendLog"
import { useRegistration } from "@contexts/RegistrationContext"
import { useIndependencePlans } from "@hooks/useIndependencePlans"
import { useProposedCountResult } from "@hooks/useProposedCount"
import { isProfileIncomplete } from "@lib/independence/age"
import {
  isJourneyPhased,
  primaryJourney,
} from "@lib/independence/journeyPhases"
import {
  currentPayslipTemplate,
  homeView,
  loggedSpendMonths,
  payslipRecurs,
  type HomeView,
} from "@lib/home/homeState"

export interface HomeState {
  /** Undefined until every fact is known: a step is never guessed at. */
  view: HomeView | undefined
  /** A fact could not be loaded, so no view can be trusted. */
  unavailable: boolean
}

/**
 * Gathers what the services know about the user and asks {@link homeView} what
 * the home page says. It decides nothing itself. The portfolios are read under
 * the page's own key, so the two share one request.
 */
export function useHomeState(): HomeState {
  const { isRegistered } = useRegistration()
  const portfolios = useSwr<{ data: Portfolio[] }>(
    // Only once registered, as the page asks.
    isRegistered ? portfoliosKey : null,
    simpleFetcher(portfoliosKey),
  )
  const payslips = usePayslips()
  const spend = useSpendSheets()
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
    Boolean(payslips.error) ||
    spend.spendUnavailable ||
    Boolean(plans.error) ||
    Boolean(settings.settingsError) ||
    (Boolean(proposed.error) && proposed.count === undefined) ||
    [portfolios, scenarios, recurring, statements].some(
      (s) => s.error && !s.data,
    )
  // Not loaded is not none: no count until the portfolios have arrived.
  const portfolioCount = portfolios.data?.data?.length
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
      payslipTemplate: currentPayslipTemplate(scenarios.data.data),
      hasRecurringPayslip: payslipRecurs(recurring.data.data),
      spendMonthCount: loggedSpendMonths(spend.sheets),
      profileComplete: !isProfileIncomplete(settings.settings),
      workScenarioCount: scenarios.data.data.length,
      journeyPhased: isJourneyPhased(primaryJourney(plans.plans)),
      statements: statements.data.data,
      proposedCount: proposed.count,
    }),
  }
}
