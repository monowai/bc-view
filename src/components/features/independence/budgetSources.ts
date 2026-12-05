import type {
  PlanExpense,
  PlanExpenseRequest,
  PlanExpensesResponse,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  addWorkScenarioExpense,
  createPlanExpense,
  deletePlanExpense,
  deleteWorkScenarioExpense,
  planExpensesKey,
  planKey,
  planPhaseExpensesKey,
  updatePlanExpense,
  updateWorkScenarioExpense,
  workScenarioExpensesKey,
  workScenariosKey,
} from "@utils/api/client/independence"

/**
 * Where a monthly budget by category is read from and written to: one phase
 * of one owner's expenses, a work plan's or a stage plan's.
 */
export interface BudgetSource {
  /** SWR key of the rows. */
  readKey: string
  read: () => Promise<PlanExpense[]>
  add: (request: PlanExpenseRequest) => Promise<Response>
  update: (expenseId: string, request: PlanExpenseRequest) => Promise<Response>
  remove: (expenseId: string) => Promise<Response>
  expensePhase: NonNullable<PlanExpense["expensePhase"]>
  /** Whether a row keeps the day of the month it leaves the account. */
  dueDays: boolean
  /** Other reads a change makes stale, such as the owner's total. */
  staleKeys: string[]
  /** How the categories are used, for the curious. */
  howItWorks: readonly string[]
}

const WORK_PLAN_HOW_IT_WORKS = [
  "Each category is your monthly spend budget while you work. Together they set the work plan's Monthly Expenses.",
  "A figure is saved when you leave its field. Clear it to remove the category.",
  "Choose a day for an expense that leaves your account on a set date, such as rent. Each new month's spend sheet dates it on that day, or on the month's last day when the month is shorter, and it is withdrawn on its own.",
  "With the rest: paid together with the month's other spend.",
  "A day can be chosen once the category has an amount.",
] as const

const STAGE_HOW_IT_WORKS = [
  "Each category is your monthly spend budget in this stage of your plan.",
  "A figure is saved when you leave its field. Clear it to remove the category.",
] as const

type ExpensePhase = BudgetSource["expensePhase"]

/** A work plan's expenses in `expensePhase`: its WORKING ones while its owner works. */
export function workPlanBudget(
  scenarioId: string,
  expensePhase: ExpensePhase = "WORKING",
): BudgetSource {
  const readKey = workScenarioExpensesKey(scenarioId)
  return {
    readKey,
    read: simpleFetcher(readKey),
    add: (request) => addWorkScenarioExpense(scenarioId, request),
    update: (expenseId, request) =>
      updateWorkScenarioExpense(scenarioId, expenseId, request),
    remove: (expenseId) => deleteWorkScenarioExpense(scenarioId, expenseId),
    expensePhase,
    dueDays: true,
    staleKeys: [workScenariosKey],
    howItWorks: WORK_PLAN_HOW_IT_WORKS,
  }
}

/** A stage plan's expenses in `expensePhase`, as svc-retire names it: RETIREMENT once retired. */
export function stageBudget(
  planId: string,
  expensePhase: ExpensePhase,
): BudgetSource {
  const readKey = planPhaseExpensesKey(planId, expensePhase)
  const fetchRows = simpleFetcher(readKey)
  return {
    readKey,
    read: async () => ((await fetchRows()) as PlanExpensesResponse).data,
    add: (request) => createPlanExpense(planId, request),
    update: (expenseId, request) =>
      updatePlanExpense(planId, expenseId, request),
    remove: (expenseId) => deletePlanExpense(planId, expenseId),
    expensePhase,
    dueDays: false,
    staleKeys: [planExpensesKey(planId), planKey(planId)],
    howItWorks: STAGE_HOW_IT_WORKS,
  }
}
