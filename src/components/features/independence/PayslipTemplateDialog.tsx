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
  ExplainedLabel,
  putPayslipTemplate,
} from "@components/features/independence/PayslipTemplateFields"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { workScenariosKey } from "@utils/api/client/independence"
import {
  RecurringPayslip,
  RecurringPayslipResponse,
  recurringPayslipKey,
  saveRecurringPayslip,
  stopRecurringPayslip,
} from "@utils/api/client/payslips"
import { readServerMessage } from "@utils/api/client/request"
import { payDateOnOrAfter } from "@utils/trns/payDates"
import { formatDate, todayIso } from "@lib/formatters"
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
 * The next payslip a repeat posts: the date svc-data scheduled while the pay
 * day is unchanged. For a new pay day, its first from today; on save svc-data
 * moves it on a month when a payslip is already recorded for that date.
 */
const nextRepeatDate = (
  payDay: number,
  recurring: RecurringPayslip | null,
): string =>
  recurring && recurring.dayOfMonth === payDay
    ? recurring.nextPayDate
    : payDateOnOrAfter(todayIso(), payDay)

/** Schedules `template` monthly, or stops the repeat the user unticked. */
async function saveRepeat(
  template: PayslipTemplateRequest,
  repeat: boolean,
  recurring: RecurringPayslip | null,
): Promise<void> {
  if (!repeat && !recurring) return
  const response = repeat
    ? await saveRecurringPayslip({
        portfolioId: template.portfolioId,
        cashAssetId: template.cashAssetId,
        grossSalary: template.grossSalary,
        tax: template.tax,
        dayOfMonth: template.payDay,
      })
    : await stopRecurringPayslip()
  if (!response.ok)
    throw new Error(
      (await readServerMessage(response)) ||
        (repeat ? "Failed to repeat the payslip" : "Failed to stop the repeat"),
    )
  void mutate(recurringPayslipKey)
}

/** Applies `patch`; a new account drops the portfolio chosen for the old one. */
function followAccount(
  prev: Partial<PayslipTemplateRequest>,
  patch: Partial<PayslipTemplateRequest>,
): Partial<PayslipTemplateRequest> {
  const next = { ...prev, ...patch }
  if (patch.cashAssetId !== undefined && patch.portfolioId === undefined) {
    delete next.portfolioId
  }
  return next
}

/**
 * Plan → Payslip: the current work plan's payslip template, which
 * Enter Payslip starts from, set without first saving a payslip.
 */
export default function PayslipTemplateDialog({
  onClose,
  zClass,
}: {
  onClose: () => void
  /** Raise above another open dialog, as Enter Payslip opens this one. */
  zClass?: string
}): React.ReactElement {
  const { data } = useSWR<WorkScenariosResponse>(
    workScenariosKey,
    simpleFetcher(workScenariosKey),
  )
  const scenario = data?.data?.find((s) => s.isCurrent)
  const [edit, setEdit] = useState<Partial<PayslipTemplateRequest>>({})
  // The scheduled repeat, if any (one per user): posts this payslip monthly.
  const { data: recurringData, isLoading: recurringLoading } =
    useSWR<RecurringPayslipResponse>(
      recurringPayslipKey,
      simpleFetcher(recurringPayslipKey),
    )
  const recurring = recurringData?.data ?? null
  const [repeatEdit, setRepeatEdit] = useState<boolean>()
  const repeat = repeatEdit ?? !!recurring
  // A newly chosen account takes its holding portfolio, unless the user then
  // picks one: a stored payslip never pairs an account with a stale portfolio.
  const destination = useNewPayslipDestination(
    !!scenario && (!scenario.payslipTemplate || !!edit.cashAssetId),
    edit.cashAssetId,
  )
  const template = scenario
    ? {
        ...seedTemplate(scenario, destination),
        ...(edit.cashAssetId && destination.portfolioId
          ? { portfolioId: destination.portfolioId }
          : {}),
        ...edit,
      }
    : undefined
  const { isSubmitting, submitError, handleSubmit } = useDialogSubmit({
    onSuccess: onClose,
    autoCloseDelay: 0,
  })

  const save = (): void => {
    if (!scenario || !template) return
    void handleSubmit(async () => {
      await putPayslipTemplate(scenario.id, template)
      void mutate(workScenariosKey)
      await saveRepeat(template, repeat, recurring).catch((e: Error) => {
        throw new Error(`Payslip saved. ${e.message}`)
      })
    })
  }

  return (
    <Dialog
      title="Set Up Payslip"
      onClose={onClose}
      zClass={zClass}
      maxWidth="2xl"
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} />
          <Dialog.SubmitButton
            onClick={save}
            label="Save"
            loadingLabel="Saving..."
            isSubmitting={isSubmitting}
            // Until the repeat loads, a save would re-date a scheduled one.
            disabled={!template || recurringLoading}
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
            onChange={(patch) => setEdit((prev) => followAccount(prev, patch))}
            afterPayDay={
              <div className="flex items-center justify-between gap-4">
                <ExplainedLabel hint="Posts this payslip for you on each pay day">
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={repeat}
                      onChange={(e) => setRepeatEdit(e.target.checked)}
                    />
                    Repeat each month
                  </label>
                </ExplainedLabel>
                {repeat && (
                  <span className="text-xs text-gray-500">
                    {`Next payslip ${formatDate(nextRepeatDate(template.payDay, recurring))}`}
                  </span>
                )}
              </div>
            }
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
