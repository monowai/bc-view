import React, { useMemo, useEffect, useState } from "react"
import { Controller, SubmitHandler, useForm } from "react-hook-form"
import {
  Asset,
  AssetCategory,
  AssetRequest,
  CurrencyOption,
  PolicyType,
  SubAccountRequest,
  TaxTreatment,
} from "types/beancounter"
import { ccyKey, categoriesKey, simpleFetcher } from "@utils/api/fetchHelper"
import { useRouter } from "next/router"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import { rootLoader } from "@components/ui/PageLoader"
import Alert from "@components/ui/Alert"
import { errorOut } from "@components/errors/ErrorOut"
import useSwr from "swr"
import { currencyOptions } from "@lib/currency"
import ReactSelect from "react-select"
import { yupResolver } from "@hookform/resolvers/yup"
import { validateInput } from "@components/errors/validator"
import { accountInputSchema } from "@lib/account/schema"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import CompositeAssetEditor from "@components/features/assets/CompositeAssetEditor"
import { usePortfolios } from "@hooks/usePortfolios"
import { showPortfolioPicker, solePortfolio } from "@lib/user/zenMode"
import { buildCompositeBalanceTrn } from "@utils/trns/compositeBalanceTrn"
import PortfolioPickerDialog from "@components/features/portfolios/PortfolioPickerDialog"
import { todayIso } from "@lib/formatters"
import { createAssets, saveAssetConfig } from "@utils/api/client/assets"
import { ApiError, dataOrThrow } from "@utils/api/client/request"
import { createTrns } from "@utils/api/client/trns"
import { sectorsKey, setAssetSector } from "@utils/api/client/classifications"
import InstitutionSelect from "@components/features/accounts/InstitutionSelect"
import { isUserValued } from "@lib/assets/userValued"
import { formChanged } from "@lib/formChanged"
import { useDiscardPrompt } from "@hooks/useDiscardPrompt"

const NOT_CREATED = "The asset could not be created."

interface SectorInfo {
  code: string
  name: string
  standard: string
}

interface SectorOption {
  value: string
  label: string
}

// Categories that can be used for user-owned custom assets
const USER_ASSET_CATEGORIES = ["ACCOUNT", "RE", "MUTUAL FUND", "POLICY"]

interface CategoryOption {
  value: string
  label: string
}

interface AccountFormInput {
  code: string
  name: string
  currency: CurrencyOption
  category: CategoryOption
  sector?: SectorOption
}

