import React, { useEffect, useRef, useState } from "react"
import {
  Control,
  Controller,
  FieldErrors,
  useFieldArray,
  useWatch,
  UseFormSetValue,
  UseFormGetValues,
} from "react-hook-form"
import useSwr from "swr"
import { ccyKey, simpleFetcher } from "@utils/api/fetchHelper"
import {
  WizardFormData,
  CategoryLabelsResponse,
  ExpenseFormEntry,
  LifestyleCatalogResponse,
  PlanExpense,
  TierSelectionChange,
  WorkScenariosResponse,
} from "types/independence"
import { Currency } from "types/beancounter"
import { wizardMessages } from "@lib/independence/messages"
import { currencySymbolFor, formatCurrencySymbol } from "@lib/formatters"
import { useFxRate } from "@hooks/useFxRate"
import MathInput from "@components/ui/MathInput"
import Spinner from "@components/ui/Spinner"
import TabBar, { TabItem } from "@components/ui/TabBar"
import LifestyleMoodBoard from "./LifestyleMoodBoard"
import DueDaySelect from "../DueDaySelect"
import {
  applyWorkingExpenses,
  copyableWorkingExpenses,
} from "@lib/independence/copyWorkingExpenses"
import {
  expenseCategoriesKey,
  lifestyleCatalogKey,
  workScenarioExpensesKey,
  workScenariosKey,
} from "@utils/api/client/independence"

const msg = wizardMessages.steps.expenses
// An emptied "Apply at" field falls back to this, never 0% (it would zero every expense).
const DEFAULT_COPY_PERCENT = 80

interface ExpensesStepProps {
  control: Control<WizardFormData>
  errors: FieldErrors<WizardFormData>
  setValue: UseFormSetValue<WizardFormData>
  getValues: UseFormGetValues<WizardFormData>
  isEditMode?: boolean
}

type ExpensesTab = "board" | "detailed"

const EXPENSES_TABS: TabItem<ExpensesTab>[] = [
  { id: "board", label: "Mood Board", icon: "fa-palette" },
  { id: "detailed", label: "Detailed", icon: "fa-list" },
]

const categoriesKey = expenseCategoriesKey
const lifestyleCatalogBaseKey = lifestyleCatalogKey()

