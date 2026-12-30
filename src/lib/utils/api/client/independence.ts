/**
 * Browser-side calls to the independence API (`/api/independence/...`,
 * svc-retire), plus the lump-sum projection (`/api/projection/lump-sum`).
 *
 * Keys double as SWR cache keys: keep them byte-identical, since
 * `mutate(key)` elsewhere relies on the exact string. Request functions own
 * the URL, method, headers and body and return the raw `Response`, so each
 * caller keeps its own error wording.
 */
import { dataOrThrow, jsonInit, throwIfFailed } from "@utils/api/client/request"
import type {
  LumpSumProjection,
  LumpSumProjectionRequest,
  PayslipTemplateRequest,
  PlanExpense,
  PlanExpenseRequest,
  StatementAccountChanged,
  StatementCategory,
  StatementRecordRequest,
} from "types/independence"

const base = "/api/independence"

// Plans (phases)
export const plansKey = `${base}/plans`
export const planKey = (planId: string): string => `${plansKey}/${planId}`
export const planDetailsKey = (planId: string): string =>
  `${planKey(planId)}/details`
export const planExpensesKey = (planId: string): string =>
  `${planKey(planId)}/expenses`
export const planExpenseUrl = (planId: string, expenseId: string): string =>
  `${planExpensesKey(planId)}/${expenseId}`
/** One phase of a plan's expenses; svc-retire filters them. */
export const planPhaseExpensesKey = (
  planId: string,
  phase: NonNullable<PlanExpense["expensePhase"]>,
): string => `${planExpensesKey(planId)}?phase=${phase}`
export const planPropertiesKey = (planId: string): string =>
  `${planKey(planId)}/properties`
/** The user's monthly spend log, months `from`..`to` inclusive (`YYYY-MM`). */
export const spendKey = (from: string, to: string): string =>
  `${base}/spend?from=${from}&to=${to}`
/** One month's spend form (`YYYY-MM`): rows, budgets and what was recorded. */
export const spendSheetKey = (month: string): string =>
  `${base}/spend/${month}/sheet`
/**
 * The recorded spend months from `from` (`YYYY-MM`), newest first: to `to`
 * inclusive, or with no `to` every later month recorded, months saved ahead too.
 */
export const spendSheetsKey = (from: string, to?: string): string =>
  `${base}/spend/sheets?from=${from}${to ? `&to=${to}` : ""}`
/** The budget spend is measured against: a work plan or a stage plan, or none. */
export const spendBudgetKey = `${base}/spend/budget`
/** The card statements the user recorded, newest first. */
export const spendStatementsKey = `${base}/spend/statements`
/** A month's (`YYYY-MM`) counted card lines in one category, oldest first. */
export const cardLinesKey = (month: string, categoryLabelId: string): string =>
  `${spendStatementsKey}/lines?${new URLSearchParams({ month, category: categoryLabelId })}`
/** Every view of the spend log: refresh them all after a save. */
export const isSpendKey = (key: unknown): boolean =>
  typeof key === "string" &&
  (key.startsWith(`${base}/spend/`) || key.startsWith(`${base}/spend?`))

/** The user's journeys (IndependencePlan). */
export const independencePlansKey = `${base}/independence-plans`

// Work scenarios
export const workScenariosKey = `${base}/work-scenarios`
export const workScenarioKey = (scenarioId: string): string =>
  `${workScenariosKey}/${scenarioId}`
export const deletedWorkScenariosKey = `${workScenariosKey}/deleted`
export const workScenarioContributionsKey = (scenarioId: string): string =>
  `${workScenarioKey(scenarioId)}/contributions`
export const workScenarioExpensesKey = (scenarioId: string): string =>
  `${workScenarioKey(scenarioId)}/expenses`
export const workScenarioPayslipTemplateUrl = (scenarioId: string): string =>
  `${workScenarioKey(scenarioId)}/payslip-template`

export const independenceSettingsKey = `${base}/settings`
export const expenseCategoriesKey = `${base}/categories`
export const independenceScenariosKey = `${base}/scenarios`
export const lifestyleCatalogKey = (currency?: string): string =>
  currency
    ? `${base}/lifestyle-catalog?currency=${encodeURIComponent(currency)}`
    : `${base}/lifestyle-catalog`

// Projections
export const projectionKey = (planId: string): string =>
  `${base}/projection/${planId}`
export const monteCarloUrl = (planId: string): string =>
  `${projectionKey(planId)}/monte-carlo`
/**
 * [currency] is the salary's: svc-retire restates CPF's SGD limits in it.
 * No age: svc-retire takes the owner's from their stored date of birth.
 */
export const definedContributionKey = (
  salary: number,
  currency: string,
): string =>
  `${base}/projection/defined-contribution?salary=${salary}&currency=${encodeURIComponent(currency)}`