export default withPageAuthRequired(
  function CreateAccount(): React.ReactElement {
    const router = useRouter()
    const { preferences, isLoading: prefsLoading } = useUserPreferences()
    const { portfolios } = usePortfolios()

    // When a composite policy (CPF) is created in master mode we can't pick the
    // target portfolio for the user — prompt with the shared picker. Zen-mode
    // users (sole portfolio) are auto-linked without a prompt. Holds the
    // already-built BALANCE trn so the picker only has to supply a portfolioId.
    const [pendingLink, setPendingLink] = useState<{
      assetName: string
      trnRow: NonNullable<ReturnType<typeof buildCompositeBalanceTrn>>
    } | null>(null)

    // Get category from query param (e.g., /assets/account?category=POLICY)
    const categoryFromQuery = router.query.category as string | undefined

    // Composite policy state (managed outside react-hook-form)
    const [policyType, setPolicyType] = useState<PolicyType | undefined>(
      undefined,
    )
    const [lockedUntilDate, setLockedUntilDate] = useState("")
    // The institution a bank account or fund is held with; empty for none.
    const [institutionId, setInstitutionId] = useState("")
    /** Why the asset was not created, until the next try. */
    const [refusal, setRefusal] = useState<string | null>(null)
    const [subAccounts, setSubAccounts] = useState<SubAccountRequest[]>([])
    const [cpfLifePlan, setCpfLifePlan] = useState<
      "STANDARD" | "BASIC" | "ESCALATING" | undefined
    >(undefined)
    const [cpfPayoutStartAge, setCpfPayoutStartAge] = useState<
      number | undefined
    >(undefined)
    const [taxTreatment, setTaxTreatment] = useState<TaxTreatment | undefined>(
      undefined,
    )
    const [employeeDeferralPercent, setEmployeeDeferralPercent] = useState<
      number | undefined
    >(undefined)
    const [employerMatchPercent, setEmployerMatchPercent] = useState<
      number | undefined
    >(undefined)
    const [employerMatchCapPercent, setEmployerMatchCapPercent] = useState<
      number | undefined
    >(undefined)
    const [withdrawalTaxRate, setWithdrawalTaxRate] = useState<
      number | undefined
    >(undefined)

    const {
      formState: { errors },
      control,
      register,
      getValues,
      watch,
      setValue,
    } = useForm<AccountFormInput>({
      resolver: yupResolver(accountInputSchema),
      mode: "onChange",
    })

    const ccyResponse = useSwr(ccyKey, simpleFetcher(ccyKey))
    const categoriesResponse = useSwr(
      categoriesKey,
      simpleFetcher(categoriesKey),
    )
    const sectorsResponse = useSwr<{ data: SectorInfo[] }>(
      sectorsKey,
      simpleFetcher(sectorsKey),
    )

    // Convert backend categories to select options, filtering to user asset types
    const categoryOptions = useMemo(() => {
      if (!categoriesResponse.data?.data) return []
      return categoriesResponse.data.data
        .filter((cat: AssetCategory) => USER_ASSET_CATEGORIES.includes(cat.id))
        .map((cat: AssetCategory) => ({
          value: cat.id,
          label: cat.name,
        }))
    }, [categoriesResponse.data?.data])

    // Convert sectors to select options
    const sectorOptions = useMemo(() => {
      if (!sectorsResponse.data?.data) return []
      return sectorsResponse.data.data.map((sector: SectorInfo) => ({
        value: sector.name,
        label: sector.name,
      }))
    }, [sectorsResponse.data?.data])

    // The user's reporting currency, preselected once both have loaded
    const defaultCurrency = useMemo(() => {
      if (!preferences?.reportingCurrencyCode || !ccyResponse.data?.data)
        return undefined
      return currencyOptions(ccyResponse.data.data).find(
        (c: CurrencyOption) => c.value === preferences.reportingCurrencyCode,
      )
    }, [preferences?.reportingCurrencyCode, ccyResponse.data?.data])
    useEffect(() => {
      if (defaultCurrency) setValue("currency", defaultCurrency)
    }, [defaultCurrency, setValue])

    // The category named in the query, preselected when it is one on offer
    const defaultCategory = useMemo(
      () =>
        categoryOptions.find(
          (c: CategoryOption) => c.value === categoryFromQuery,
        ),
      [categoryFromQuery, categoryOptions],
    )
    useEffect(() => {
      if (defaultCategory) setValue("category", defaultCategory)
    }, [defaultCategory, setValue])

    const goToAccounts = (): void => {
      router.push("/accounts").then()
    }

    // Cancel asks first once the form holds more than it opened with: the
    // preselected category and currency, and nothing else.
    const entered = watch()
    const { requestClose, prompt: discardPrompt } = useDiscardPrompt(
      // Both sides list every field in the same order; the opened side holds
      // each field's starting value.
      formChanged(
        {
          code: "",
          name: "",
          category: defaultCategory?.value,
          currency: defaultCurrency?.value,
          sector: undefined,
          institutionId: "",
          policyType: undefined,
          lockedUntilDate: "",
          subAccounts: [],
          cpfLifePlan: undefined,
          cpfPayoutStartAge: undefined,
          taxTreatment: undefined,
          employeeDeferralPercent: undefined,
          employerMatchPercent: undefined,
          employerMatchCapPercent: undefined,
          withdrawalTaxRate: undefined,
        },
        {
          code: entered.code ?? "",
          name: entered.name ?? "",
          category: entered.category?.value,
          currency: entered.currency?.value,
          sector: entered.sector?.value,
          institutionId,
          policyType,
          lockedUntilDate,
          subAccounts,
          cpfLifePlan,
          cpfPayoutStartAge,
          taxTreatment,
          employeeDeferralPercent,
          employerMatchPercent,
          employerMatchCapPercent,
          withdrawalTaxRate,
        },
      ),
      goToAccounts,
    )

    const postLink = async (
      portfolioId: string,
      trnRow: NonNullable<ReturnType<typeof buildCompositeBalanceTrn>>,
    ): Promise<void> => {
      try {
        await createTrns({ portfolioId, data: [trnRow] })
      } catch (err) {
        console.error("Failed to link asset to portfolio:", err)
      }
    }

    // Link a freshly-created composite policy (CPF) to a portfolio. Zen-mode
    // users with a sole portfolio are auto-linked; master-mode users are
    // prompted via PortfolioPickerDialog. Returns true when a prompt is now
    // pending (caller must not redirect yet).
    const linkAfterCreate = async (
      assetId: string,
      formData: AccountFormInput,
    ): Promise<boolean> => {
      const trnRow =
        formData.category.value === "POLICY" && policyType
          ? buildCompositeBalanceTrn({
              assetId,
              assetName: formData.name,
              currency: formData.currency.value,
              tradeDate: todayIso(),
              subAccounts,
            })
          : null

      if (!trnRow || portfolios.length === 0) return false

      if (!showPortfolioPicker(portfolios, preferences)) {
        const sole = solePortfolio(portfolios)
        if (sole) {
          await postLink(sole.id, trnRow)
          return false
        }
      }
      setPendingLink({ assetName: formData.name, trnRow })
      return true
    }

    const handleSubmit: SubmitHandler<AccountFormInput> = (formData) => {
      setRefusal(null)
      validateInput(accountInputSchema, formData)
        .then(() => {
          const assetRequest: AssetRequest = {
            data: {
              [formData.code]: {
                market: "PRIVATE",
                code: formData.code,
                name: formData.name,
                currency: formData.currency.value,
                category: formData.category.value,
                owner: "", // Backend will set this from the authenticated user
                ...(isUserValued(formData.category.value) &&
                  institutionId && { institutionId }),
              },
            },
          }

          createAssets(assetRequest)
            .then((response) =>
              dataOrThrow<Record<string, Asset>>(response, NOT_CREATED),
            )
            .then(async (made) => {
              const createdAsset = Object.values(made)[0]
              if (createdAsset) {
                // Set sector classification if provided
                if (formData.sector?.value) {
                  try {
                    await setAssetSector(createdAsset.id, formData.sector.value)
                  } catch (err) {
                    console.error("Failed to set sector classification:", err)
                  }
                }

                // Save payout config for POLICY category
                if (formData.category.value === "POLICY") {
                  try {
                    const configPayload: Record<string, unknown> = {
                      isPension: false,
                    }

                    if (policyType) {
                      configPayload.policyType = policyType
                      configPayload.lockedUntilDate = lockedUntilDate || null
                      configPayload.subAccounts = subAccounts
                      if (cpfLifePlan) {
                        configPayload.cpfLifePlan = cpfLifePlan
                      }
                      if (cpfPayoutStartAge != null) {
                        configPayload.cpfPayoutStartAge = cpfPayoutStartAge
                      }
                      if (taxTreatment) {
                        configPayload.taxTreatment = taxTreatment
                      }
                      if (employeeDeferralPercent != null) {
                        configPayload.employeeDeferralPercent =
                          employeeDeferralPercent
                      }
                      if (employerMatchPercent != null) {
                        configPayload.employerMatchPercent =
                          employerMatchPercent
                      }
                      if (employerMatchCapPercent != null) {
                        configPayload.employerMatchCapPercent =
                          employerMatchCapPercent
                      }
                      if (withdrawalTaxRate != null) {
                        configPayload.withdrawalTaxRate = withdrawalTaxRate
                      }
                    }

                    await saveAssetConfig(createdAsset.id, configPayload)
                  } catch (err) {
                    console.error("Failed to save asset config:", err)
                  }
                }

                const pending = await linkAfterCreate(createdAsset.id, formData)
                if (!pending) goToAccounts()
              }
            })
            .catch((err) => {
              console.error(`Error creating asset: ${err.message}`)
              setRefusal(err instanceof ApiError ? err.message : NOT_CREATED)
            })
        })
        .catch((e) => {
          console.error(`Validation error: ${e.message}`)
        })
    }

    if (
      ccyResponse.error ||
      categoriesResponse.error ||
      sectorsResponse.error
    ) {
      return errorOut(
        "Error creating asset",
        ccyResponse.error || categoriesResponse.error || sectorsResponse.error,
      )
    }
    if (
      prefsLoading ||
      ccyResponse.isLoading ||
      categoriesResponse.isLoading ||
      sectorsResponse.isLoading
    ) {
      return rootLoader("Loading...")
    }

    const ccyOptions = currencyOptions(ccyResponse.data.data)

    return (
      <div className="container mx-auto p-4">
        <h1 className="text-2xl font-bold mb-4">{"Add Asset"}</h1>
        <form className="max-w-lg mx-auto bg-white p-6 rounded shadow-md">
          <label className="block text-gray-700 text-sm font-bold mb-2">
            {"Asset Type"}
          </label>
          <Controller
            name="category"
            control={control}
            rules={{ required: true }}
            render={({ field }) => (
              <ReactSelect
                {...field}
                options={categoryOptions}
                placeholder={"Select the type of asset"}
              />
            )}
          />
          <div className="text-red-600 text-xs italic">
            {errors?.category?.message}
          </div>

          <label className="block text-gray-700 text-sm font-bold mb-2 mt-4">
            {"Asset Code"}
          </label>
          <input
            {...register("code")}
            type="text"
            className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            autoFocus={true}
            placeholder={"Unique identifier (e.g., SAVINGS, MY-HOUSE)"}
          />
          <div className="text-red-600 text-xs italic">
            {errors?.code?.message}
          </div>

          <label className="block text-gray-700 text-sm font-bold mb-2 mt-4">
            {"Asset Name"}
          </label>
          <input
            {...register("name")}
            className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            type="text"
            placeholder={
              "Descriptive name (e.g., My USD Savings, Main Residence)"
            }
          />
          <div className="text-red-600 text-xs italic">
            {errors?.name?.message}
          </div>

          <label className="block text-gray-700 text-sm font-bold mb-2 mt-4">
            {"Currency"}
          </label>
          <Controller
            name="currency"
            control={control}
            rules={{ required: true }}
            render={({ field }) => (
              <ReactSelect
                {...field}
                options={ccyOptions}
                placeholder={"Select a Currency"}
              />
            )}
          />

          {isUserValued(watch("category")?.value ?? "") && (
            <div className="mt-4">
              <InstitutionSelect
                value={institutionId}
                onChange={setInstitutionId}
              />
            </div>
          )}

          {/* Only show sector for MUTUAL FUND category */}
          {watch("category")?.value === "MUTUAL FUND" && (
            <>
              <label className="block text-gray-700 text-sm font-bold mb-2 mt-4">
                {"Sector"}
              </label>
              <Controller
                name="sector"
                control={control}
                render={({ field }) => (
                  <ReactSelect
                    {...field}
                    options={sectorOptions}
                    isClearable
                    placeholder={"Select sector (optional)"}
                  />
                )}
              />
            </>
          )}

          {/* Composite policy settings for POLICY category */}
          {watch("category")?.value === "POLICY" && (
            <div className="mt-6 p-4 rounded-lg border bg-blue-50 border-blue-200">
              <h3 className="font-medium text-gray-900 mb-4 flex items-center">
                <i className="fas fa-piggy-bank text-blue-600 mr-2"></i>
                {"Policy Settings"}
              </h3>

              <CompositeAssetEditor
                policyType={policyType}
                lockedUntilDate={lockedUntilDate}
                subAccounts={subAccounts}
                cpfLifePlan={cpfLifePlan}
                cpfPayoutStartAge={cpfPayoutStartAge}
                taxTreatment={taxTreatment}
                employeeDeferralPercent={employeeDeferralPercent}
                employerMatchPercent={employerMatchPercent}
                employerMatchCapPercent={employerMatchCapPercent}
                withdrawalTaxRate={withdrawalTaxRate}
                onPolicyTypeChange={setPolicyType}
                onLockedUntilDateChange={setLockedUntilDate}
                onSubAccountsChange={setSubAccounts}
                onCpfLifePlanChange={setCpfLifePlan}
                onCpfPayoutStartAgeChange={setCpfPayoutStartAge}
                onTaxTreatmentChange={setTaxTreatment}
                onEmployeeDeferralPercentChange={setEmployeeDeferralPercent}
                onEmployerMatchPercentChange={setEmployerMatchPercent}
                onEmployerMatchCapPercentChange={setEmployerMatchCapPercent}
                onWithdrawalTaxRateChange={setWithdrawalTaxRate}
              />

              <p className="text-xs text-gray-500 mt-4">
                <i className="fas fa-info-circle mr-1"></i>
                Payout settings (age, monthly amount, return rates) can be
                configured after creation via the edit dialog.
              </p>
            </div>
          )}

          {refusal && <Alert className="mt-6">{refusal}</Alert>}
          <div className="flex items-center justify-between mt-6">
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
              onClick={(e) => {
                e.preventDefault()
                handleSubmit(getValues() as AccountFormInput)
              }}
            >
              {"Submit"}
            </button>
            <button
              className="bg-gray-500 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
              onClick={(e) => {
                e.preventDefault()
                requestClose()
              }}
            >
              {"Cancel"}
            </button>
          </div>
        </form>

        {discardPrompt}

        {pendingLink && (
          <PortfolioPickerDialog
            title={`Add ${pendingLink.assetName} to a portfolio`}
            prompt="Which portfolio do you want to add this to?"
            portfolios={portfolios}
            onClose={() => {
              setPendingLink(null)
              goToAccounts()
            }}
            onSelect={(p) => {
              const { trnRow } = pendingLink
              setPendingLink(null)
              postLink(p.id, trnRow).finally(goToAccounts)
            }}
          />
        )}
      </div>
    )
  },
)
