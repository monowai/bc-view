import React, { useState } from "react"
import Link from "next/link"
import useSWR, { mutate } from "swr"
import {
  PayslipTemplateRequest,
  WorkScenario,
  WorkScenariosResponse,
} from "types/independence"
import Dialog from "@components/ui/Dialog"
import PayslipTemplateFields, {
  putPayslipTemplate,
} from "@components/features/independence/PayslipTemplateFields"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { workScenariosKey } from "@utils/api/client/independence"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { solePortfolioId } from "@lib/user/zenMode"
import {
  heldOr,
  preferredCashAssetId,
  useHoldingPortfolioId,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"

/**
 * The payslip a work plan has stored, or one started from its monthly income,
 * paid today's day of the month, into `destination`. No tax is
 * deducted until the user says so: the work plan's taxes may be paid outside
 * the payslip, as Singapore's terminal tax is.
 */
function seedTemplate(
  scenario: WorkScenario,
  destination: Pick<PayslipTemplateRequest, "portfolioId" | "cashAssetId">,
): PayslipTemplateRequest {
  return (
    scenario.payslipTemplate ?? {
      payDay: new Date().getDate(),
      grossSalary: scenario.workingIncomeMonthly,
      tax: 0,
      ...destination,
    }
  )
}

/**
 * Where a new payslip goes until the user says otherwise. The account: the
 * last payslip's, else one in the reporting currency. The portfolio: the only
 * one (zen mode, where none is asked for), else the one holding that account,
 * else the last payslip's.
 */
function useNewPayslipDestination(
  enabled: boolean,
  chosenCashAssetId: string | undefined,
): Pick<PayslipTemplateRequest, "portfolioId" | "cashAssetId"> {
  const { portfolios, accountOptions, cashOptions } =
    usePayslipAccounts(enabled)
  const { preferences } = useUserPreferences()
  const options = [...accountOptions, ...cashOptions]
  const portfolioIds = portfolios.map((p) => p.id)
  const cashAssetId =
    chosenCashAssetId ||
    heldOr(
      preferences?.defaultPayslipCashAssetId,
      options.map((o) => o.value),
    ) ||
    preferredCashAssetId(options, preferences?.reportingCurrencyCode)
  const holdingId = useHoldingPortfolioId(
    enabled && cashAssetId ? cashAssetId : undefined,
  )
  return {
    cashAssetId,
    portfolioId:
      solePortfolioId(portfolios) ||
      heldOr(holdingId, portfolioIds) ||
      heldOr(preferences?.defaultPayslipPortfolioId, portfolioIds),
  }
}

/**
 * Plan → Set Up Payslip: the current work plan's payslip template, which
 * Enter Payslip starts from, set without first saving a payslip.
 */
export default function PayslipTemplateDialog({
  onClose,
}: {
  onClose: () => void
}): React.ReactElement {
  const { data } = useSWR<WorkScenariosResponse>(
    workScenariosKey,
    simpleFetcher(workScenariosKey),
  )
  const scenario = data?.data?.find((s) => s.isCurrent)
  const [edit, setEdit] = useState<Partial<PayslipTemplateRequest>>({})
  const destination = useNewPayslipDestination(
    !!scenario && !scenario.payslipTemplate,
    edit.cashAssetId,
  )
  const template = scenario && {
    ...seedTemplate(scenario, destination),
    ...edit,
  }
  const { isSubmitting, submitError, handleSubmit } = useDialogSubmit({
    onSuccess: onClose,
    autoCloseDelay: 0,
  })

  const save = (): void => {
    if (!scenario || !template) return
    void handleSubmit(async () => {
      await putPayslipTemplate(scenario.id, template)
      await mutate(workScenariosKey)
    })
  }

  return (
    <Dialog
      title="Set Up Payslip"
      onClose={onClose}
      maxWidth="2xl"
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} />
          <Dialog.SubmitButton
            onClick={save}
            label="Save"
            loadingLabel="Saving..."
            isSubmitting={isSubmitting}
            disabled={!template}
            variant="blue"
          />
        </>
      }
    >
      {template ? (
        <div className="space-y-5">
          <p className="text-sm text-gray-600">
            Enter Payslip starts each payslip from these figures, kept on your
            work plan{" "}
            <span className="font-medium text-gray-900">{scenario?.name}</span>.
          </p>
          <PayslipTemplateFields
            template={template}
            onChange={(patch) => setEdit((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      ) : (
        data && (
          <div className="flex items-start gap-3 py-2">
            <i
              className="fas fa-briefcase mt-0.5 text-gray-400"
              aria-hidden="true"
            />
            <p className="text-sm text-gray-600">
              Your payslip needs a current work plan, which says what you earn
              before you stop working. Add one in{" "}
              <Link
                href="/independence?view=work"
                className="font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700"
              >
                Independence
              </Link>
              .
            </p>
          </div>
        )
      )}
      <div className="mt-4">
        <Dialog.ErrorAlert message={submitError} />
      </div>
    </Dialog>
  )
}