export const compositeProjectionUrl = `${base}/composite/projection`
export const compositeScenariosUrl = `${base}/composite/scenarios`
export const compositeMonteCarloUrl = `${base}/composite/monte-carlo`
export const lumpSumProjectionUrl = "/api/projection/lump-sum"

// CPF
/**
 * [currency] is the salary's: svc-retire restates CPF's SGD limits in it.
 * No age: svc-retire takes the owner's from their stored date of birth.
 */
export const cpfContributionPreviewKey = (
  monthlySalary: number,
  currency: string,
): string =>
  `${base}/cpf/contribution-preview?monthlySalary=${monthlySalary}&currency=${encodeURIComponent(currency)}`
/** Base URL; the caller appends the query string. */
export const cpfBalanceSeriesUrl = `${base}/cpf/balance-series`
/** Base URL; the caller appends the query string. */
export const cpfPolicyBalanceSeriesUrl = `${base}/cpf/policy-balance-series`

export function getPlans(): Promise<Response> {
  return fetch(plansKey)
}

export function createPlan(request: unknown): Promise<Response> {
  return fetch(plansKey, jsonInit("POST", request))
}

/** PATCH replaces the whole plan: send every field, not a delta. */
export function updatePlan(
  planId: string,
  request: unknown,
): Promise<Response> {
  return fetch(planKey(planId), jsonInit("PATCH", request))
}

export function deletePlan(planId: string): Promise<Response> {
  return fetch(planKey(planId), { method: "DELETE" })
}

export function exportPlan(planId: string): Promise<Response> {
  return fetch(`${planKey(planId)}/export`)
}

export function importPlan(planData: unknown): Promise<Response> {
  return fetch(`${plansKey}/import`, jsonInit("POST", planData))
}

export function copyPlan(planId: string, name: string): Promise<Response> {
  return fetch(`${planKey(planId)}/copy`, jsonInit("POST", { name }))
}

export function setPrimaryPlan(planId: string): Promise<Response> {
  return fetch(`${planKey(planId)}/primary`, { method: "POST" })
}

export function transferPlan(planId: string): Promise<Response> {
  return fetch(`${planKey(planId)}/transfer`, { method: "POST" })
}

/** URL for generating a plan's phases; `fetch`-injectable callers use it. */
export const planPhasesUrl = (planId: string): string =>
  `${planKey(planId)}/phases`

export function generatePlanPhases(
  planId: string,
  request: unknown,
): Promise<Response> {
  return fetch(planPhasesUrl(planId), jsonInit("POST", request))
}

export function getPlanExpenses(planId: string): Promise<Response> {
  return fetch(planExpensesKey(planId))
}

export function createPlanExpense(
  planId: string,
  expense: unknown,
): Promise<Response> {
  return fetch(planExpensesKey(planId), jsonInit("POST", expense))
}

export function updatePlanExpense(
  planId: string,
  expenseId: string,
  request: PlanExpenseRequest,
): Promise<Response> {
  return fetch(planExpenseUrl(planId, expenseId), jsonInit("PATCH", request))
}

export function deletePlanExpense(
  planId: string,
  expenseId: string,
): Promise<Response> {
  return fetch(planExpenseUrl(planId, expenseId), { method: "DELETE" })
}

export function createPlanProperty(
  planId: string,
  request: unknown,
): Promise<Response> {
  return fetch(planPropertiesKey(planId), jsonInit("POST", request))
}

export function deletePlanProperty(
  planId: string,
  assetId: string,
): Promise<Response> {
  return fetch(`${planPropertiesKey(planId)}/${encodeURIComponent(assetId)}`, {
    method: "DELETE",
  })
}

export function getWorkScenarios(): Promise<Response> {
  return fetch(workScenariosKey)
}

export function createWorkScenario(request: unknown): Promise<Response> {
  return fetch(workScenariosKey, jsonInit("POST", request))
}

export function updateWorkScenario(
  scenarioId: string,
  request: unknown,
): Promise<Response> {
  return fetch(workScenarioKey(scenarioId), jsonInit("PATCH", request))
}

/** Replace the work plan's payslip template. */
export function savePayslipTemplate(
  scenarioId: string,
  template: PayslipTemplateRequest,
): Promise<Response> {
  return fetch(
    workScenarioPayslipTemplateUrl(scenarioId),
    jsonInit("PUT", template),
  )
}

export function saveWorkScenarioContributions(
  scenarioId: string,
  request: unknown,
): Promise<Response> {
  return fetch(
    workScenarioContributionsKey(scenarioId),
    jsonInit("POST", request),
  )
}

export function addWorkScenarioExpense(
  scenarioId: string,
  request: PlanExpenseRequest,
): Promise<Response> {
  return fetch(workScenarioExpensesKey(scenarioId), jsonInit("POST", request))
}

export function updateWorkScenarioExpense(
  scenarioId: string,
  expenseId: string,
  request: PlanExpenseRequest,
): Promise<Response> {
  return fetch(
    `${workScenarioExpensesKey(scenarioId)}/${expenseId}`,
    jsonInit("PATCH", request),
  )
}

