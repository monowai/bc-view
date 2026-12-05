import React, { useMemo } from "react"
import BudgetCategories from "../BudgetCategories"
import { workPlanBudget } from "../budgetSources"

/**
 * Monthly expenses by category for a work plan. These rows are the spend
 * budget while the owner is working, and svc-retire sets the work plan's
 * Monthly Expenses to their total, so the editor shows that figure read-only
 * once any category is in place.
 */
interface ScenarioExpensesProps {
  scenarioId: string
  currency: string
  /** Whether the work plan has any category; its total is then the server's. */
  onCategorisedChange: (categorised: boolean) => void
  /** Called after each change, so the editor can re-read the server's total. */
  onChanged: () => void
  /** The work plan's Monthly Expenses, as svc-retire totalled them. */
  total: number
}

export default function ScenarioExpenses({
  scenarioId,
  ...props
}: ScenarioExpensesProps): React.ReactElement {
  const source = useMemo(() => workPlanBudget(scenarioId), [scenarioId])
  return <BudgetCategories source={source} {...props} />
}
