import React, { useMemo, useState } from "react"
import useSWR, { mutate as globalMutate } from "swr"
import Dialog from "@components/ui/Dialog"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import MathInput from "@components/ui/MathInput"
import { Payslip, PayslipRequest } from "types/beancounter"
import {
  PayslipTemplate,
  PlansResponse,
  WorkScenariosResponse,
} from "types/independence"
import {
  holdingKey,
  portfoliosKey,
  simpleFetcher,
} from "@utils/api/fetchHelper"
import {
  PayslipPayIntoSelect,
  PayslipPortfolioSelect,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"
import { usePrivateAssetConfigs } from "@lib/assets/usePrivateAssetConfigs"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { usePayslipCpf } from "@components/features/independence/usePayslipCpf"
import CpfSourceNote from "@components/features/independence/CpfSourceNote"
import { parseAmount } from "@lib/independence/payslipCpf"
import { buildPayslipRequest } from "@utils/trns/payslipRequest"
import { nextPayDate, payDateThisMonth, payDay } from "@utils/trns/payDates"
import { showPortfolioPicker, solePortfolioId } from "@lib/user/zenMode"
import {
  formatCurrency,
  formatDate,
  todayIso,
  amountOrBlank,
  parseAmountOrBlank,
} from "@lib/formatters"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import { assetPositionsKey } from "@utils/api/client/assets"
import { plansKey, workScenariosKey } from "@utils/api/client/independence"
import { aggregatedHoldingsTodayKey } from "@utils/api/client/holdings"
import { refreshNetWorth } from "@lib/wealth/refreshNetWorth"
import { updateMe } from "@utils/api/client/account"
import { readServerMessage } from "@utils/api/client/request"
import { CPF_CURRENCY } from "@utils/independence/cpf"
import {
  createPayslip,
  deletePayslip,
  payslipKey,
  payslipsKey,
  recurringPayslipKey,
  RecurringPayslipResponse,
  saveRecurringPayslip,
  stopRecurringPayslip,
  updatePayslip,
} from "@utils/api/client/payslips"

interface PayslipModalProps {
  modalOpen: boolean
  onClose: () => void
  /**
   * A recorded payslip to amend. Saving replaces its legs (PUT), "Delete
   * payslip" removes them, and the recurring payslip is left alone.
   */
  payslip?: Payslip
}

const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" })
const ordinalSuffix: Record<string, string> = {
  one: "st",
  two: "nd",
  few: "rd",
  other: "th",
}
const ordinal = (n: number): string =>
  `${n}${ordinalSuffix[ordinalRules.select(n)] ?? "th"}`

// Every month has at least this many days; a later pay day moves to the
// month's last day in shorter months.
const SHORTEST_MONTH_DAYS = 28

/** "Repeat monthly on the 31st, or the last day of shorter months". */
const repeatLabel = (payDate: string): string => {
  const day = payDay(payDate)
  if (!day) return "Repeat monthly"
  const late =
    day > SHORTEST_MONTH_DAYS ? ", or the last day of shorter months" : ""
  return `Repeat monthly on the ${ordinal(day)}${late}`
}

const failure = async (res: Response, fallback: string): Promise<Error> =>
  new Error((await readServerMessage(res)) || `${fallback}: ${res.statusText}`)

/** A money field's text: blank for zero, so the placeholder shows. */
const amountText = (n: number): string => (n ? String(n) : "")

/** The work plans with `template` on the current one, as svc-retire stores it. */
const withPayslipTemplate = (
  current: WorkScenariosResponse | undefined,
  template: PayslipTemplate,
): WorkScenariosResponse | undefined =>
  current && {
    ...current,
    data: current.data.map((s) =>
      s.isCurrent ? { ...s, payslipTemplate: template } : s,
    ),
  }

/** A new payslip's pay date: the template's pay day this month, else today. */
const newPayDate = (template: PayslipTemplate | null): string =>
  template ? payDateThisMonth(template.payDay, todayIso()) : todayIso()

const PayslipModal: React.FC<PayslipModalProps> = ({
  modalOpen,
  onClose,
  payslip,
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
  const scenariosKey = workScenariosKey
  const { data: scenariosData } = useSWR<WorkScenariosResponse>(
    modalOpen ? scenariosKey : null,
    simpleFetcher(scenariosKey),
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
  const defaultGross = template ? String(template.grossSalary) : incomeGross
  const defaultTax = template ? amountText(template.tax) : ""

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
  const { data: cpfPortfolioId } = useSWR(
    modalOpen && cpfAssetId ? assetPositionsKey(cpfAssetId) : null,
    async (url: string): Promise<string> => {
      const res = await fetch(url)
      if (!res.ok) return ""
      const json = await res.json().catch(() => null)
      return json?.data?.[0]?.portfolio?.id ?? ""
    },
  )

  // Form state, re-applied on each open below. A new payslip starts from the
  // work plan's payslip template, else saved preferences.
  // A recorded payslip being amended seeds every field from what it holds.
  const [grossSalary, setGrossSalary] = useState<string>(() =>
    payslip ? String(payslip.grossSalary) : defaultGross,
  )
  // Tracks whether the user has typed into Gross salary, so the plan-income
  // default never clobbers a manual entry.
  const [grossTouched, setGrossTouched] = useState(editing)
  // Explicit user pick; "" follows the derived default (CPF portfolio first).
  const [portfolioId, setPortfolioId] = useState<string>(
    () => payslip?.portfolioId ?? "",
  )
  // Explicit user pick; "" follows the derived default (template first).
  const [cashAssetId, setCashAssetId] = useState<string>(
    () => payslip?.cashAssetId ?? "",
  )
  const [tax, setTax] = useState<string>(() =>
    payslip ? amountText(payslip.tax) : defaultTax,
  )
  // Pay date the legs post on. Defaults to the template's pay day this month,
  // else today; editable so a payslip can be recorded on the day it was paid.
  const [payDate, setPayDate] = useState<string>(
    () => payslip?.tradeDate ?? newPayDate(template),
  )
  // Whether the user has changed Tax or Pay date, so a late template never
  // clobbers a manual entry.
  const [fieldsTouched, setFieldsTouched] = useState(editing)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  // Repeat this payslip monthly from the Pay date.
  const [repeat, setRepeat] = useState(false)
  // Editing the scheduled repeat: the form holds its values and Save only
  // reschedules, posting no payslip.
  const [editingRepeat, setEditingRepeat] = useState(false)
  const [isStopping, setIsStopping] = useState(false)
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

  // Reset + prefill on open (render-phase reset; React "store previous value").
  const [prevOpen, setPrevOpen] = useState(modalOpen)
  if (modalOpen !== prevOpen) {
    setPrevOpen(modalOpen)
    if (modalOpen) {
      setGrossSalary(payslip ? String(payslip.grossSalary) : defaultGross)
      setGrossTouched(editing)
      setTax(payslip ? amountText(payslip.tax) : defaultTax)
      setPayDate(payslip?.tradeDate ?? newPayDate(template))
      setFieldsTouched(editing)
      setConfirmDelete(false)
      setRepeat(false)
      setEditingRepeat(false)
      reset()
      setPortfolioId(payslip?.portfolioId ?? "")
      setCashAssetId(payslip?.cashAssetId ?? "")
    }
  }

  // The work plan often loads after the modal opens, and is revalidated after
  // a save: apply a template that arrives while Tax and Pay date are pristine.
  // Gross salary follows defaultGross below.
  const templateKey = template ? JSON.stringify(template) : ""
  const [prevTemplateKey, setPrevTemplateKey] = useState(templateKey)
  if (templateKey !== prevTemplateKey) {
    setPrevTemplateKey(templateKey)
    if (modalOpen && !fieldsTouched && !editingRepeat) {
      setTax(defaultTax)
      setPayDate(newPayDate(template))
    }
  }

  // The plan often loads after the modal opens; apply its income once it
  // arrives, but only while the field is still untouched and pristine.
  const [prevDefaultGross, setPrevDefaultGross] = useState(defaultGross)
  if (defaultGross !== prevDefaultGross) {
    setPrevDefaultGross(defaultGross)
    if (modalOpen && !grossTouched && defaultGross !== "") {
      setGrossSalary(defaultGross)
    }
  }

  // Best "Pay into" match for the user's reporting currency. Preference order
  // mirrors the dropdown: private accounts (bank, then brokerage) before a
  // generic currency balance. Never hardcode USD — fall back to the user's
  // first actual account so a wholly-SGD user defaults to SGD, not USD.
  const reportingCurrency = preferences?.reportingCurrencyCode
  const preferredCashAssetId = useMemo(() => {
    const all = [...accountOptions, ...cashOptions]
    const match = reportingCurrency
      ? all.find((o) => o.currency === reportingCurrency)
      : undefined
    return (match ?? all[0])?.value ?? ""
  }, [accountOptions, cashOptions, reportingCurrency])

  // Derived selection: the user's explicit pick, else the reporting-currency
  // default. Derived (not effect-set) so the React Compiler is happy and the
  // default appears the moment the account lists load.
  const allCashOptions = [...accountOptions, ...cashOptions]
  // A template id the user no longer holds is skipped, like a recurring one.
  const templateCashAssetId =
    template && allCashOptions.some((o) => o.value === template.cashAssetId)
      ? template.cashAssetId
      : ""
  const effectiveCashAssetId =
    cashAssetId ||
    templateCashAssetId ||
    preferences?.defaultPayslipCashAssetId ||
    preferredCashAssetId

  // CPF is paid in SGD: only pay into an SGD account is a CPF payslip.
  const payCurrency = allCashOptions.find(
    (o) => o.value === effectiveCashAssetId,
  )?.currency
  const cpfApplies = hasCpfAsset && payCurrency === CPF_CURRENCY

  const grossNum = parseAmount(grossSalary)
  // CPF: shown whenever it applies (on open, before any gross is typed), and
  // for an amend the recorded amounts until gross, pay date or the pay
  // account change. svc-retire sets it on save, at the owner's age on the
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

  // Zen mode: a single portfolio means nothing to choose — hide the selector
  // and auto-target that portfolio. Master mode shows the picker. Both the
  // picker decision and "the one portfolio" come from the shared helper so an
  // explicit SystemUser flag can override behaviour everywhere at once, and the
  // picker is never hidden when there's nothing concrete to target.
  const showPicker = showPortfolioPicker(portfolios, preferences)
  const soleId = solePortfolioId(portfolios)

  // Portfolio default order: explicit pick → the work plan's payslip template
  // (when the portfolio is still held) → CPF-holding portfolio → sole
  // portfolio → saved pref. The sole portfolio outranks the saved default so a
  // single-portfolio user can't post to a stale/deleted id that the now-hidden
  // selector gives no way to correct. CPF still wins so contributions land
  // right (for a single-portfolio user CPF and sole are the same portfolio).
  const templatePortfolioId =
    template && portfolios.some((p) => p.id === template.portfolioId)
      ? template.portfolioId
      : ""
  const effectivePortfolioId =
    portfolioId ||
    templatePortfolioId ||
    cpfPortfolioId ||
    soleId ||
    preferences?.defaultPayslipPortfolioId ||
    ""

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

  // Editing: the Pay date is the next pay date. Left unchanged it keeps the
  // stored pay day (a 31st shown as 30 Nov stays the 31st); a new date sets
  // the pay day. Otherwise the payslip being posted is paid now and the
  // repeat starts a month later.
  const repeatSchedule = (): { dayOfMonth: number; nextPayDate: string } => {
    if (editingRepeat && recurring) {
      const unchanged = payDate === recurring.nextPayDate
      return {
        dayOfMonth: unchanged ? recurring.dayOfMonth : payDay(payDate),
        nextPayDate: payDate,
      }
    }
    const day = payDay(payDate)
    return { dayOfMonth: day, nextPayDate: nextPayDate(payDate, day) }
  }

  const scheduleRepeat = async (): Promise<void> => {
    const response = await saveRecurringPayslip({
      portfolioId: effectivePortfolioId,
      cashAssetId: effectiveCashAssetId,
      grossSalary: grossNum,
      tax: parseAmount(tax),
      ...repeatSchedule(),
    })
    if (!response.ok) throw await failure(response, "Failed to repeat payslip")
    globalMutate(recurringPayslipKey)
  }

  const handleEditRepeat = (): void => {
    if (!recurring) return
    setGrossSalary(String(recurring.grossSalary))
    setGrossTouched(true)
    setTax(recurring.tax ? String(recurring.tax) : "")
    // A stored id the user no longer holds would post to a dead target, and
    // a hidden portfolio picker gives no way to correct it: keep the form's
    // default instead, which the visible selectors show.
    if (portfolios.some((p) => p.id === recurring.portfolioId))
      setPortfolioId(recurring.portfolioId)
    if (allCashOptions.some((o) => o.value === recurring.cashAssetId))
      setCashAssetId(recurring.cashAssetId)
    setPayDate(recurring.nextPayDate)
    setFieldsTouched(true)
    setEditingRepeat(true)
    reset()
  }

  const handleStopRepeat = async (): Promise<void> => {
    setIsStopping(true)
    setError(null)
    try {
      const response = await stopRecurringPayslip()
      if (!response.ok) throw await failure(response, "Failed to stop repeat")
      globalMutate(recurringPayslipKey)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to stop repeat")
    } finally {
      setIsStopping(false)
    }
  }

  // A payslip moves cash, CPF and every total built on them. An amend can
  // move it between portfolios, so both are refreshed.
  const refreshTotals = (portfolioIds: string[]): void => {
    portfolios
      .filter((p) => portfolioIds.includes(p.id))
      .forEach((p) => globalMutate(holdingKey(p.code, "today")))
    globalMutate(aggregatedHoldingsTodayKey)
    refreshNetWorth()
    // Wealth screen sums portfolio.marketValue from this list; without
    // invalidating it the top-line total stays stale after a payslip posts.
    globalMutate(portfoliosKey)
    globalMutate(payslipsKey)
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

      // Schedule first: if that fails nothing is posted, so a retry cannot
      // record the payslip twice. The schedule itself is an upsert.
      if (editingRepeat || repeat) await scheduleRepeat()
      if (editingRepeat) return

      const response = await createPayslip(buildRequest())
      if (!response.ok) throw await failure(response, "Failed to save payslip")

      // svc-retire stored this payslip as the current work plan's template.
      // Put it in the cache now, so the next Enter Payslip opens on it before
      // the refetch lands, then revalidate.
      globalMutate<WorkScenariosResponse>(
        workScenariosKey,
        (current) =>
          withPayslipTemplate(current, {
            payDay: payDay(payDate),
            grossSalary: grossNum,
            tax: parseAmount(tax),
            portfolioId: effectivePortfolioId,
            cashAssetId: effectiveCashAssetId,
          }),
        { revalidate: true },
      )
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
              label={editingRepeat ? "Save repeat" : "Save"}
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

      {recurring && !editingRepeat && !editing && (
        <div
          className="rounded-lg border border-gray-200 bg-gray-50 p-3 flex items-center justify-between gap-3"
          data-testid="recurring-payslip"
        >
          <p className="text-sm text-gray-700">
            <span className="font-semibold">{"Repeats monthly"}</span>
            {`: next payslip ${formatDate(recurring.nextPayDate)}, gross ${formatCurrency(recurring.grossSalary)}.`}
          </p>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleEditRepeat}
              className="px-3 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-100"
            >
              {"Edit"}
            </button>
            <button
              type="button"
              onClick={handleStopRepeat}
              disabled={isStopping}
              className="px-3 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50"
            >
              {"Stop"}
            </button>
          </div>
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
            setGrossTouched(true)
            setGrossSalary(amountOrBlank(value))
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
            setPayDate(e.target.value)
            setFieldsTouched(true)
            cpf.onCpfInputChanged()
          }}
          className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border bg-white"
        />
        {editing ? null : editingRepeat ? (
          <p className="mt-1 text-xs text-gray-500">
            {cpfApplies
              ? "Next payslip date. CPF is recalculated from the gross each month."
              : "Next payslip date."}
          </p>
        ) : (
          <label className="mt-2 flex items-start gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => setRepeat(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              {repeatLabel(payDate)}
              {repeat && cpfApplies && (
                <span className="block text-xs text-gray-500">
                  {"CPF is recalculated from the gross each month."}
                </span>
              )}
            </span>
          </label>
        )}
      </div>

      {/* Pension section — sits directly under Gross salary since CPF is
          derived from gross and the user reviews it before allocating pay.
          Shown whenever the user has a CPF plan (not gated on the live
          recompute landing) so it never blinks out mid-edit; the per-bucket
          and total figures fill in once `dc` resolves. Hidden while editing
          the repeat: each month's CPF is recalculated from the gross, so
          bucket overrides would not apply. */}
      {cpf.showPension && !editingRepeat && (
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
            onChange={setPortfolioId}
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
          onChange={(value) => {
            setCashAssetId(value)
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
          onChange={(value) => {
            setTax(amountOrBlank(value))
            setFieldsTouched(true)
          }}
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
  )
}

export default PayslipModal