export function deleteWorkScenarioExpense(
  scenarioId: string,
  expenseId: string,
): Promise<Response> {
  return fetch(`${workScenarioExpensesKey(scenarioId)}/${expenseId}`, {
    method: "DELETE",
  })
}

export function updateIndependenceSettings(
  request: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(independenceSettingsKey, {
    ...jsonInit("PATCH", request),
    ...(signal ? { signal } : {}),
  })
}

export function runProjection(
  planId: string,
  request: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(projectionKey(planId), {
    ...jsonInit("POST", request),
    ...(signal ? { signal } : {}),
  })
}

/** Record a reviewed card statement into the spend log; each line counts once. */
export function recordStatement(
  request: StatementRecordRequest,
): Promise<Response> {
  return fetch(`${base}/spend/statements`, jsonInit("POST", request))
}

/**
 * Delete a recorded statement: its lines come out of the months they fell in, or,
 * with [keepSpend], stay counted in the budget while the statement goes.
 */
export function deleteStatement(
  id: string,
  keepSpend = false,
  restoreManual = false,
): Promise<Response> {
  const url = recordedStatementKey(id)
  const flags = [
    keepSpend && "keepSpend=true",
    restoreManual && "restoreManual=true",
  ]
    .filter(Boolean)
    .join("&")
  return fetch(flags ? `${url}?${flags}` : url, { method: "DELETE" })
}

/** One recorded statement: its lines, to continue its review. */
export const recordedStatementKey = (id: string): string =>
  `${base}/spend/statements/${encodeURIComponent(id)}`

/** Fetch a recorded statement's lines, to continue its review. */
export function recordedStatement(
  id: string,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(recordedStatementKey(id), { signal })
}

/** How the statements of each of the user's accounts are recorded; one not listed keeps the closing balance only. */
export const statementAccountsKey = `${spendStatementsKey}/accounts`

/** Have an account's statements post every line, or keep only the closing balance; what that replaced. */
export async function changeStatementAccount(
  cashAssetId: string,
  everyLine: boolean,
): Promise<StatementAccountChanged> {
  const res = await fetch(
    `${statementAccountsKey}/${encodeURIComponent(cashAssetId)}`,
    jsonInit("PUT", { everyLine }),
  )
  await throwIfFailed(res, "The account could not be changed.")
  return (await res.json()) as StatementAccountChanged
}

/** How a statement's lines were recorded before, one per line in order; changes nothing. */
export function recordedStatementLines(
  request: StatementRecordRequest,
): Promise<Response> {
  return fetch(`${base}/spend/statements/recorded`, jsonInit("POST", request))
}

/** Replace one month of the user's spend entries. */
export function saveSpend(month: string, request: unknown): Promise<Response> {
  return fetch(`${base}/spend/${month}`, jsonInit("PUT", request))
}

export function runMonteCarlo(
  planId: string,
  request: unknown,
): Promise<Response> {
  return fetch(monteCarloUrl(planId), jsonInit("POST", request))
}

export function runCompositeProjection(request: unknown): Promise<Response> {
  return fetch(compositeProjectionUrl, jsonInit("POST", request))
}

export function runCompositeScenarios(request: unknown): Promise<Response> {
  return fetch(compositeScenariosUrl, jsonInit("POST", request))
}

export function runCompositeMonteCarlo(request: unknown): Promise<Response> {
  return fetch(compositeMonteCarloUrl, jsonInit("POST", request))
}

export async function projectLumpSum(
  request: LumpSumProjectionRequest,
): Promise<LumpSumProjection> {
  return dataOrThrow(
    await fetch(lumpSumProjectionUrl, jsonInit("POST", request)),
    "Failed to project the payout",
  )
}

// ---- Card statement read ----

export const statementReadUrl = "/api/agent/statement"

/**
 * Have a card statement read, and each line placed in one of [categories].
 * Records nothing. Each call is a paid model call: never fire it speculatively.
 * `consent`: the user has redacted an image of a statement and agrees to its being
 * sent whole to the model's provider. svc-agent reads an image only with it.
 */
export function readStatement(
  file: File,
  categories: StatementCategory[],
  signal?: AbortSignal,
  consent = false,
): Promise<Response> {
  // No Content-Type: the browser sets it, with the multipart boundary.
  return fetch(statementReadUrl, {
    method: "POST",
    body: statementForm(file, categories, consent),
    signal,
  })
}

/** The upload svc-agent reads a statement from, a card's or a bank account's. */
export function statementForm(
  file: File,
  categories: StatementCategory[],
  consent: boolean,
): FormData {
  const body = new FormData()
  body.append("file", file)
  if (consent) body.append("consent", "true")
  // A JSON part: svc-agent binds it to the categories list by its content type.
  body.append(
    "categories",
    new Blob([JSON.stringify(categories)], { type: "application/json" }),
  )
  return body
}
