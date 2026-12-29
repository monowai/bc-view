/**
 * Shared test fixtures for Independence (svc-retire) types.
 *
 * Each builder takes `Partial<T>` overrides over a fully-formed default.
 */
import type {
  CompositeProjectionResult,
  DrawStatus,
  IndependencePlan,
  PayslipTemplate,
  RetirementPlan,
  SpendMonthSummary,
  SpendSheetResponse,
  SpendSheetRow,
  StatementLineRecord,
  UserIndependenceSettings,
  WorkScenario,
} from "types/independence"
import type { PropertyChoice } from "@components/features/independence/usePropertyChoice"
import type { CompositeProjectionValue } from "@components/features/independence/composite/CompositeProjectionContext"

/** svc-retire's refusal of a plan with pay whose owner set no retirement age. */
export const retirementAgeMissing = {
  message:
    "Set the age you plan to retire at: a plan with pay needs to know when it stops",
  code: "RETIREMENT_AGE_MISSING",
}

/** A complete RetirementPlan (phase) as svc-retire returns it. */
export function makePlan(
  overrides: Partial<RetirementPlan> = {},
): RetirementPlan {
  return {
    id: "plan-1",
    ownerId: "owner-1",
    name: "Test Plan",
    planningHorizonYears: 30,
    lifeExpectancy: 90,
    monthlyExpenses: 3000,
    expensesCurrency: "SGD",
    cashReturnRate: 0.02,
    equityReturnRate: 0.07,
    housingReturnRate: 0.03,
    inflationRate: 0.03,
    cashAllocation: 20,
    equityAllocation: 60,
    housingAllocation: 20,
    pensionMonthly: 0,
    socialSecurityMonthly: 0,
    otherIncomeMonthly: 0,
    workingIncomeMonthly: 0,
    workingExpensesMonthly: 0,
    taxesMonthly: 0,
    bonusMonthly: 0,
    investmentAllocationPercent: 80,
    isPrimary: false,
    createdDate: "2025-01-01",
    updatedDate: "2025-01-01",
    ...overrides,
  }
}

/**
 * A settled, empty composite-projection context: no plans, no phases, no
 * projection, every setter a `jest.fn()`.
 */
export function makeCompositeCtx(
  overrides: Partial<CompositeProjectionValue> = {},
): CompositeProjectionValue {
  return {
    plans: [],
    phases: [],
    setPhases: jest.fn(),
    displayCurrency: "USD",
    setDisplayCurrency: jest.fn(),
    excludedPlanIds: new Set<string>(),
    toggleExclusion: jest.fn(),
    compositeWorkScenarioId: undefined,
    setCompositeWorkScenarioId: jest.fn(),
    refreshProjection: jest.fn(),
    needsBirthDate: false,
    projection: undefined,
    scenarios: undefined,
    isLoading: false,
    isSettled: true,
    error: null,
    property: makePropertyChoice(),
    mc: {
      result: null,
      neverSellIlliquid: false,
      isRunning: false,
      error: null,
      run: jest.fn(),
    },
    ...overrides,
  }
}

/** The owner's choice about selling property, stored as "may be sold". */
export function makePropertyChoice(
  overrides: Partial<PropertyChoice> = {},
): PropertyChoice {
  return {
    neverSell: false,
    isSaving: false,
    saveFailed: false,
    setNeverSell: jest.fn(),
    ...overrides,
  }
}

/** A journey (IndependencePlan) with no timeline; pass `phases` to phase it. */
export function makeJourney(
  overrides: Partial<IndependencePlan> = {},
): IndependencePlan {
  return {
    id: "journey-1",
    ownerId: "owner-1",
    name: "Test Journey",
    isPrimary: true,
    createdDate: "2025-01-01",
    updatedDate: "2025-01-01",
    ...overrides,
  }
}

/**
 * A bare journey projection: no ages, no planned draw and none of the
 * working-years echoes. Pass `currentAge`, `retirementAge` and
 * `plannedAnnualDraw` for a retired owner; `monthlyContribution`,
 * `nonSpendableAtRetirement` and `effectiveHeadlineMetric` for one still
 * working, as svc-retire sends them.
 */
