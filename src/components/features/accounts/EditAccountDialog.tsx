import React, { useState, useEffect, useId, useMemo, useRef } from "react"
import useSWR from "swr"
import { Asset, AssetEdits, CurrencyOption } from "types/beancounter"
import { PolicyType, SubAccountRequest, TaxTreatment } from "types/beancounter"
import { ACCOUNT_CATEGORY, getAssetCurrency } from "@lib/assets/assetUtils"
import MathInput from "@components/ui/MathInput"
import { amountOrBlank } from "@lib/formatters"
import CompositeAssetEditor from "@components/features/assets/CompositeAssetEditor"
import { CategoryOption, SectorOption } from "./accountTypes"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import InstitutionSelect from "@components/features/accounts/InstitutionSelect"
import { isActive, isUserValued, userValuedEdits } from "@lib/assets/userValued"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import { useModalFocus } from "@hooks/useModalFocus"
import { useAccountNumbers } from "@hooks/useAccountNumbers"
import { useDiscardPrompt } from "@hooks/useDiscardPrompt"
import { formChanged } from "@lib/formChanged"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { currentAgeFromSettings } from "@lib/independence/age"
import { simpleFetcher } from "@utils/api/fetchHelper"
import PensionProjectionPanel from "@components/features/independence/scenarios/PensionProjectionPanel"
import {
  assetPositionsKey,
  getAssetConfig,
  saveAssetConfig,
} from "@utils/api/client/assets"
import { getPlans, projectLumpSum } from "@utils/api/client/independence"
import { getAssetClassification } from "@utils/api/client/classifications"
import { getTaxRates } from "@utils/api/client/account"
import TabBar from "@components/ui/TabBar"
import CountrySelect from "@components/features/countries/CountrySelect"
import { useCountries } from "@hooks/useCountries"

// Private Asset Config state interface
interface AssetConfigState {
  monthlyRentalIncome: string
  rentalCurrency: string
  countryCode: string
  monthlyManagementFee: string
  managementFeePercent: string
  monthlyBodyCorporateFee: string
  annualPropertyTax: string
  annualInsurance: string
  monthlyOtherExpenses: string
  deductIncomeTax: boolean
  isPrimaryResidence: boolean
  liquidationPriority: string
  transactionDayOfMonth: string
  creditAccountId: string
  autoGenerateTransactions: boolean
  // Pension/Policy specific fields
  isPension: boolean
  payoutAge: string
  monthlyPayoutAmount: string
  monthlyContribution: string
  contributionFrequency: "MONTHLY" | "ANNUAL"
  lumpSum: boolean
  expectedReturnRate: string
  // Composite policy support
  policyType: PolicyType | undefined
  lockedUntilDate: string
  subAccounts: SubAccountRequest[]
  // CPF LIFE settings
  cpfLifePlan?: "STANDARD" | "BASIC" | "ESCALATING"
  cpfPayoutStartAge?: number
  // US 401(k)/IRA + UK ISA wrapper settings
  taxTreatment?: TaxTreatment
  employeeDeferralPercent?: number
  employerMatchPercent?: number
  employerMatchCapPercent?: number
  withdrawalTaxRate?: number
  // For projection calculation (client-side only)
  currentAge: string
}

const defaultConfigState: AssetConfigState = {
  monthlyRentalIncome: "0",
  rentalCurrency: "NZD",
  // Empty until chosen: the tax country is then the user's own.
  countryCode: "",
  monthlyManagementFee: "0",
  managementFeePercent: "0",
  monthlyBodyCorporateFee: "0",
  annualPropertyTax: "0",
  annualInsurance: "0",
  monthlyOtherExpenses: "0",
  deductIncomeTax: false,
  isPrimaryResidence: false,
  liquidationPriority: "100",
  transactionDayOfMonth: "1",
  creditAccountId: "",
  autoGenerateTransactions: false,
  // Pension/Policy specific fields
  isPension: false,
  payoutAge: "",
  monthlyPayoutAmount: "0",
  monthlyContribution: "0",
  contributionFrequency: "MONTHLY",
  lumpSum: false,
  expectedReturnRate: "",
  policyType: undefined,
  lockedUntilDate: "",
  subAccounts: [],
  currentAge: "",
}

/** As many characters as svc-data keeps. */
const MAX_ACCOUNT_NUMBER = 40

type EditTab = "details" | "income" | "projections"

interface EditAccountDialogProps {
  asset: Asset
  currencies: CurrencyOption[]
  categories: CategoryOption[]
  sectors: SectorOption[]
  onClose: () => void
  onSave: (assetId: string, edits: AssetEdits) => Promise<void>
}

