import { ExecutionActionsDto, ExecutionPlanStatus } from "types/rebalance"

interface Actionable {
  status: ExecutionPlanStatus
  actions?: ExecutionActionsDto
}

/** Whether it can be edited, refreshed and deleted now. The server decides. */
export const canChange = ({ actions, status }: Actionable): boolean =>
  actions?.change ?? status === "DRAFT"

/** A commit has begun, and all that can be done now is to finish it. */
export const mustBookTheRest = (execution: Actionable): boolean =>
  execution.status === "IN_PROGRESS" && !canChange(execution)