export function makeCompositeProjection(
  overrides: Partial<CompositeProjectionResult> = {},
): CompositeProjectionResult {
  return {
    asOfDate: "2026-01-01",
    displayCurrency: "USD",
    phases: [],
    totalAssets: 0,
    liquidAssets: 0,
    runwayYears: 0,
    isSustainable: true,
    yearlyProjections: [],
    warnings: [],
    ...overrides,
  }
}

/**
 * svc-retire's draw verdict for a retired journey: three months recorded
 * since January, spending on plan.
 */
export function makeDrawStatus(
  overrides: Partial<DrawStatus> = {},
): DrawStatus {
  return {
    year: 2026,
    fromMonth: "2026-01",
    plannedAnnualDraw: 50_000,
    monthsRecorded: 3,
    spent: 11_500,
    budget: 12_500,
    percentOfBudget: 92,
    band: "ON_TRACK",
    ...overrides,
  }
}

/** One row of a month's spend form: a recorded category with a budget. */
export function makeSpendSheetRow(
  overrides: Partial<SpendSheetRow> = {},
): SpendSheetRow {
  return {
    categoryLabelId: "housing",
    categoryName: "Housing",
    budget: 2000,
    actual: 2100,
    typed: 2100,
    cardTotal: null,
    ...overrides,
  }
}

/** A month's spend form as svc-retire serves it, budgeted in its own currency. */
export function makeSpendSheet(
  overrides: Partial<SpendSheetResponse> = {},
): SpendSheetResponse {
  return {
    month: "2026-11",
    currency: "SGD",
    budgetCurrency: "SGD",
    rows: [makeSpendSheetRow()],
    debit: null,
    account: null,
    ...overrides,
  }
}

/** A recorded month in the spend sheets list. */
export function makeSpendMonthSummary(
  overrides: Partial<SpendMonthSummary> = {},
): SpendMonthSummary {
  return {
    month: "2026-11",
    actual: 2100,
    budget: 2000,
    variance: -100,
    band: "OVER",
    debitedFrom: null,
    categories: [
      {
        categoryLabelId: "housing",
        categoryName: "Housing",
        actual: 2100,
        budget: 2000,
        typed: 2100,
        cardTotal: null,
      },
    ],
    ...overrides,
  }
}

/** The user's retirement settings as svc-retire serves them: no spend account yet. */
export function makeIndependenceSettings(
  overrides: Partial<UserIndependenceSettings> = {},
): UserIndependenceSettings {
  return {
    id: "settings-1",
    ownerId: "user-1",
    lifeExpectancy: 90,
    spendAccount: null,
    createdDate: "2026-01-01",
    updatedDate: "2026-01-01",
    ...overrides,
  }
}

/** A current work plan as svc-retire returns it: no payslip template yet. */
export function makeWorkScenario(
  overrides: Partial<WorkScenario> = {},
): WorkScenario {
  return {
    id: "ws-1",
    ownerId: "owner-1",
    name: "My Job",
    isCurrent: true,
    workingIncomeMonthly: 7500,
    workingExpensesMonthly: 5100,
    taxesMonthly: 700,
    bonusMonthly: 300,
    investmentAllocationPercent: 0.8,
    currency: "SGD",
    createdDate: "2026-01-01",
    updatedDate: "2026-01-01",
    computedMonthlyContribution: 1460,
    payslipTemplate: null,
    ...overrides,
  }
}

/**
 * A work plan's payslip template as svc-retire returns it: the 25th, into SGD
 * cash in pf-1, with the pay date it resolved for the current month.
 */
export function makePayslipTemplate(
  overrides: Partial<PayslipTemplate> = {},
): PayslipTemplate {
  return {
    payDay: 25,
    payDate: "2026-12-25",
    grossSalary: 6000,
    tax: 500,
    portfolioId: "pf-1",
    cashAssetId: "cash-sgd",
    ...overrides,
  }
}

/** How a statement line was recorded before: a new one, unless told otherwise. */
export const makeStatementLineRecord = (
  overrides: Partial<StatementLineRecord> = {},
): StatementLineRecord => ({
  recorded: false,
  categoryLabelId: null,
  categoryName: null,
  ignored: false,
  confirmed: false,
  counted: false,
  ...overrides,
})