export default function ExpensesStep({
  control,
  errors,
  setValue,
  getValues,
  isEditMode,
}: ExpensesStepProps): React.ReactElement {
  const { fields, append, remove } = useFieldArray({
    control,
    name: "expenses",
  })
  const hasInitialized = useRef(false)
  // "You today" anchor: frozen once, on mount, before any mood-board
  // seeding writes rows back into the shared `expenses` field array. The
  // mood board reads this instead of live field values so its chips,
  // nearest-tier highlight and header delta don't drift once the board
  // starts writing its own picks into the form.
  const [expensesSnapshot] = useState<ExpenseFormEntry[]>(
    () => getValues("expenses") || [],
  )
  const [showAddCustom, setShowAddCustom] = useState(false)
  const [customCategoryName, setCustomCategoryName] = useState("")
  const [copyPercent, setCopyPercent] = useState(DEFAULT_COPY_PERCENT)
  const [copyApplied, setCopyApplied] = useState(false)
  // Mood Board is the default surface for a plan with no retirement
  // expenses recorded yet; an edit-mode plan with real amounts opens on
  // Detailed. Computed once at mount — later tab switches are the user's.
  const [activeTab, setActiveTab] = useState<ExpensesTab>(() => {
    const initialExpenses = getValues("expenses") || []
    const allZero = initialExpenses.every((e) => (e?.monthlyAmount || 0) === 0)
    return allZero ? "board" : "detailed"
  })

  const { data: categoriesData } = useSwr<CategoryLabelsResponse>(
    categoriesKey,
    simpleFetcher(categoriesKey),
  )

  // Scope the catalog to the plan's own currency — svc-retire converts and
  // rounds the tier amounts server-side and echoes back the `currency` it
  // used; the mood board only ever renders that echoed value, it never
  // converts or reformats amounts itself.
  const expensesCurrency =
    useWatch({ control, name: "expensesCurrency" }) || "USD"
  const lifestyleCatalogKey = `${lifestyleCatalogBaseKey}?currency=${encodeURIComponent(
    expensesCurrency,
  )}`
  const { data: catalogData } = useSwr<LifestyleCatalogResponse>(
    lifestyleCatalogKey,
    simpleFetcher(lifestyleCatalogKey),
  )
  const lifestyleCategories = catalogData?.categories || []

  // Display-currency overlay. Amounts are entered and stored in the plan's
  // own currency; picking a different currency here only adds a converted
  // read-out beside each one. Ephemeral — it is a way to sanity-check what
  // this lifestyle costs somewhere else, not a plan setting.
  const [displayCurrency, setDisplayCurrency] = useState<string | null>(null)
  const { rate, isPending: ratePending } = useFxRate(
    expensesCurrency,
    displayCurrency ?? undefined,
  )
  const isOtherCurrency =
    displayCurrency !== null && displayCurrency !== expensesCurrency
  // Null: nothing to show beside the plan's own amounts.
  const fxRate = isOtherCurrency ? rate : null
  const { data: currenciesData } = useSwr<{ data: Currency[] }>(
    ccyKey,
    simpleFetcher(ccyKey),
  )
  const currencies = currenciesData?.data || []
  const symbolFor = (code: string): string =>
    currencySymbolFor(code, currencies.find((c) => c.code === code)?.symbol)
  const planSymbol = symbolFor(expensesCurrency)
  const displaySymbol = symbolFor(displayCurrency ?? expensesCurrency)
  // The plan's own currency leads the list and is always present, even
  // before /api/currencies resolves — a controlled <select> whose value has
  // no matching option renders blank.
  const currencyOptions = [
    expensesCurrency,
    ...currencies
      .map((c) => c.code)
      .filter((code) => code !== expensesCurrency),
  ]
  const inDisplayCurrency = (amount: number, at: number): string =>
    formatCurrencySymbol(Math.round(amount * at), displaySymbol)

  const categories = categoriesData?.data || []
  const systemCategories = categories.filter(
    (c) => c.ownerId === "SYSTEM" || c.ownerId === "system",
  )
  const expenses = useWatch({ control, name: "expenses" }) || []

  // "Copy from working expenses" reads the current work plan's categories.
  const { data: workPlans } = useSwr<WorkScenariosResponse>(
    workScenariosKey,
    simpleFetcher(workScenariosKey),
  )
  const currentWorkPlanId = workPlans?.data?.find((s) => s.isCurrent)?.id
  const workingExpensesKey = currentWorkPlanId
    ? workScenarioExpensesKey(currentWorkPlanId)
    : null
  const { data: workPlanExpenses } = useSwr<PlanExpense[]>(
    workingExpensesKey,
    workingExpensesKey ? simpleFetcher(workingExpensesKey) : null,
  )
  const workingExpenses = copyableWorkingExpenses(
    workPlanExpenses || [],
    expensesCurrency,
  )
  const hasWorkingExpenses = workingExpenses.length > 0
  const allRetirementExpensesZero = expenses.every(
    (e) => (e?.monthlyAmount || 0) === 0,
  )
  const canCopyFromWorking = hasWorkingExpenses && allRetirementExpensesZero

  // Initialise / re-order expenses against canonical system-category sequence.
  // New plans get one row per category at zero. Edit plans get stored amounts
  // re-merged. Custom rows are appended at the end preserving relative order.
  useEffect(() => {
    if (systemCategories.length === 0 || hasInitialized.current) return
    hasInitialized.current = true

    const currentExpenses = getValues("expenses") || []
    const existingByCategory = new Map(
      currentExpenses.map((e) => [e.categoryLabelId, e]),
    )

    const merged = systemCategories.map((cat) => ({
      categoryLabelId: cat.id,
      categoryName: cat.name,
      monthlyAmount: existingByCategory.get(cat.id)?.monthlyAmount ?? 0,
      dueDay: existingByCategory.get(cat.id)?.dueDay ?? null,
    }))

    const customExpenses = currentExpenses.filter((e) =>
      e.categoryLabelId.startsWith("custom-"),
    )

    setValue("expenses", [...merged, ...customExpenses])
  }, [systemCategories, setValue, getValues])

  const totalMonthlyExpenses = expenses.reduce(
    (sum, expense) => sum + (expense?.monthlyAmount || 0),
    0,
  )

  const applyCopyFromWorking = (percent: number): void => {
    setValue(
      "expenses",
      applyWorkingExpenses(
        getValues("expenses") || [],
        workingExpenses,
        percent,
      ),
    )
    setCopyApplied(true)
    setTimeout(() => setCopyApplied(false), 3000)
  }

  // Board tier picks (slider fit or a direct click) write into the shared
  // `expenses` field array — one row per lifestyle category, matched by
  // categoryLabelId. Only categories the user has explicitly picked are
  // written; untouched categories keep whatever value they already had
  // (still visible on the board via the nearest-tier highlight).
  const handleBoardSelectionChange = (change: TierSelectionChange): void => {
    const currentExpenses = getValues("expenses") || []
    const updated = [...currentExpenses]
    const indexByLabel = new Map(
      updated.map((e, idx) => [e.categoryLabelId, idx]),
    )

    change.pickedKeys.forEach((key) => {
      const category = lifestyleCategories.find((c) => c.key === key)
      const tierIdx = change.selection[key]
      const tier = category?.tiers[tierIdx]
      if (!category || !tier) return

      const existingIdx = indexByLabel.get(category.categoryLabelId)
      if (existingIdx !== undefined) {
        updated[existingIdx] = {
          ...updated[existingIdx],
          categoryName: category.displayName,
          monthlyAmount: tier.monthlyAmount,
        }
      } else {
        updated.push({
          categoryLabelId: category.categoryLabelId,
          categoryName: category.displayName,
          monthlyAmount: tier.monthlyAmount,
        })
        indexByLabel.set(category.categoryLabelId, updated.length - 1)
      }
    })

    setValue("expenses", updated)
  }

  const handleAddCustomCategory = (): void => {
    if (customCategoryName.trim()) {
      append({
        categoryLabelId: `custom-${Date.now()}`,
        categoryName: customCategoryName.trim(),
        monthlyAmount: 0,
      })
      setCustomCategoryName("")
      setShowAddCustom(false)
    }
  }

  const getCategoryDescription = (categoryId: string): string | undefined => {
    const category = categories.find((c) => c.id === categoryId)
    return category?.description
  }

  const isCustomCategory = (categoryId: string): boolean => {
    return categoryId.startsWith("custom-")
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-1">
          {msg.title}
        </h2>
        <p className="text-sm text-gray-600">{msg.description}</p>
      </div>

      {/* Hero: Total monthly expenses — Detailed tab only. On the Mood
          Board tab, the board header's own total is the single focal
          number for that view. */}
      {activeTab === "detailed" && (
        <div className="rounded-xl border border-independence-200 bg-independence-50 p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-independence-700">
                {msg.totalLabel}
              </p>
              <p className="mt-0.5 text-xs text-independence-700 max-w-xs leading-relaxed">
                {msg.totalHelper}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-3xl font-bold tabular-nums text-independence-800">
                {`${planSymbol}${totalMonthlyExpenses.toLocaleString()}`}
              </p>
              <p className="text-xs text-independence-700 mt-0.5">per month</p>
            </div>
          </div>

          {/* Display-currency overlay — read-only second opinion on the same
              stored amounts. */}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {fxRate !== null && (
              <>
                <span
                  data-testid="converted-total"
                  className="text-lg font-semibold tabular-nums text-independence-700"
                >
                  ≈ {inDisplayCurrency(totalMonthlyExpenses, fxRate)}
                </span>
                <span
                  data-testid="display-fx-rate"
                  className="text-xs tabular-nums text-independence-400"
                >
                  @ {fxRate.toFixed(4)}
                </span>
              </>
            )}
            {isOtherCurrency && !ratePending && rate === null && (
              <span role="status" className="text-xs text-independence-700">
                {`There is no rate for ${displayCurrency} just now, so the amounts are in ${expensesCurrency}.`}
              </span>
            )}
            <label
              htmlFor="expensesDisplayCurrency"
              className="text-xs text-independence-700"
            >
              View in
            </label>
            <select
              id="expensesDisplayCurrency"
              value={displayCurrency ?? expensesCurrency}
              onChange={(e) =>
                setDisplayCurrency(
                  e.target.value === expensesCurrency ? null : e.target.value,
                )
              }
              className="rounded-lg border border-independence-300 bg-white px-2 py-1 text-xs text-independence-700 focus:border-independence-500 focus:ring-2 focus:ring-independence-500"
            >
              {currencyOptions.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>

          {/* Copy from working — surfaced when relevant */}
          {canCopyFromWorking && (
            <div className="mt-4 pt-4 border-t border-independence-200">
              <p className="text-xs text-independence-700 mb-2.5 font-medium">
                <i className="fas fa-copy mr-1.5"></i>
                You have working expenses on file — pre-fill from those?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-independence-700">Apply at</span>
                <div className="flex items-center gap-1">
                  <MathInput
                    value={copyPercent}
                    onChange={setCopyPercent}
                    emptyAs={DEFAULT_COPY_PERCENT}
                    min={10}
                    max={100}
                    placeholder="80"
                    aria-label="Copy percentage"
                    className="w-16 px-2 py-1 text-sm text-center border border-independence-300 rounded-lg focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
                  />
                  <span className="text-sm text-independence-700">%</span>
                </div>
                <span className="text-sm text-independence-700">
                  of working expenses
                </span>
                <button
                  type="button"
                  onClick={() => applyCopyFromWorking(copyPercent)}
                  className="px-3 py-1.5 text-sm bg-independence-700 text-white rounded-lg hover:bg-independence-800 font-medium transition-colors"
                >
                  Apply
                </button>
              </div>
            </div>
          )}

          {/* Copy success flash */}
          {copyApplied && (
            <div className="mt-3 flex items-center gap-1.5 text-sm text-independence-700">
              <i className="fas fa-check-circle"></i>
              <span>Working expenses applied at {copyPercent}%</span>
            </div>
          )}

          {/* Repeat copy trigger when already applied */}
          {hasWorkingExpenses && !canCopyFromWorking && (
            <div className="mt-4 pt-3 border-t border-independence-200">
              <button
                type="button"
                onClick={() => applyCopyFromWorking(copyPercent)}
                className="text-xs text-independence-700 hover:text-independence-800 flex items-center gap-1.5"
              >
                <i className="fas fa-copy"></i>
                Re-apply working expenses at {copyPercent}%
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tabs: Mood Board (default for new plans) | Detailed (tune-at-the-end rows) */}
      <div>
        <TabBar
          label="Expenses view"
          idPrefix="expenses"
          tabs={EXPENSES_TABS}
          active={activeTab}
          onChange={setActiveTab}
        />
      </div>

      <div
        role="tabpanel"
        id={`expenses-panel-${activeTab}`}
        aria-labelledby={`expenses-tab-${activeTab}`}
      >
        {activeTab === "board" &&
          (lifestyleCategories.length > 0 ? (
            <LifestyleMoodBoard
              categories={lifestyleCategories}
              currency={catalogData?.currency || "USD"}
              expenses={expenses}
              expensesSnapshot={expensesSnapshot}
              onSelectionChange={handleBoardSelectionChange}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-8 rounded-lg border-2 border-dashed border-gray-200">
              <Spinner size="lg" className="text-gray-300 mb-2" />
              <p className="text-sm text-gray-500">
                Loading lifestyle catalog…
              </p>
            </div>
          ))}

        {/* Breakdown */}
        {activeTab === "detailed" && (
          <div>
            <p className="text-xs text-gray-500 mb-3">
              Adjust amounts by category to check nothing is missing:
            </p>

            <div className="space-y-2">
              {fields.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 rounded-lg border-2 border-dashed border-gray-200">
                  <Spinner size="lg" className="text-gray-300 mb-2" />
                  <p className="text-sm text-gray-500">Loading categories…</p>
                </div>
              ) : (
                fields.map((field, index) => {
                  const description = getCategoryDescription(
                    field.categoryLabelId,
                  )
                  const isCustom = isCustomCategory(field.categoryLabelId)
                  const amount = expenses[index]?.monthlyAmount || 0

                  return (
                    <div
                      key={field.id}
                      className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                        amount > 0
                          ? "bg-independence-50 border border-independence-100"
                          : "bg-gray-50 border border-transparent hover:bg-gray-100"
                      }`}
                    >
                      {/* Category label */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {expenses[index]?.categoryName ||
                              field.categoryName}
                          </span>
                          {isCustom && (
                            <>
                              <span className="shrink-0 text-xs bg-independence-100 text-independence-700 px-2 py-0.5 rounded-full">
                                Custom
                              </span>
                              <button
                                type="button"
                                onClick={() => remove(index)}
                                className="shrink-0 p-0.5 text-red-400 hover:text-red-700 rounded"
                                title="Remove"
                                aria-label="Remove custom category"
                              >
                                <i className="fas fa-times text-xs"></i>
                              </button>
                            </>
                          )}
                        </div>
                        {description && (
                          <p className="text-xs text-gray-500 mt-0.5 truncate">
                            {description}
                          </p>
                        )}
                      </div>

                      {/* Converted read-out — never editable, so it sits
                          outside the input rather than replacing its value. */}
                      {fxRate !== null && (
                        <span
                          data-testid="converted-row-amount"
                          className="shrink-0 text-xs tabular-nums text-gray-500"
                        >
                          ≈ {inDisplayCurrency(amount, fxRate)}
                        </span>
                      )}

                      {/* Amount input */}
                      <div className="shrink-0 w-32">
                        <div className="relative">
                          <span className="absolute left-3 top-2.5 text-xs text-gray-500 pointer-events-none">
                            {planSymbol}
                          </span>
                          <Controller
                            name={`expenses.${index}.monthlyAmount`}
                            control={control}
                            render={({ field: inputField }) => (
                              <MathInput
                                value={inputField.value || 0}
                                onChange={inputField.onChange}
                                emptyAs={0}
                                placeholder="0"
                                min={0}
                                step={50}
                                className={`w-full pl-7 pr-3 py-2 text-sm text-right border rounded-lg focus:ring-2 focus:ring-independence-500 focus:border-independence-500 ${
                                  errors.expenses?.[index]?.monthlyAmount
                                    ? "border-red-400"
                                    : amount > 0
                                      ? "border-independence-200 bg-white"
                                      : "border-gray-200 bg-white"
                                }`}
                              />
                            )}
                          />
                        </div>
                      </div>

                      <Controller
                        name={`expenses.${index}.dueDay`}
                        control={control}
                        render={({ field: dayField }) => (
                          <DueDaySelect
                            categoryName={
                              expenses[index]?.categoryName ||
                              field.categoryName
                            }
                            value={dayField.value ?? null}
                            onChange={dayField.onChange}
                            enabled={amount > 0}
                            className="shrink-0 w-32 px-2 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
                          />
                        )}
                      />
                    </div>
                  )
                })
              )}
            </div>

            {/* Add custom category */}
            <div className="mt-3">
              {showAddCustom ? (
                <div className="flex items-center gap-2 p-3 bg-independence-50 rounded-lg border border-independence-200">
                  <input
                    type="text"
                    value={customCategoryName}
                    onChange={(e) => setCustomCategoryName(e.target.value)}
                    placeholder="Category name (e.g. Golf, Travel)"
                    className="flex-1 px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        handleAddCustomCategory()
                      }
                      if (e.key === "Escape") {
                        setShowAddCustom(false)
                        setCustomCategoryName("")
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomCategory}
                    className="px-3 py-1.5 text-sm bg-independence-700 text-white rounded-lg hover:bg-independence-800"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCustom(false)
                      setCustomCategoryName("")
                    }}
                    className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAddCustom(true)}
                  className="w-full py-2.5 text-sm border-2 border-dashed border-gray-200 text-gray-500 rounded-lg hover:border-independence-300 hover:text-independence-800 hover:bg-independence-50 transition-colors"
                >
                  <i className="fas fa-plus mr-1.5"></i>
                  Add custom category
                </button>
              )}
            </div>

            {errors.expenses && !Array.isArray(errors.expenses) && (
              <p className="mt-2 text-sm text-red-600">
                {errors.expenses.message}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Skip hint */}
      {(!isEditMode || totalMonthlyExpenses === 0) && (
        <p className="text-xs text-gray-500">
          <i className="fas fa-info-circle mr-1"></i>
          {msg.skipHint}
        </p>
      )}
    </div>
  )
}