const EditAccountDialog: React.FC<EditAccountDialogProps> = ({
  asset,
  currencies,
  categories,
  sectors,
  onClose,
  onSave,
}) => {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const [activeTab, setActiveTab] = useState<EditTab>("details")
  const [code, setCode] = useState(asset.displayCode)
  const [name, setName] = useState(asset.name || "")
  const [currency, setCurrency] = useState(getAssetCurrency(asset) || "USD")
  const [category, setCategory] = useState(asset.assetCategory?.id || "ACCOUNT")
  const [sector, setSector] = useState("")
  const [institutionId, setInstitutionId] = useState(asset.institutionId ?? "")
  const [active, setActive] = useState(isActive(asset))
  const activeId = useId()
  const {
    numbers,
    failed: numbersFailed,
    save: saveNumber,
  } = useAccountNumbers(category === ACCOUNT_CATEGORY)
  const numberId = useId()
  /** As typed; null until the user changes it. */
  const [typedNumber, setTypedNumber] = useState<string | null>(null)
  const keptNumber = numbers?.[asset.id] ?? ""
  const accountNumber = typedNumber ?? keptNumber
  // Expected return rate as percentage (e.g., 3.0 for 3%)
  const [expectedReturnRate, setExpectedReturnRate] = useState(
    asset.expectedReturnRate ? (asset.expectedReturnRate * 100).toString() : "",
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitSuccess, setSubmitSuccess] = useState(false)

  // Private Asset Config state (for RE category)
  const [config, setConfig] = useState<AssetConfigState>(defaultConfigState)
  // The sector and config as they were loaded: where the form starts, so a
  // load is never taken for a change.
  const [loadedSector, setLoadedSector] = useState("")
  const [loadedConfig, setLoadedConfig] =
    useState<AssetConfigState>(defaultConfigState)
  const [configLoading, setConfigLoading] = useState(false)
  const { countries, ownCode } = useCountries()
  // A tax country nobody chose is the user's own, else svc-data's first.
  const taxCountry = config.countryCode || ownCode || countries?.[0]?.code || ""

  // Country-based tax rates for income tax calculation
  const [countryTaxRates, setCountryTaxRates] = useState<
    Record<string, number>
  >({})

  // Lump sum projection from backend
  const [lumpSumProjection, setLumpSumProjection] = useState<{
    projectedPayout: number
    totalContributions: number
    interestEarned: number
    yearsToMaturity: number
  } | null>(null)
  const [projectionLoading, setProjectionLoading] = useState(false)
  const [projectionError, setProjectionError] = useState<string | null>(null)

  // User's plan data for age-based calculations
  const [planData, setPlanData] = useState<{
    currentAge: number
    retirementAge: number
  } | null>(null)

  // Current asset balance summed across all portfolios holding this asset
  // — used as the starting point for non-CPF POLICY projections. CPF assets
  // carry their starting balances on private_asset_sub_account (OA/SA/MA/RA)
  // and don't need this. SWR keyed off asset.id so switching assets in a
  // reused dialog auto-clears the prior balance.
  const balanceKey =
    asset.assetCategory?.id === "POLICY" && asset.id
      ? assetPositionsKey(asset.id)
      : null
  const { data: positionsData } = useSWR<{
    data?: { balance?: number }[]
  }>(balanceKey, balanceKey ? simpleFetcher(balanceKey) : null)
  const assetCurrentBalance: number | null = useMemo(() => {
    if (!balanceKey) return null
    if (!positionsData) return null
    const rows = positionsData.data ?? []
    return rows.reduce((sum, p) => sum + (p.balance || 0), 0)
  }, [balanceKey, positionsData])

  // Show income/planning tab for RE and POLICY categories
  const showIncomeTab = category === "RE" || category === "POLICY"
  // Projections tab — only for POLICY assets. CPF gets the year-by-year
  // OA/SA/MA/RA table; non-CPF lump-sum policies get the balance-vs-age
  // table. RE has its own projection elsewhere.
  const showProjectionsTab = category === "POLICY"

  // Fetch country tax rates on mount
  useEffect(() => {
    async function fetchCountryTaxRates(): Promise<void> {
      try {
        const response = await getTaxRates()
        if (response.ok) {
          const data = await response.json()
          if (data.data) {
            const rates: Record<string, number> = {}
            data.data.forEach(
              (taxRate: { countryCode: string; rate: number }) => {
                rates[taxRate.countryCode] = taxRate.rate || 0
              },
            )
            setCountryTaxRates(rates)
          }
        }
      } catch (err) {
        console.error("Failed to fetch country tax rates:", err)
      }
    }
    fetchCountryTaxRates()
  }, [])

  // Resolve POLICY projection inputs from the user's profile demographics
  // mirrored onto svc-data's UserPreferences — keeps the Asset screen
  // self-contained inside svc-data (no runtime svc-retire dependency for
  // computing age). svc-retire still owns writes via the Profile modal;
  // a successful settings PATCH there mirrors here.
  const { preferences } = useUserPreferences()
  useEffect(() => {
    const categoryId = asset.assetCategory?.id
    if (categoryId !== "POLICY") return undefined
    const age = currentAgeFromSettings(preferences)
    if (age === undefined) return undefined
    let cancelled = false
    async function deriveRetirementAge(): Promise<number> {
      try {
        const res = await getPlans()
        if (!res.ok) return 65
        const body = await res.json()
        const firstPlan = (body?.data || [])[0]
        const lifeExpectancy = preferences?.lifeExpectancy || 90
        return firstPlan?.planningHorizonYears
          ? lifeExpectancy - firstPlan.planningHorizonYears
          : 65
      } catch {
        return 65
      }
    }
    deriveRetirementAge().then((retirementAge) => {
      if (cancelled) return
      setPlanData({ currentAge: age, retirementAge })
      setConfig((prev) => ({ ...prev, currentAge: String(age) }))
      setLoadedConfig((prev) => ({ ...prev, currentAge: String(age) }))
    })
    return () => {
      cancelled = true
    }
  }, [asset.assetCategory?.id, preferences])

  // Fetch current sector classification on mount
  useEffect(() => {
    async function fetchCurrentSector(): Promise<void> {
      try {
        const response = await getAssetClassification(asset.id)
        if (response.ok) {
          const data = await response.json()
          // Response is { data: [{ level: "SECTOR", item: { name: "..." }, ... }] }
          const classifications = data.data || []
          const sectorClassification = classifications.find(
            (c: { level: string }) => c.level === "SECTOR",
          )
          if (sectorClassification?.item?.name) {
            setSector(sectorClassification.item.name)
            setLoadedSector(sectorClassification.item.name)
          }
        }
      } catch (err) {
        console.error("Failed to fetch sector:", err)
      }
    }
    fetchCurrentSector()
  }, [asset.id])

  // Memoize the projection-panel sub-account payload so the panel doesn't
  // re-render on every parent render. Combines the CPF sub-accounts from
  // config with a synthetic { code: "BALANCE" } entry derived from the
  // asset's current holding (non-CPF policies only).
  const projectionSubAccounts = useMemo(
    () => [
      ...config.subAccounts.map((s) => ({
        code: s.code,
        balance: s.balance,
      })),
      ...(config.policyType !== "CPF" && assetCurrentBalance !== null
        ? [{ code: "BALANCE", balance: assetCurrentBalance }]
        : []),
    ],
    [config.subAccounts, config.policyType, assetCurrentBalance],
  )

  // Fetch existing private asset config for RE and POLICY assets
  useEffect(() => {
    async function fetchAssetConfig(): Promise<void> {
      const categoryId = asset.assetCategory?.id
      if (categoryId !== "RE" && categoryId !== "POLICY") return

      setConfigLoading(true)
      try {
        const response = await getAssetConfig(asset.id)
        if (response.ok) {
          const data = await response.json()
          if (data.data) {
            const stored: AssetConfigState = {
              // Round monetary values to 2 decimal places to avoid floating point display issues
              monthlyRentalIncome: String(
                Math.round((data.data.monthlyRentalIncome || 0) * 100) / 100,
              ),
              rentalCurrency: data.data.rentalCurrency || "NZD",
              countryCode: data.data.countryCode || "",
              monthlyManagementFee: String(
                Math.round((data.data.monthlyManagementFee || 0) * 100) / 100,
              ),
              // Round percentage to 1 decimal place
              managementFeePercent: String(
                Math.round((data.data.managementFeePercent || 0) * 1000) / 10,
              ),
              monthlyBodyCorporateFee: String(
                Math.round((data.data.monthlyBodyCorporateFee || 0) * 100) /
                  100,
              ),
              // Round annual values to whole numbers
              annualPropertyTax: String(
                Math.round(data.data.annualPropertyTax) || 0,
              ),
              annualInsurance: String(
                Math.round(data.data.annualInsurance) || 0,
              ),
              monthlyOtherExpenses: String(
                Math.round((data.data.monthlyOtherExpenses || 0) * 100) / 100,
              ),
              deductIncomeTax: data.data.deductIncomeTax || false,
              isPrimaryResidence: data.data.isPrimaryResidence || false,
              liquidationPriority: String(data.data.liquidationPriority || 100),
              transactionDayOfMonth: String(
                data.data.transactionDayOfMonth || 1,
              ),
              creditAccountId: data.data.creditAccountId || "",
              autoGenerateTransactions:
                data.data.autoGenerateTransactions || false,
              // Pension/Policy specific fields
              isPension: data.data.isPension || false,
              payoutAge: data.data.payoutAge ? String(data.data.payoutAge) : "",
              monthlyPayoutAmount: String(
                Math.round((data.data.monthlyPayoutAmount || 0) * 100) / 100,
              ),
              monthlyContribution: String(
                Math.round((data.data.monthlyContribution || 0) * 100) / 100,
              ),
              contributionFrequency:
                data.data.contributionFrequency === "ANNUAL"
                  ? "ANNUAL"
                  : "MONTHLY",
              lumpSum: data.data.lumpSum || false,
              // Round to 1 decimal place for percentage display (e.g., 3.0%, 5.5%)
              expectedReturnRate: data.data.expectedReturnRate
                ? String(Math.round(data.data.expectedReturnRate * 1000) / 10)
                : "",
              // Composite policy support
              policyType: data.data.policyType || undefined,
              lockedUntilDate: data.data.lockedUntilDate || "",
              subAccounts: (data.data.subAccounts || []).map(
                (sa: {
                  code: string
                  displayName?: string
                  balance: number
                  expectedReturnRate?: number
                  feeRate?: number
                  liquid: boolean
                }) => ({
                  code: sa.code,
                  displayName: sa.displayName,
                  balance: sa.balance || 0,
                  expectedReturnRate: sa.expectedReturnRate,
                  feeRate: sa.feeRate,
                  liquid: sa.liquid,
                }),
              ),
              // CPF LIFE settings
              cpfLifePlan: data.data.cpfLifePlan || undefined,
              cpfPayoutStartAge: data.data.cpfPayoutStartAge || undefined,
              // US 401(k)/IRA + UK ISA wrapper settings
              taxTreatment: data.data.taxTreatment || undefined,
              employeeDeferralPercent:
                data.data.employeeDeferralPercent ?? undefined,
              employerMatchPercent: data.data.employerMatchPercent ?? undefined,
              employerMatchCapPercent:
                data.data.employerMatchCapPercent ?? undefined,
              withdrawalTaxRate: data.data.withdrawalTaxRate ?? undefined,
              // Client-side only for projection calculation
              currentAge: "",
            }
            setConfig(stored)
            setLoadedConfig(stored)
          } else if (categoryId === "POLICY") {
            // POLICY assets (CPF, SingLife, state pension, life policies) are
            // pension-class by default — they all deliver scheduled income to
            // the Independence plan. Defaulting false used to drop them out
            // of svc-retire's PensionIncomeService filter, so a fully
            // configured CPF or lump-sum policy showed $0 income. Defensive
            // mirror of the backend widening in svc-retire PR #35.
            setConfig((prev) => ({ ...prev, isPension: true }))
            setLoadedConfig((prev) => ({ ...prev, isPension: true }))
          }
        }
      } catch (err) {
        console.error("Failed to fetch asset config:", err)
      } finally {
        setConfigLoading(false)
      }
    }
    fetchAssetConfig()
  }, [asset.id, asset.assetCategory?.id])

  // Fetch lump sum projection from backend when parameters change
  useEffect(() => {
    async function fetchLumpSumProjection(): Promise<void> {
      // Only fetch for lump sum policies with required fields
      if (!config.lumpSum || !config.payoutAge || !config.currentAge) {
        setLumpSumProjection(null)
        return
      }

      const contributionAmount = parseFloat(config.monthlyContribution) || 0
      // Projection endpoint takes monthly. For ANNUAL-frequency assets the
      // user enters a per-year figure, so divide by 12 before sending.
      const monthlyContribution =
        config.contributionFrequency === "ANNUAL"
          ? contributionAmount / 12
          : contributionAmount
      const currentAge = parseInt(config.currentAge) || 0
      const payoutAge = parseInt(config.payoutAge) || 0
      const expectedReturn = (parseFloat(config.expectedReturnRate) || 0) / 100

      if (
        monthlyContribution <= 0 ||
        currentAge <= 0 ||
        payoutAge <= currentAge
      ) {
        setLumpSumProjection(null)
        setProjectionError(null)
        return
      }

      setProjectionLoading(true)
      setProjectionError(null)
      try {
        const response = await projectLumpSum({
          monthlyContribution,
          expectedReturnRate: expectedReturn,
          currentAge,
          payoutAge,
        })

        if (response.ok) {
          const data = await response.json()
          setLumpSumProjection(data.data ?? null)
          setProjectionError(data.data ? null : "Projection returned no data")
        } else {
          setLumpSumProjection(null)
          setProjectionError(
            `Backend ${response.status}: ${response.statusText}`,
          )
        }
      } catch (err) {
        console.error("Failed to fetch lump sum projection:", err)
        setLumpSumProjection(null)
        setProjectionError(err instanceof Error ? err.message : String(err))
      } finally {
        setProjectionLoading(false)
      }
    }

    // Debounce the fetch to avoid too many requests
    const timeoutId = setTimeout(fetchLumpSumProjection, 500)
    return () => clearTimeout(timeoutId)
  }, [
    config.lumpSum,
    config.payoutAge,
    config.currentAge,
    config.monthlyContribution,
    config.contributionFrequency,
    config.expectedReturnRate,
  ])

  // Nothing is left to lose once a save is under way or has landed.
  const changed =
    !isSubmitting &&
    !submitSuccess &&
    formChanged(
      {
        code: asset.displayCode,
        name: asset.name || "",
        currency: getAssetCurrency(asset) || "USD",
        category: asset.assetCategory?.id || "ACCOUNT",
        sector: loadedSector,
        institutionId: asset.institutionId ?? "",
        active: isActive(asset),
        expectedReturnRate: asset.expectedReturnRate
          ? (asset.expectedReturnRate * 100).toString()
          : "",
        accountNumber: keptNumber,
        config: loadedConfig,
      },
      {
        code,
        name,
        currency,
        category,
        sector,
        institutionId,
        active,
        expectedReturnRate,
        accountNumber,
        config,
      },
    )
  const { requestClose, prompt: discardPrompt } = useDiscardPrompt(
    changed,
    onClose,
  )
  useModalFocus(panelRef, requestClose)

  const handleSave = async (): Promise<void> => {
    setIsSubmitting(true)
    setError(null)
    try {
      // First, so that one refused leaves nothing half saved.
      if (category === ACCOUNT_CATEGORY && accountNumber !== keptNumber)
        await saveNumber(asset.id, accountNumber)

      // Convert percentage to decimal (e.g., 3.0 -> 0.03)
      const returnRate = expectedReturnRate
        ? parseFloat(expectedReturnRate) / 100
        : undefined
      await onSave(asset.id, {
        code,
        name,
        currency,
        category,
        sector: sector || undefined,
        expectedReturnRate: returnRate,
        ...userValuedEdits(category, institutionId, asset, active),
      })

      // Save private asset config for RE and POLICY categories
      if (category === "RE" || category === "POLICY") {
        const configPayload: Record<string, unknown> = {
          liquidationPriority: parseInt(config.liquidationPriority) || 100,
        }

        // RE-specific fields
        if (category === "RE") {
          Object.assign(configPayload, {
            monthlyRentalIncome: parseFloat(config.monthlyRentalIncome) || 0,
            rentalCurrency: config.rentalCurrency,
            countryCode: taxCountry,
            monthlyManagementFee: parseFloat(config.monthlyManagementFee) || 0,
            managementFeePercent:
              (parseFloat(config.managementFeePercent) || 0) / 100,
            monthlyBodyCorporateFee:
              parseFloat(config.monthlyBodyCorporateFee) || 0,
            annualPropertyTax: parseFloat(config.annualPropertyTax) || 0,
            annualInsurance: parseFloat(config.annualInsurance) || 0,
            monthlyOtherExpenses: parseFloat(config.monthlyOtherExpenses) || 0,
            deductIncomeTax: config.deductIncomeTax,
            isPrimaryResidence: config.isPrimaryResidence,
            transactionDayOfMonth: parseInt(config.transactionDayOfMonth) || 1,
            creditAccountId: config.creditAccountId || null,
            autoGenerateTransactions: config.autoGenerateTransactions,
          })
        }

        // Policy-specific fields
        if (category === "POLICY") {
          Object.assign(configPayload, {
            isPension: config.isPension,
            payoutAge: config.payoutAge ? parseInt(config.payoutAge) : null,
            monthlyPayoutAmount: parseFloat(config.monthlyPayoutAmount) || 0,
            monthlyContribution: parseFloat(config.monthlyContribution) || 0,
            contributionFrequency: config.contributionFrequency,
            lumpSum: config.lumpSum,
            expectedReturnRate: config.expectedReturnRate
              ? parseFloat(config.expectedReturnRate) / 100
              : null,
          })

          // Composite policy support
          if (config.policyType) {
            Object.assign(configPayload, {
              policyType: config.policyType,
              lockedUntilDate: config.lockedUntilDate || null,
              subAccounts: config.subAccounts,
              cpfLifePlan: config.cpfLifePlan || null,
              cpfPayoutStartAge: config.cpfPayoutStartAge || null,
              taxTreatment: config.taxTreatment || null,
              employeeDeferralPercent: config.employeeDeferralPercent ?? null,
              employerMatchPercent: config.employerMatchPercent ?? null,
              employerMatchCapPercent: config.employerMatchCapPercent ?? null,
              withdrawalTaxRate: config.withdrawalTaxRate ?? null,
            })
          }
        }

        const configResponse = await saveAssetConfig(asset.id, configPayload)
        if (!configResponse.ok) {
          setError("Failed to save configuration")
          return
        }
      }

      // Show success and auto-close
      setSubmitSuccess(true)
      setTimeout(() => {
        onClose()
      }, 1500)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="fixed inset-0 bg-black opacity-50"
        onClick={requestClose}
      ></div>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white rounded-lg shadow-lg w-full max-w-md sm:max-w-2xl lg:max-w-4xl mx-4 p-4 sm:p-6 z-50 max-h-[90vh] overflow-y-auto focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex justify-between items-center border-b pb-2 mb-4">
          <h2 id={titleId} className="text-xl font-semibold">
            Edit Asset
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            className="-mr-2 inline-flex h-9 w-9 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            onClick={requestClose}
          >
            <i className="fas fa-xmark text-lg" aria-hidden="true"></i>
          </button>
        </header>

        {/* Tabs - only for categories with income */}
        {showIncomeTab && (
          <div className="mb-4">
            <TabBar<EditTab>
              label="Asset sections"
              active={activeTab}
              onChange={setActiveTab}
              tabs={[
                { id: "details", label: "Details" },
                {
                  id: "income",
                  label: category === "RE" ? "Income" : "Planning",
                },
                ...(showProjectionsTab
                  ? [{ id: "projections" as const, label: "Projections" }]
                  : []),
              ]}
            />
          </div>
        )}

        {/* Details Tab */}
        {activeTab === "details" && (
          <div data-modal-body className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {"Code"}
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className={ASSET_FORM_INPUT_CLASS}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {"Name"}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={ASSET_FORM_INPUT_CLASS}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {"Currency"}
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={ASSET_FORM_INPUT_CLASS}
              >
                {currencies.map((ccy) => (
                  <option key={ccy.value} value={ccy.value}>
                    {ccy.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {"Type"}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={ASSET_FORM_INPUT_CLASS}
              >
                {categories.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {category === ACCOUNT_CATEGORY && (
              <div>
                <label
                  htmlFor={numberId}
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Account number
                </label>
                <input
                  id={numberId}
                  type="text"
                  autoComplete="off"
                  data-1p-ignore
                  maxLength={MAX_ACCOUNT_NUMBER}
                  value={accountNumber}
                  // Until it is known, a number typed could replace one unseen.
                  disabled={isSubmitting || !numbers}
                  onChange={(e) => setTypedNumber(e.target.value)}
                  className={ASSET_FORM_INPUT_CLASS}
                />
                {numbersFailed && !numbers && (
                  <p role="alert" className="mt-1 text-sm text-loss">
                    The account number could not be loaded. Try again later.
                  </p>
                )}
              </div>
            )}

            {isUserValued(category) && (
              <>
                <InstitutionSelect
                  value={institutionId}
                  onChange={setInstitutionId}
                  disabled={isSubmitting}
                />
                <div className="flex items-start">
                  <input
                    type="checkbox"
                    id={activeId}
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    disabled={isSubmitting}
                    className="mt-0.5 h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-600"
                  />
                  <label
                    htmlFor={activeId}
                    className="ml-2 block text-sm font-medium text-gray-700"
                  >
                    {"Active"}
                  </label>
                </div>
              </>
            )}

            {/* Only show sector for MUTUAL FUND category */}
            {category === "MUTUAL FUND" && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {"Sector"}
                </label>
                <select
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className={ASSET_FORM_INPUT_CLASS}
                >
                  <option value="">{"Select sector (optional)"}</option>
                  {sectors.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Expected Return Rate - for retirement projections */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {"Expected Return (%)"}
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="50"
                  value={expectedReturnRate}
                  onChange={(e) => setExpectedReturnRate(e.target.value)}
                  placeholder="3.0"
                  className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-blue-600 focus:border-blue-600 pr-8"
                />
                <span className="absolute right-3 top-2.5 text-gray-500">
                  %
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {"Annual return rate for retirement projections (default 3%)"}
              </p>
            </div>
          </div>
        )}

        {/* Income & Planning Tab (RE, POLICY) */}
        {activeTab === "income" && showIncomeTab && (
          <div className="space-y-4">
            {configLoading ? (
              <div className="text-sm text-gray-500">
                <Spinner className="mr-2" />
                {"Loading..."}
              </div>
            ) : (
              <>
                {/* POLICY specific fields */}
                {category === "POLICY" && (
                  <>
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700 mb-4">
                      <i className="fas fa-info-circle mr-2"></i>
                      {"Configure your policy for projections."}
                    </div>

                    {/* Payout Type */}
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        id="lumpSum"
                        checked={config.lumpSum}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            lumpSum: e.target.checked,
                            monthlyPayoutAmount: e.target.checked
                              ? "0"
                              : config.monthlyPayoutAmount,
                          })
                        }
                        className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-600"
                      />
                      <label
                        htmlFor="lumpSum"
                        className="ml-2 text-sm text-gray-700"
                      >
                        {"Lump Sum Payout (vs Monthly Payments)"}
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      {/* Payout Age */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {"Payout Age"}
                        </label>
                        <input
                          type="number"
                          step="1"
                          min="50"
                          max="100"
                          value={config.payoutAge}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              payoutAge: e.target.value,
                            })
                          }
                          placeholder="65"
                          className={ASSET_FORM_INPUT_CLASS}
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          {"Age when payouts begin"}
                        </p>
                      </div>

                      {/* Monthly Payout (only for non-lump sum) */}
                      {!config.lumpSum && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            {"Monthly Payout Amount"}
                          </label>
                          <MathInput
                            value={config.monthlyPayoutAmount}
                            onChange={(val) =>
                              setConfig({
                                ...config,
                                monthlyPayoutAmount: amountOrBlank(val),
                              })
                            }
                            placeholder="e.g. 2k, 500*12"
                            className={ASSET_FORM_INPUT_CLASS}
                          />
                          <p className="text-xs text-gray-500 mt-1">
                            {"Monthly income after payout age"}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      {/* Contribution — CPF is statutory and derived from
                          salary, so we don't ask for an amount on a CPF asset. */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {"Contribution"}
                        </label>
                        {config.policyType === "CPF" ? (
                          <p className="text-sm text-gray-600 px-3 py-2 bg-gray-50 border border-gray-200 rounded-md">
                            <i className="fas fa-calculator text-indigo-500 mr-2"></i>
                            Calculated automatically from your salary.
                          </p>
                        ) : (
                          <>
                            <div className="flex gap-2">
                              <MathInput
                                value={config.monthlyContribution}
                                onChange={(val) =>
                                  setConfig({
                                    ...config,
                                    monthlyContribution: amountOrBlank(val),
                                  })
                                }
                                placeholder="e.g. 500, 1k"
                                className="flex-1 border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-blue-600 focus:border-blue-600"
                              />
                              <select
                                aria-label="Contribution frequency"
                                value={config.contributionFrequency}
                                onChange={(e) =>
                                  setConfig({
                                    ...config,
                                    contributionFrequency:
                                      e.target.value === "ANNUAL"
                                        ? "ANNUAL"
                                        : "MONTHLY",
                                  })
                                }
                                className="border-gray-300 rounded-md shadow-sm px-2 py-2 border focus:ring-blue-600 focus:border-blue-600"
                              >
                                <option value="MONTHLY">Monthly</option>
                                <option value="ANNUAL">Annual</option>
                              </select>
                            </div>
                            <p className="text-xs text-gray-500 mt-1">
                              {config.contributionFrequency === "ANNUAL"
                                ? "Total contribution per year (e.g. CPF top-up, SRS)"
                                : "Regular monthly contribution (e.g. SuperFund)"}
                            </p>
                          </>
                        )}
                      </div>

                      {/* Expected Return Rate */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {"Expected Return (%)"}
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="20"
                            value={config.expectedReturnRate}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                expectedReturnRate: e.target.value,
                              })
                            }
                            placeholder="3.0"
                            className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-blue-600 focus:border-blue-600 pr-8"
                          />
                          <span className="absolute right-3 top-2.5 text-gray-500">
                            %
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          {"Annual growth rate"}
                        </p>
                      </div>
                    </div>

                    {/* Lump-sum summary moved to Projections tab — see
                        showProjectionsTab block below. */}
                  </>
                )}

                {/* Composite Policy Editor */}
                {category === "POLICY" && (
                  <div className="border-t border-gray-200 pt-4">
                    <CompositeAssetEditor
                      policyType={config.policyType}
                      lockedUntilDate={config.lockedUntilDate}
                      subAccounts={config.subAccounts}
                      cpfLifePlan={config.cpfLifePlan}
                      cpfPayoutStartAge={config.cpfPayoutStartAge}
                      taxTreatment={config.taxTreatment}
                      employeeDeferralPercent={config.employeeDeferralPercent}
                      employerMatchPercent={config.employerMatchPercent}
                      employerMatchCapPercent={config.employerMatchCapPercent}
                      withdrawalTaxRate={config.withdrawalTaxRate}
                      onPolicyTypeChange={(val) =>
                        // Functional updates: selecting CPF fires policy +
                        // template + CPF-LIFE setters in one tick; stale-closure
                        // spreads would clobber each other.
                        setConfig((prev) => ({ ...prev, policyType: val }))
                      }
                      onLockedUntilDateChange={(val) =>
                        setConfig((prev) => ({ ...prev, lockedUntilDate: val }))
                      }
                      onSubAccountsChange={(accounts) =>
                        setConfig((prev) => ({
                          ...prev,
                          subAccounts: accounts,
                        }))
                      }
                      onCpfLifePlanChange={(val) =>
                        setConfig((prev) => ({ ...prev, cpfLifePlan: val }))
                      }
                      onCpfPayoutStartAgeChange={(val) =>
                        setConfig((prev) => ({
                          ...prev,
                          cpfPayoutStartAge: val,
                        }))
                      }
                      onTaxTreatmentChange={(val) =>
                        setConfig((prev) => ({ ...prev, taxTreatment: val }))
                      }
                      onEmployeeDeferralPercentChange={(val) =>
                        setConfig((prev) => ({
                          ...prev,
                          employeeDeferralPercent: val,
                        }))
                      }
                      onEmployerMatchPercentChange={(val) =>
                        setConfig((prev) => ({
                          ...prev,
                          employerMatchPercent: val,
                        }))
                      }
                      onEmployerMatchCapPercentChange={(val) =>
                        setConfig((prev) => ({
                          ...prev,
                          employerMatchCapPercent: val,
                        }))
                      }
                      onWithdrawalTaxRateChange={(val) =>
                        setConfig((prev) => ({
                          ...prev,
                          withdrawalTaxRate: val,
                        }))
                      }
                    />
                  </div>
                )}

                {/* RE-specific fields */}
                {category === "RE" && (
                  <>
                    {/* Primary Residence Toggle */}
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        id="isPrimaryResidence"
                        checked={config.isPrimaryResidence}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            isPrimaryResidence: e.target.checked,
                            monthlyRentalIncome: e.target.checked
                              ? "0"
                              : config.monthlyRentalIncome,
                          })
                        }
                        className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-600"
                      />
                      <label
                        htmlFor="isPrimaryResidence"
                        className="ml-2 text-sm text-gray-700"
                      >
                        {"Primary Residence"}
                      </label>
                    </div>

                    {/* Rental Income & Management Fees (hidden for primary residence) */}
                    {!config.isPrimaryResidence && (
                      <>
                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              {"Monthly Rental"}
                            </label>
                            <MathInput
                              value={config.monthlyRentalIncome}
                              onChange={(val) =>
                                setConfig({
                                  ...config,
                                  monthlyRentalIncome: amountOrBlank(val),
                                })
                              }
                              placeholder="e.g. 2k, 500*4"
                              className={ASSET_FORM_INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              {"Currency"}
                            </label>
                            <select
                              value={config.rentalCurrency}
                              onChange={(e) =>
                                setConfig({
                                  ...config,
                                  rentalCurrency: e.target.value,
                                })
                              }
                              className={ASSET_FORM_INPUT_CLASS}
                            >
                              {currencies.map((ccy) => (
                                <option key={ccy.value} value={ccy.value}>
                                  {ccy.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="tax-country"
                              className="block text-sm font-medium text-gray-700 mb-1"
                            >
                              {"Tax Country"}
                            </label>
                            <CountrySelect
                              id="tax-country"
                              value={taxCountry}
                              onChange={(code) =>
                                setConfig({ ...config, countryCode: code })
                              }
                              placeholder={null}
                              withCode
                            />
                          </div>
                        </div>

                        {/* Management Fee */}
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              {"Mgmt Fee (Fixed)"}
                            </label>
                            <MathInput
                              value={config.monthlyManagementFee}
                              onChange={(val) =>
                                setConfig({
                                  ...config,
                                  monthlyManagementFee: amountOrBlank(val),
                                })
                              }
                              placeholder="e.g. 200, 2.5k/12"
                              className={ASSET_FORM_INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              {"Mgmt Fee (%)"}
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              value={config.managementFeePercent}
                              onChange={(e) =>
                                setConfig({
                                  ...config,
                                  managementFeePercent: e.target.value,
                                })
                              }
                              className={ASSET_FORM_INPUT_CLASS}
                            />
                          </div>
                        </div>

                        {/* Property Expenses */}
                        <div className="border-t pt-4 mt-4">
                          <h4 className="text-sm font-medium text-gray-700 mb-3">
                            {"Property Expenses"}
                          </h4>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">
                                {"Body Corp (Monthly)"}
                              </label>
                              <MathInput
                                value={config.monthlyBodyCorporateFee}
                                onChange={(val) =>
                                  setConfig({
                                    ...config,
                                    monthlyBodyCorporateFee: amountOrBlank(val),
                                  })
                                }
                                placeholder="e.g. 300, 3.6k/12"
                                className={ASSET_FORM_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">
                                {"Property Tax (Annual)"}
                              </label>
                              <MathInput
                                value={config.annualPropertyTax}
                                onChange={(val) =>
                                  setConfig({
                                    ...config,
                                    annualPropertyTax: amountOrBlank(val),
                                  })
                                }
                                placeholder="e.g. 5k, 400*12"
                                className={ASSET_FORM_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">
                                {"Insurance (Annual)"}
                              </label>
                              <MathInput
                                value={config.annualInsurance}
                                onChange={(val) =>
                                  setConfig({
                                    ...config,
                                    annualInsurance: amountOrBlank(val),
                                  })
                                }
                                placeholder="e.g. 2k, 180*12"
                                className={ASSET_FORM_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">
                                {"Other (Monthly)"}
                              </label>
                              <MathInput
                                value={config.monthlyOtherExpenses}
                                onChange={(val) =>
                                  setConfig({
                                    ...config,
                                    monthlyOtherExpenses: amountOrBlank(val),
                                  })
                                }
                                placeholder="e.g. 100, 50+75"
                                className={ASSET_FORM_INPUT_CLASS}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Income Tax Toggle */}
                        <div className="flex items-center mt-4">
                          <input
                            type="checkbox"
                            id="deductIncomeTax"
                            checked={config.deductIncomeTax}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                deductIncomeTax: e.target.checked,
                              })
                            }
                            className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-600"
                          />
                          <label
                            htmlFor="deductIncomeTax"
                            className="ml-2 text-sm text-gray-700"
                          >
                            {"Deduct Income Tax"}
                            {countryTaxRates[taxCountry] ? (
                              <span className="text-gray-500 ml-1">
                                (
                                {(countryTaxRates[taxCountry] * 100).toFixed(0)}
                                % for {taxCountry})
                              </span>
                            ) : (
                              <span className="text-orange-700 ml-1">
                                (no rate configured for {taxCountry})
                              </span>
                            )}
                          </label>
                        </div>

                        {/* Net Income Display */}
                        {(() => {
                          const rental =
                            parseFloat(config.monthlyRentalIncome) || 0
                          const fixedFee =
                            parseFloat(config.monthlyManagementFee) || 0
                          const percentFee =
                            rental *
                            ((parseFloat(config.managementFeePercent) || 0) /
                              100)
                          const effectiveMgmtFee = Math.max(
                            fixedFee,
                            percentFee,
                          )
                          const bodyCorp =
                            parseFloat(config.monthlyBodyCorporateFee) || 0
                          const monthlyPropertyTax =
                            (parseFloat(config.annualPropertyTax) || 0) / 12
                          const monthlyInsurance =
                            (parseFloat(config.annualInsurance) || 0) / 12
                          const otherExpenses =
                            parseFloat(config.monthlyOtherExpenses) || 0
                          const totalExpenses =
                            effectiveMgmtFee +
                            bodyCorp +
                            monthlyPropertyTax +
                            monthlyInsurance +
                            otherExpenses
                          // Taxable income (cannot be negative)
                          const taxableIncome = Math.max(
                            0,
                            rental - totalExpenses,
                          )
                          // Income tax (only if deductIncomeTax is checked, uses country-based rate)
                          const taxRate = countryTaxRates[taxCountry] || 0
                          const incomeTax = config.deductIncomeTax
                            ? taxableIncome * taxRate
                            : 0
                          // Net after tax
                          const netIncome = taxableIncome - incomeTax
                          return (
                            <div className="bg-gray-50 rounded-md p-3 text-sm mt-4">
                              <div className="flex justify-between text-gray-600">
                                <span>{"Net Monthly"}:</span>
                                <span
                                  className={`font-medium ${netIncome >= 0 ? "text-green-700" : "text-red-600"}`}
                                >
                                  {config.rentalCurrency}{" "}
                                  {netIncome.toLocaleString(undefined, {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                              </div>
                              {totalExpenses > 0 && (
                                <div className="flex justify-between text-gray-500 text-xs mt-1">
                                  <span>
                                    {"Expenses"}:{" "}
                                    {totalExpenses.toLocaleString(undefined, {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>
                              )}
                              {config.deductIncomeTax && incomeTax > 0 && (
                                <div className="flex justify-between text-gray-500 text-xs mt-1">
                                  <span>
                                    {"Income Tax"} ({taxCountry}{" "}
                                    {(taxRate * 100).toFixed(0)}%):{" "}
                                    {incomeTax.toLocaleString(undefined, {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>
                              )}
                            </div>
                          )
                        })()}
                      </>
                    )}
                  </>
                )}

                {/* Liquidation Priority */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {"Liquidation Priority"}
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={config.liquidationPriority}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        liquidationPriority: e.target.value,
                      })
                    }
                    className={ASSET_FORM_INPUT_CLASS}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {"Lower number = sold first during retirement"}
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Projections Tab (POLICY only) */}
        {activeTab === "projections" && showProjectionsTab && (
          <div className="space-y-4">
            {/* Lump-sum summary card — shown when the policy pays out as a
                lump (vs. monthly annuity like CPF Life). Mirrors backend
                /api/projection/lump-sum already fetched above. */}
            {config.lumpSum && config.payoutAge && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-green-700 font-medium">
                    <i className="fas fa-calculator mr-2"></i>
                    {"Projected Payout at Independence"}
                  </label>
                  {planData && (
                    <span className="text-green-700 text-xs">
                      Based on your profile (age {planData.currentAge})
                    </span>
                  )}
                </div>
                {!planData ? (
                  <p className="text-green-700 text-xs">
                    <i className="fas fa-info-circle mr-1"></i>
                    {"Set yearOfBirth in your Profile to see projected payout."}
                  </p>
                ) : projectionLoading ? (
                  <div className="flex items-center justify-center py-2">
                    <Spinner className="mr-2 text-green-700" />
                    <span className="text-green-700 text-sm">
                      {"Loading..."}
                    </span>
                  </div>
                ) : lumpSumProjection ? (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-green-700">
                        {`At age ${config.payoutAge}:`}
                      </span>
                      <span className="text-green-800 font-bold text-lg">
                        $
                        {lumpSumProjection.projectedPayout.toLocaleString(
                          undefined,
                          {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 0,
                          },
                        )}
                      </span>
                    </div>
                    <div className="text-xs text-green-700 space-y-1">
                      <div className="flex justify-between">
                        <span>{"Years to maturity:"}</span>
                        <span>{lumpSumProjection.yearsToMaturity}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{"Total contributions:"}</span>
                        <span>
                          $
                          {lumpSumProjection.totalContributions.toLocaleString(
                            undefined,
                            {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 0,
                            },
                          )}
                        </span>
                      </div>
                      {lumpSumProjection.interestEarned > 0 && (
                        <div className="flex justify-between">
                          <span>{"Interest earned:"}</span>
                          <span>
                            $
                            {lumpSumProjection.interestEarned.toLocaleString(
                              undefined,
                              {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 0,
                              },
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : projectionError ? (
                  <p className="text-red-600 text-xs">
                    <i className="fas fa-exclamation-triangle mr-1"></i>
                    {`Projection failed: ${projectionError}. Adjust the contribution or return rate and the projection will retry.`}
                  </p>
                ) : (
                  <p className="text-green-700 text-xs">
                    {parseFloat(config.monthlyContribution || "0") <= 0
                      ? `Enter ${config.contributionFrequency === "ANNUAL" ? "annual" : "monthly"} contribution on the Planning tab to see projected payout.`
                      : "Adjusting projection inputs on the Planning tab will refresh this view automatically."}
                  </p>
                )}
              </div>
            )}
            {planData?.currentAge && config.payoutAge ? (
              <PensionProjectionPanel
                policyType={config.policyType}
                cpfLifePlan={config.cpfLifePlan}
                payoutAge={parseInt(config.payoutAge) || undefined}
                expectedReturnRate={
                  parseFloat(config.expectedReturnRate) / 100 || undefined
                }
                monthlyContribution={(() => {
                  // ANNUAL-frequency assets store the per-year figure; the
                  // projection endpoint takes monthly, so divide by 12.
                  // Matches the same conversion in the lump-sum projection
                  // fetch in this dialog.
                  const raw = parseFloat(config.monthlyContribution) || 0
                  if (!raw) return undefined
                  return config.contributionFrequency === "ANNUAL"
                    ? raw / 12
                    : raw
                })()}
                subAccounts={projectionSubAccounts}
                currency={currency}
                currentAge={planData.currentAge}
              />
            ) : (
              <p className="text-sm text-gray-500">
                {
                  "Set Payout Age + ensure your Profile yearOfBirth is set to view projections."
                }
              </p>
            )}
          </div>
        )}

        {error && <Alert className="mt-4">{error}</Alert>}

        {submitSuccess && (
          <Alert variant="success" className="p-4 mt-4 text-center">
            <i className="fas fa-check-circle text-green-700 text-2xl mb-2"></i>
            <p className="text-green-700 font-medium">{"Saved"}</p>
          </Alert>
        )}

        <div className="flex justify-end space-x-2 mt-6">
          <button
            type="button"
            className="bg-gray-300 text-gray-700 px-4 py-2 rounded hover:bg-gray-400 transition-colors"
            onClick={requestClose}
          >
            {"Cancel"}
          </button>
          {!submitSuccess && (
            <button
              type="button"
              className={`px-4 py-2 rounded transition-colors text-white ${
                isSubmitting
                  ? "bg-gray-400 cursor-not-allowed"
                  : "bg-indigo-500 hover:bg-indigo-600"
              }`}
              onClick={handleSave}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <span className="flex items-center">
                  <Spinner className="mr-2" />
                  {"Saving..."}
                </span>
              ) : (
                "Save"
              )}
            </button>
          )}
        </div>
      </div>
      {discardPrompt}
    </div>
  )
}

export default EditAccountDialog
