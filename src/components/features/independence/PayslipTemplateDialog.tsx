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

/**
 * The payslip a work plan has stored, or one started from its monthly income,
 * paid today's day of the month, with no account chosen yet. No tax is
 * deducted until the user says so: the work plan's taxes may be paid outside
 * the payslip, as Singapore's terminal tax is.
 */
function seedTemplate(scenario: WorkScenario): PayslipTemplateRequest {
  return (
    scenario.payslipTemplate ?? {
      payDay: new Date().getDate(),
      grossSalary: scenario.workingIncomeMonthly,
      tax: 0,
      portfolioId: "",
      cashAssetId: "",
    }
  )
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
  const template = scenario && { ...seedTemplate(scenario), ...edit }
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
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            Enter Payslip starts from this payslip on your work plan,{" "}
            {scenario?.name}.
          </p>
          <PayslipTemplateFields
            template={template}
            onChange={(patch) => setEdit((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      ) : (
        data && (
          <p className="text-sm text-gray-600">
            Your payslip needs a current work plan. Add one in{" "}
            <Link href="/independence" className="text-blue-600 underline">
              Independence
            </Link>
            .
          </p>
        )
      )}
      {submitError && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {submitError}
        </p>
      )}
    </Dialog>
  )
}
