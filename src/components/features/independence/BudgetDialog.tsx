import React, { useMemo } from "react"
import Link from "next/link"
import useSWR, { useSWRConfig } from "swr"
import type { CurrentBudget, CurrentBudgetResponse } from "types/independence"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { isSpendKey, spendBudgetKey } from "@utils/api/client/independence"
import BudgetCategories from "./BudgetCategories"
import { BudgetSource, stageBudget, workPlanBudget } from "./budgetSources"

/** Where, and in which expense phase, svc-retire says the budget lives. */
function sourceOf(budget: CurrentBudget): BudgetSource {
  return budget.kind === "WORK_PLAN"
    ? workPlanBudget(budget.id, budget.expensePhase)
    : stageBudget(budget.id, budget.expensePhase)
}

function Budget({ budget }: { budget: CurrentBudget }): React.ReactElement {
  const { mutate } = useSWRConfig()
  const source = useMemo(() => sourceOf(budget), [budget])
  const refresh = (): void => {
    void mutate(
      (key) => isSpendKey(key) || source.staleKeys.includes(key as string),
    )
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Enter Spend measures each month against this budget, from your{" "}
        {budget.kind === "WORK_PLAN" ? "work plan" : "current stage"}{" "}
        <span className="font-medium text-gray-900">{budget.name}</span>.
      </p>
      <BudgetCategories
        source={source}
        currency={budget.currency}
        onChanged={refresh}
      />
    </div>
  )
}

function NoBudget(): React.ReactElement {
  return (
    <div className="flex items-start gap-3 py-2">
      <i className="fas fa-briefcase mt-0.5 text-gray-400" aria-hidden="true" />
      <p className="text-sm text-gray-600">
        Your budget comes from a work plan while you work, and from your plan
        once you stop.{" "}
        <Link
          href="/independence?view=work"
          className="font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700"
        >
          Add a work plan
        </Link>{" "}
        to set one.
      </p>
    </div>
  )
}

/**
 * Plan → Budget: the monthly budget by category that Enter Spend measures
 * against, edited in place. svc-retire decides which budget applies.
 */
export default function BudgetDialog({
  onClose,
}: {
  onClose: () => void
}): React.ReactElement {
  const { data, error } = useSWR<CurrentBudgetResponse>(
    spendBudgetKey,
    simpleFetcher(spendBudgetKey),
  )

  const body = (): React.ReactNode => {
    if (error)
      return (
        <Dialog.ErrorAlert message="Your budget could not be loaded. Try again." />
      )
    if (!data) return <Spinner label="Loading your budget..." />
    return data.data ? <Budget budget={data.data} /> : <NoBudget />
  }

  return (
    <Dialog
      title="Budget"
      onClose={onClose}
      maxWidth="4xl"
      footer={
        <Dialog.SubmitButton onClick={onClose} label="Done" variant="blue" />
      }
    >
      {body()}
    </Dialog>
  )
}
