import type { PlanContribution, PlanExpense } from "./cashflow"

// ============ Work Scenario Types ============
/**
 * The payslip a work plan expects, as sent to
 * `PUT /scenarios/{id}/payslip-template`: paid on `payDay` of the month, of
 * `grossSalary` less `tax`, into `cashAssetId` held in `portfolioId`. svc-retire
 * also stores it on the owner's current work plan when a manual payslip is saved.
 */
export interface PayslipTemplateRequest {
  /** Day of the month, 1-31; shorter months pay on their last day. */
  payDay: number
  grossSalary: number
  tax: number
  portfolioId: string
  cashAssetId: string
}

/** A stored payslip template, with the pay date svc-retire resolved for it. */
export interface PayslipTemplate extends PayslipTemplateRequest {
  /**
   * The latest pay date on or before today (ISO date): `payDay` this month once
   * it has come, else last month's, clamped to the month's last day.
   */
  readonly payDate: string
}

export interface WorkScenario {
  id: string
  ownerId: string
  name: string
  isCurrent: boolean
  workingIncomeMonthly: number
  workingExpensesMonthly: number
  taxesMonthly: number
  bonusMonthly: number
  investmentAllocationPercent: number
  currency: string
  createdDate: string
  updatedDate: string
  computedMonthlyContribution: number
  /**
   * Logical-delete stamp (svc-retire #229). Absent/null on live scenarios.
   * Deleted scenarios are excluded from /scenarios and appear only under
   * /scenarios/deleted, where they can be restored with their expenses and
   * contributions intact.
   */
  deletedDate?: string | null
  /** The payslip this work plan expects; null until a payslip is saved. */
  payslipTemplate?: PayslipTemplate | null
}

export interface WorkScenarioRequest {
  name: string
  workingIncomeMonthly?: number
  workingExpensesMonthly?: number
  taxesMonthly?: number
  bonusMonthly?: number
  investmentAllocationPercent?: number
  currency?: string
}

export interface WorkScenarioDetail {
  scenario: WorkScenario
  expenses: PlanExpense[]
  contributions: PlanContribution[]
  computedMonthlyContribution: number
}

export interface WorkScenarioResponse {
  data: WorkScenarioDetail
}

export interface WorkScenariosResponse {
  data: WorkScenario[]
}

// ============ Quick Scenarios ============
export interface QuickScenario {
  id: string
  ownerId: string
  name: string
  description?: string
  sortOrder: number
  retirementAgeOffset: number
  expensesPercent: number
  returnRateOffset: number
  inflationOffset: number
  contributionPercent: number
  createdDate: string
  updatedDate: string
}

export interface QuickScenarioRequest {
  name: string
  description?: string
  sortOrder?: number
  retirementAgeOffset?: number
  expensesPercent?: number
  returnRateOffset?: number
  inflationOffset?: number
  contributionPercent?: number
}

export interface QuickScenarioResponse {
  data: QuickScenario
}

export interface QuickScenariosResponse {
  data: QuickScenario[]
}
