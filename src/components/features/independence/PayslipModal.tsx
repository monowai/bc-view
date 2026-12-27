import React, { useMemo, useState } from "react"
import useSWR, { mutate as globalMutate } from "swr"
import Dialog from "@components/ui/Dialog"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import PayslipTemplateDialog from "@components/features/independence/PayslipTemplateDialog"
import MathInput from "@components/ui/MathInput"
import { Payslip, PayslipRequest } from "types/beancounter"
import { PlansResponse, WorkScenariosResponse } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  heldOr,
  PayslipPayIntoSelect,
  PayslipPortfolioSelect,
  preferredCashAssetId,
  useHoldingPortfolioId,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"
import { usePrivateAssetConfigs } from "@lib/assets/usePrivateAssetConfigs"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { usePayslipCpf } from "@components/features/independence/usePayslipCpf"
import CpfSourceNote from "@components/features/independence/CpfSourceNote"
import { parseAmount } from "@lib/independence/payslipCpf"
import { buildPayslipRequest } from "@utils/trns/payslipRequest"
import { showPortfolioPicker, solePortfolioId } from "@lib/user/zenMode"
import {
  formatCurrency,
  formatDate,
  todayIso,
  amountOrBlank,
  parseAmountOrBlank,
} from "@lib/formatters"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import { plansKey, workScenariosKey } from "@utils/api/client/independence"
import { refreshPayslipTotals } from "@lib/wealth/refreshPayslipTotals"
import { updateMe } from "@utils/api/client/account"
import { readServerMessage } from "@utils/api/client/request"
import { CPF_CURRENCY } from "@utils/independence/cpf"
import {
  createPayslip,
  deletePayslip,
  payslipKey,
  recurringPayslipKey,
  RecurringPayslipResponse,
  updatePayslip,
} from "@utils/api/client/payslips"

/** Pay as a bank statement prints it. */
export interface BankPaid {
  net: string
  date: string
}

interface PayslipModalProps {
  modalOpen: boolean
  onClose: () => void
  /**
   * A recorded payslip to amend. Saving replaces its legs (PUT), "Delete
   * payslip" removes them, and the recurring payslip is left alone.
   */
  payslip?: Payslip
  /** The net pay, as shown, and date a bank statement gives an amended payslip: its pay date starts there. */
  bankPaid?: BankPaid
}

const failure = async (res: Response, fallback: string): Promise<Error> =>
  new Error((await readServerMessage(res)) || `${fallback}: ${res.statusText}`)

/** A money field's text: blank for zero, so the placeholder shows. */
const amountText = (n: number): string => (n ? String(n) : "")

/** The form's fields. Text fields hold what the inputs show. */
interface PayslipForm {
  grossSalary: string
  tax: string
  payDate: string
  portfolioId: string
  cashAssetId: string
}

