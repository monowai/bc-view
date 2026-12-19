import useSwr from "swr"
import type {
  AssetsWithoutInstitution,
  PayslipsResponse,
  Portfolio,
} from "types/beancounter"
import type {
  IndependencePlansResponse,
  RecordedStatement,
  WorkScenariosResponse,
} from "types/independence"
import { portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
import {
  independencePlansKey,
  spendStatementsKey,
  workScenariosKey,
} from "@utils/api/client/independence"
import {
  payslipsKey,
  recurringPayslipKey,
  type RecurringPayslipResponse,
} from "@utils/api/client/payslips"
import {
  fetchMissingInstitutions,
  missingInstitutionsKey,
} from "@utils/api/client/institutions"
import { useIndependenceSettings } from "@components/features/independence/useIndependenceSettings"
import { useSpendSheets } from "@components/features/wealth/useSpendLog"
import { useRegistration } from "@contexts/RegistrationContext"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { useProposedCountResult } from "@hooks/useProposedCount"
import { PAYSLIP_PROVIDER } from "@lib/independence/payslipRef"
import { useValuations } from "@hooks/useValuations"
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
  proposedPayslips,
  valuationsDueCount,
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
  const payslips = useSwr<PayslipsResponse>(
    payslipsKey,
    simpleFetcher(payslipsKey),
  )
  const spend = useSpendSheets()
  const plans = useSwr<IndependencePlansResponse>(
    independencePlansKey,
    simpleFetcher(independencePlansKey),
  )
  const settings = useIndependenceSettings()
  // Payslips waiting for the owner are asked about one by one, so their legs
  // are left out of the count of transactions to review.
  const proposed = useProposedCountResult(PAYSLIP_PROVIDER)
  const { hideValues } = usePrivacyMode()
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
  // Never makes the page unavailable: failed, the page goes without its item.
  const valuations = useValuations()
  // The institutions page reads it under the same key; failed, the same.
  const missing = useSwr<AssetsWithoutInstitution, Error>(
    missingInstitutionsKey,
    fetchMissingInstitutions,
  )

  // A failed refresh keeps what was already loaded: only a fact never
  // loaded makes the page unavailable.
  const unavailable =
    spend.spendUnavailable ||
    (Boolean(settings.settingsError) && !settings.settings) ||
    (Boolean(proposed.error) && proposed.count === undefined) ||
    [portfolios, payslips, plans, scenarios, recurring, statements].some(
      (s) => s.error && !s.data,
    )
  // Not loaded is not none: no count until the portfolios have arrived.
  const portfolioCount = portfolios.data?.data?.length
  if (
    unavailable ||
    portfolioCount === undefined ||
    !payslips.data ||
    spend.isLoading ||
    !plans.data ||
    !settings.settings ||
    !scenarios.data ||
    !recurring.data ||
    !statements.data ||
    proposed.count === undefined ||
    (!valuations.valuations && !valuations.error) ||
    (!missing.data && !missing.error)
  )
    return { view: undefined, unavailable }

  return {
    unavailable: false,
    view: homeView({
      portfolioCount,
      payslipDates: payslips.data.data.map((p) => p.payDate),
      payslipTemplate: currentPayslipTemplate(scenarios.data.data),
      hasRecurringPayslip: payslipRecurs(recurring.data.data),
      spendMonthCount: loggedSpendMonths(spend.sheets),
      profileComplete: !isProfileIncomplete(settings.settings),
      workScenarioCount: scenarios.data.data.length,
      journeyPhased: isJourneyPhased(primaryJourney(plans.data.data)),
      statements: statements.data.data,
      proposedCount: proposed.count,
      proposedPayslips: proposedPayslips(payslips.data.data),
      hideValues,
      valuationsDue: valuationsDueCount(valuations.valuations),
      needsInstitution: missing.data?.count ?? 0,
    }),
  }
}