const PayslipModal: React.FC<PayslipModalProps> = ({
  modalOpen,
  onClose,
  payslip,
  bankPaid,
}) => {
  const editing = payslip !== undefined
  const { preferences } = useUserPreferences()
  const { configs } = usePrivateAssetConfigs()

  // Portfolios and pay-into accounts. Only fetch when open.
  const { portfolios, accountOptions, cashOptions } =
    usePayslipAccounts(modalOpen)
  // Seed a new payslip from the user's work plan. The payslip template the
  // last saved payslip left on the current work plan wins; otherwise Gross
  // salary is one month's pay. The authoritative monthly working income lives
  // on the ACTIVE work scenario, not the RetirementPlan (whose
  // workingIncomeMonthly is 0 when income is held in the scenario). Prefer
  // the current scenario, fall back to the primary plan's field.
  const { data: scenariosData } = useSWR<WorkScenariosResponse>(
    modalOpen ? workScenariosKey : null,
    simpleFetcher(workScenariosKey),
  )
  const { data: plansData } = useSWR<PlansResponse>(
    modalOpen ? plansKey : null,
    simpleFetcher(plansKey),
  )
  // The user's recurring payslip, if one is scheduled (one per user).
  const { data: recurringData } = useSWR<RecurringPayslipResponse>(
    modalOpen && !editing ? recurringPayslipKey : null,
    simpleFetcher(recurringPayslipKey),
  )
  const recurring = recurringData?.data ?? null
  const currentScenario = scenariosData?.data?.find((s) => s.isCurrent)
  // An amend shows the recorded payslip, never the template.
  const template = editing ? null : (currentScenario?.payslipTemplate ?? null)
  const planIncome = plansData?.data?.[0]?.workingIncomeMonthly
  const income = currentScenario?.workingIncomeMonthly ?? planIncome
  const incomeGross = income && income > 0 ? String(income) : ""

  // The user's CPF policy asset, if any.
  const cpfConfig = useMemo(
    () => configs.find((c) => c.policyType === "CPF"),
    [configs],
  )
  const hasCpfAsset = !!cpfConfig

  // The portfolio that holds the CPF asset — the payslip defaults to it so the
  // contribution lands in the right place. Uses the asset "where held" endpoint
  // (one targeted lookup) rather than scanning every portfolio's holdings.
  const cpfAssetId = cpfConfig?.assetId
  const cpfPortfolioId = useHoldingPortfolioId(
    modalOpen ? cpfAssetId : undefined,
  )

  // What the user changed. Every other field shows its default, so a work plan
  // or plan income that loads after the modal opens still fills them in.
  const [edits, setEdits] = useState<Partial<PayslipForm>>({})
  const edit = (patch: Partial<PayslipForm>): void =>
    setEdits((prev) => ({ ...prev, ...patch }))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  // Plan → Payslip, opened over this dialog to change the template it starts
  // from and whether it repeats.
  const [templateOpen, setTemplateOpen] = useState(false)
  const {
    isSubmitting,
    submitError,
    submitSuccess,
    handleSubmit,
    reset,
    setError,
  } = useDialogSubmit({
    onSuccess: onClose,
    autoCloseDelay: 1000,
    fallbackError: "Failed to save payslip",
  })

  // Reset on open (render-phase reset; React "store previous value").
  const [prevOpen, setPrevOpen] = useState(modalOpen)
  if (modalOpen !== prevOpen) {
    setPrevOpen(modalOpen)
    if (modalOpen) {
      setEdits({})
      setConfirmDelete(false)
      setTemplateOpen(false)
      reset()
    }
  }

  // Best "Pay into" match for the user's reporting currency. Preference order
  // mirrors the dropdown: private accounts (bank, then brokerage) before a
  // generic currency balance. Never hardcode USD — fall back to the user's
  // first actual account so a wholly-SGD user defaults to SGD, not USD.
  const reportingCurrency = preferences?.reportingCurrencyCode
  const allCashOptions = useMemo(
    () => [...accountOptions, ...cashOptions],
    [accountOptions, cashOptions],
  )
  const cashIds = allCashOptions.map((o) => o.value)
  const portfolioIds = portfolios.map((p) => p.id)
  const preferredCashId = preferredCashAssetId(
    allCashOptions,
    reportingCurrency,
  )

  // Zen mode: a single portfolio means nothing to choose — hide the selector
  // and auto-target that portfolio. Master mode shows the picker. Both the
  // picker decision and "the one portfolio" come from the shared helper so an
  // explicit SystemUser flag can override behaviour everywhere at once, and the
  // picker is never hidden when there's nothing concrete to target.
  const showPicker = showPortfolioPicker(portfolios, preferences)
  const soleId = solePortfolioId(portfolios)

  // What each field shows until the user changes it. An amend shows the
  // recorded payslip, on the date the bank paid it when a statement says so. A new one starts from the work plan's payslip template,
  // on the pay date svc-retire resolved for it; template and saved-pref ids
  // the user no longer holds are skipped. Without a template: plan income and today.
  // Portfolio order: template → CPF-holding portfolio → sole portfolio →
  // saved pref. The sole portfolio outranks the saved default so a
  // single-portfolio user can't post to a stale/deleted id that the hidden
  // selector gives no way to correct; CPF wins so contributions land right.
  // Pay into order: template → saved pref → reporting-currency account.
  const defaults: PayslipForm = payslip
    ? {
        grossSalary: String(payslip.grossSalary),
        tax: amountText(payslip.tax),
        payDate: bankPaid?.date ?? payslip.tradeDate,
        portfolioId: payslip.portfolioId,
        cashAssetId: payslip.cashAssetId,
      }
    : {
        grossSalary: template ? String(template.grossSalary) : incomeGross,
        tax: template ? amountText(template.tax) : "",
        payDate: template?.payDate ?? todayIso(),
        portfolioId:
          heldOr(template?.portfolioId, portfolioIds) ||
          cpfPortfolioId ||
          soleId ||
          heldOr(preferences?.defaultPayslipPortfolioId, portfolioIds),
        cashAssetId:
          heldOr(template?.cashAssetId, cashIds) ||
          heldOr(preferences?.defaultPayslipCashAssetId, cashIds) ||
          preferredCashId,
      }
  const grossSalary = edits.grossSalary ?? defaults.grossSalary
  const tax = edits.tax ?? defaults.tax
  const payDate = edits.payDate ?? defaults.payDate
  // A select's blank option falls back to the default.
  const effectivePortfolioId = edits.portfolioId || defaults.portfolioId
  const effectiveCashAssetId = edits.cashAssetId || defaults.cashAssetId

  // CPF is paid in SGD: only pay into an SGD account is a CPF payslip.
  const payCurrency = allCashOptions.find(
    (o) => o.value === effectiveCashAssetId,
  )?.currency
  const cpfApplies = hasCpfAsset && payCurrency === CPF_CURRENCY

  const grossNum = parseAmount(grossSalary)
  // CPF: shown whenever it applies (on open, before any gross is typed), and
  // for an amend the recorded amounts until the user changes gross, pay date
  // or the pay account. svc-retire sets it on save, at the owner's age on the
  // pay date; the browser sends no age.
  const cpf = usePayslipCpf({
    modalOpen,
    payslip,
    planCpfAssetId: cpfConfig?.assetId,
    cpfApplies,
    payCurrency,
    grossSalary: grossNum,
    payDate,
  })
  const dc = cpf.computed

  const buildRequest = (): PayslipRequest =>
    buildPayslipRequest({
      portfolioId: effectivePortfolioId,
      tradeDate: payDate,
      grossSalary: grossNum,
      tax: parseAmount(tax),
      cashAssetId: effectiveCashAssetId,
      ...cpf.request,
    })

  const canSubmit =
    grossNum > 0 &&
    !!effectivePortfolioId &&
    !!effectiveCashAssetId &&
    !!payDate

  // A payslip moves cash, CPF and every total built on them. An amend can
  // move it between portfolios, so both are refreshed.
  const refreshTotals = (portfolioIds: string[]): void => {
    void refreshPayslipTotals(
      portfolios.filter((p) => portfolioIds.includes(p.id)).map((p) => p.code),
    )
    // The amended or deleted payslip, as the leg-edit route reads it.
    if (payslip) globalMutate(payslipKey(payslip.batch, payslip.payDate))
  }

  const handleSave = async (): Promise<void> => {
    if (!canSubmit) return
    await handleSubmit(async () => {
      if (payslip) {
        const response = await updatePayslip(
          payslip.batch,
          payslip.payDate,
          buildRequest(),
        )
        if (!response.ok)
          throw await failure(response, "Failed to save payslip")
        refreshTotals([payslip.portfolioId, effectivePortfolioId])
        return
      }

      const response = await createPayslip(buildRequest())
      if (!response.ok) throw await failure(response, "Failed to save payslip")

      // svc-retire stored this payslip as the current work plan's template.
      globalMutate(workScenariosKey)
      // Remember the selection for next time (best-effort); the fallback for
      // a user with no work plan.
      try {
        await updateMe({
          defaultPayslipPortfolioId: effectivePortfolioId,
          defaultPayslipCashAssetId: effectiveCashAssetId,
        })
      } catch {
        // Non-fatal — the payslip already posted.
      }
      refreshTotals([effectivePortfolioId])
    })
  }

  const handleDelete = async (): Promise<void> => {
    if (!payslip) return
    setConfirmDelete(false)
    setIsDeleting(true)
    setError(null)
    try {
      const response = await deletePayslip(payslip.batch, payslip.payDate)
      if (!response.ok)
        throw await failure(response, "Failed to delete payslip")
      refreshTotals([payslip.portfolioId])
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete payslip")
    } finally {
      setIsDeleting(false)
    }
  }

  if (!modalOpen) return null

  return (
    <>
      <Dialog
        title={editing ? "Edit Payslip" : "Enter Payslip"}
        onClose={onClose}
        maxWidth={"lg"}
        scrollable
        footer={
          <>
            {editing && (
              <Dialog.SubmitButton
                onClick={() => setConfirmDelete(true)}
                label={"Delete payslip"}
                loadingLabel={"Deleting..."}
                isSubmitting={isDeleting}
                disabled={isSubmitting}
                variant="red"
              />
            )}
            <Dialog.CancelButton onClick={onClose} label={"Cancel"} />
            {submitSuccess ? (
              <button
                type="button"
                className="px-4 py-2 rounded text-white bg-green-600"
                disabled
              >
                <span className="flex items-center">
                  <i className="fas fa-check mr-2"></i>
                  {"Saved"}
                </span>
              </button>
            ) : (
              <Dialog.SubmitButton
                onClick={handleSave}
                label={"Save"}
                loadingLabel={"Saving..."}
                isSubmitting={isSubmitting}
                disabled={!canSubmit || isDeleting}
              />
            )}
          </>
        }
      >
        <p className="text-sm text-gray-500">
          {
            "Record your pay: salary in, deductions out, and your pension contribution credited."
          }
        </p>

        {bankPaid && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {`Your bank shows ${bankPaid.net} paid on ${formatDate(bankPaid.date)}. Correct the figures until gross salary, less your contribution and tax, comes to that.`}
          </p>
        )}

        {!editing && (
          <div
            className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700"
            data-testid={recurring ? "recurring-payslip" : undefined}
          >
            <p>
              {recurring ? (
                <>
                  <span className="font-semibold">{"Repeats monthly"}</span>
                  {`: next payslip ${formatDate(recurring.nextPayDate)}, gross ${formatCurrency(recurring.grossSalary)}.`}
                </>
              ) : (
                "Starts from your payslip template."
              )}
            </p>
            <button
              type="button"
              onClick={() => setTemplateOpen(true)}
              className="shrink-0 font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700"
            >
              {"Edit template"}
            </button>
          </div>
        )}

        {/* Gross salary */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {"Gross salary"}
          </label>
          <MathInput
            value={parseAmountOrBlank(grossSalary)}
            onChange={(value) => {
              edit({ grossSalary: amountOrBlank(value) })
              cpf.onCpfInputChanged()
            }}
            placeholder={"0.00"}
            aria-label={"Gross salary"}
            className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border"
          />
        </div>

        {/* Pay date */}
        <div>
          <label
            htmlFor="payslip-pay-date"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            {"Pay date"}
          </label>
          <input
            id="payslip-pay-date"
            type="date"
            value={payDate}
            onChange={(e) => {
              edit({ payDate: e.target.value })
              cpf.onCpfInputChanged()
            }}
            className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border bg-white"
          />
        </div>

        {/* Pension section — sits directly under Gross salary since CPF is
          derived from gross and the user reviews it before allocating pay.
          Shown whenever the user has a CPF plan (not gated on the live
          recompute landing) so it never blinks out mid-edit; the per-bucket
          and total figures fill in once `dc` resolves. */}
        {cpf.showPension && (
          <div
            className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-3"
            data-testid="pension-section"
          >
            <div className="font-semibold text-gray-800">
              {"Pension (CPF) contribution"}
              {cpf.recordedSource && (
                <CpfSourceNote source={cpf.recordedSource} />
              )}
            </div>
            <p className="text-xs text-gray-600">
              {
                "Split across your accounts. You can adjust each amount to match your payslip."
              }
            </p>

            {cpf.buckets.map((b) => (
              <div
                key={b.code}
                className="flex items-center justify-between gap-3"
              >
                <label
                  htmlFor={`payslip-bucket-${b.code}`}
                  className="text-sm font-medium text-gray-700 w-12"
                >
                  {b.code}
                </label>
                <MathInput
                  value={b.amount}
                  onChange={(value) => cpf.setBucket(b.code, value)}
                  aria-label={`CPF ${b.code}`}
                  className="flex-1 border-gray-300 rounded-md shadow-sm px-3 py-2 border text-right"
                />
              </div>
            ))}

            {editing && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-amber-200">
                <label
                  htmlFor="payslip-employee-contribution"
                  className="text-sm font-medium text-gray-700"
                >
                  {"Your contribution"}
                </label>
                <MathInput
                  id="payslip-employee-contribution"
                  value={cpf.employeeContribution ?? ""}
                  onChange={(value) => cpf.setEmployeeContribution(value)}
                  aria-label={"Your contribution"}
                  className="flex-1 border-gray-300 rounded-md shadow-sm px-3 py-2 border text-right"
                />
              </div>
            )}

            {dc && !editing && (
              <div className="pt-2 border-t border-amber-200 text-xs text-gray-600 space-y-1">
                <div className="flex justify-between">
                  <span>{"Your contribution"}</span>
                  <span>{formatCurrency(dc.employeeContribution)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{"Employer contribution"}</span>
                  <span>{formatCurrency(dc.employerContribution)}</span>
                </div>
                <div
                  className="flex justify-between pt-1 border-t border-amber-200 font-semibold text-gray-800"
                  data-testid="pension-total"
                >
                  <span>{"Total contribution"}</span>
                  <span>
                    {formatCurrency(
                      dc.employeeContribution + dc.employerContribution,
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Portfolio — hidden in zen mode (single portfolio auto-selected). */}
        {showPicker && (
          <div>
            <label
              htmlFor="payslip-portfolio"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              {"Portfolio"}
            </label>
            <PayslipPortfolioSelect
              id="payslip-portfolio"
              value={effectivePortfolioId}
              onChange={(portfolioId) => edit({ portfolioId })}
              portfolios={portfolios}
              className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border bg-white"
            />
          </div>
        )}

        {/* Cash asset */}
        <div>
          <label
            htmlFor="payslip-cash-asset"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            {"Pay into"}
          </label>
          <PayslipPayIntoSelect
            id="payslip-cash-asset"
            value={effectiveCashAssetId}
            onChange={(cashAssetId) => {
              edit({ cashAssetId })
              cpf.onCpfInputChanged()
            }}
            accountOptions={accountOptions}
            cashOptions={cashOptions}
            className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border bg-white"
          />
        </div>

        {/* Tax */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {"Tax deducted (optional)"}
          </label>
          <MathInput
            value={parseAmountOrBlank(tax)}
            onChange={(value) => edit({ tax: amountOrBlank(value) })}
            placeholder={"0.00"}
            aria-label={"Tax deducted"}
            className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border"
          />
        </div>

        <Dialog.ErrorAlert message={submitError} />

        {confirmDelete && (
          <ConfirmDialog
            title={"Delete payslip"}
            message={
              "Delete this payslip? Its salary, deductions and CPF contribution are removed."
            }
            confirmLabel={"Delete"}
            variant="red"
            zClass="z-[60]"
            onConfirm={handleDelete}
            onCancel={() => setConfirmDelete(false)}
          />
        )}
      </Dialog>
      {templateOpen && (
        <PayslipTemplateDialog
          onClose={() => setTemplateOpen(false)}
          zClass="z-[60]"
        />
      )}
    </>
  )
}

export default PayslipModal
