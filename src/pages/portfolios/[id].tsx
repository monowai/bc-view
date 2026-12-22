import React, { useState, useMemo, useEffect } from "react"
import { Controller, SubmitHandler, useForm } from "react-hook-form"
import {
  BrokerWithAccounts,
  Currency,
  Portfolio,
  PortfolioInput,
  PortfolioRequest,
  PortfolioRequests,
} from "types/beancounter"
import {
  ccyKey,
  portfolioKey,
  portfoliosKey,
  simpleFetcher,
} from "@utils/api/fetchHelper"
import { activePortfoliosKey } from "@utils/api/client/portfolios"
import { useRouter } from "next/router"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import Link from "next/link"
import { rootLoader } from "@components/ui/PageLoader"
import { errorOut } from "@components/errors/ErrorOut"
import useSwr, { useSWRConfig } from "swr"
import { currencyOptions, toCurrency, toCurrencyOption } from "@lib/currency"
import ReactSelect from "react-select"
import { yupResolver } from "@hookform/resolvers/yup"
import { portfolioInputSchema } from "@lib/portfolio/schema"
import TrnDropZone from "@components/ui/DropZone"
import Alert from "@components/ui/Alert"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { brokersWithAccountsKey } from "@utils/api/client/brokers"
import { brokersOfferedForTrade } from "@utils/trns/tradeFormHelpers"
import { brokerLabel } from "@components/features/brokers/statementImport/BrokerageAccountPicker"

const SAVE_FEEDBACK_MS = 2500

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "success" }
  | { kind: "error"; message: string }

export default withPageAuthRequired(function Manage(): React.ReactElement {
  function toPortfolioRequest(portfolio: PortfolioInput): PortfolioRequest {
    return {
      code: portfolio.code,
      name: portfolio.name,
      currency: portfolio.currency.value,
      base: portfolio.base.value,
      active: portfolio.active,
      cashPortfolioId: portfolio.cashPortfolioId || undefined,
      // Always sent: null clears a saved default.
      defaultBrokerId: portfolio.defaultBrokerId || null,
    }
  }

  function toPortfolioRequests(portfolio: PortfolioInput): PortfolioRequests {
    return {
      data: [toPortfolioRequest(portfolio)],
    }
  }

  const router = useRouter()
  const { preferences } = useUserPreferences()
  const { mutate: globalMutate } = useSWRConfig()
  const [purgeTrn, setPurgeTrn] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" })

  // RHF's handleSubmit runs the yup resolver and only calls onSubmit
  // with the already-validated, cast value (schema transforms like
  // `.trim()` applied), so no second validateInput pass is needed.
  const onSubmit: SubmitHandler<PortfolioInput> = async (validated) => {
    setSaveState({ kind: "saving" })
    try {
      const post = router.query.id === "__NEW__"
      const response = await fetch(key, {
        method: post ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          post ? toPortfolioRequests(validated) : toPortfolioRequest(validated),
        ),
      })
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}))
        throw new Error(
          errBody?.message ||
            errBody?.error ||
            `Save failed (${response.status})`,
        )
      }
      const body = await response.json()
      const saved: Portfolio = post ? body.data[0] : body.data
      // Prime the detail cache directly from the response (svc-data
      // returns the canonical saved Portfolio), and revalidate both lists
      // since row ordering / aggregates may have shifted, and the trade form
      // reads its default brokerage from the active list. Note that
      // valuation fields are eventually-consistent: bc-position will
      // republish marketValue/irr via the bc-pos-mv stream shortly.
      await Promise.all([
        globalMutate(
          portfolioKey(saved.id),
          { data: saved },
          { revalidate: false },
        ),
        globalMutate(portfoliosKey),
        globalMutate(activePortfoliosKey),
      ])
      if (post) {
        await router.push(`/portfolios/${saved.id}`)
      } else {
        setSaveState({ kind: "success" })
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Save failed"
      console.error(`Portfolio save failed: ${message}`)
      setSaveState({ kind: "error", message })
    }
  }

  useEffect(() => {
    if (saveState.kind !== "success") return undefined
    const timer = setTimeout(
      () => setSaveState({ kind: "idle" }),
      SAVE_FEEDBACK_MS,
    )
    return () => clearTimeout(timer)
  }, [saveState.kind])
  const {
    formState: { errors },
    control,
    register,
    handleSubmit,
  } = useForm<PortfolioInput>({
    resolver: yupResolver(portfolioInputSchema),
    mode: "onChange",
  })
  const isNewPortfolio = router.query.id === "__NEW__"
  const key = portfolioKey(`${router.query.id}`)
  const defaultPortfolio = {
    data: {
      id: "",
      code: "",
      name: "",
      currency: { id: "USD", code: "USD", symbol: "$" },
      base: { id: "USD", code: "USD", symbol: "$" },
    },
  }
  const { data, error } = useSwr(
    isNewPortfolio ? null : key,
    simpleFetcher(key),
    isNewPortfolio ? { fallbackData: defaultPortfolio } : undefined,
  )
  const ccyResponse = useSwr(ccyKey, simpleFetcher(ccyKey))
  const portfoliosResponse = useSwr(portfoliosKey, simpleFetcher(portfoliosKey))
  const brokersResponse = useSwr(
    brokersWithAccountsKey,
    simpleFetcher(brokersWithAccountsKey),
  )

  // Get the default base currency - use user preference for new portfolios
  const defaultBaseCurrency = useMemo((): Currency | undefined => {
    if (!ccyResponse.data?.data) return undefined

    if (isNewPortfolio && preferences?.baseCurrencyCode) {
      const preferredCurrency = ccyResponse.data.data.find(
        (c: Currency) => c.code === preferences.baseCurrencyCode,
      )
      if (preferredCurrency) return preferredCurrency
    }

    return data?.data?.base
  }, [
    isNewPortfolio,
    preferences?.baseCurrencyCode,
    ccyResponse.data?.data,
    data?.data?.base,
  ])

  if (ccyResponse.error) {
    return errorOut("Error retrieving currency data", ccyResponse.error)
  }
  if (error) {
    return errorOut(`Error retrieving portfolio ${router.query.id}`, error)
  }
  if (!data || ccyResponse.isLoading) {
    return rootLoader("Loading...")
  }
  const portfolio: Portfolio = data.data
  const ccyOptions = currencyOptions(ccyResponse.data.data)
  const currencies = ccyResponse.data.data
  // Cash funding portfolio options — exclude self-funding to avoid loops.
  const cashPortfolioOptions: { value: string; label: string }[] = (
    portfoliosResponse.data?.data ?? []
  )
    .filter((p: Portfolio) => p.id !== portfolio.id)
    .map((p: Portfolio) => ({ value: p.id, label: `${p.code} — ${p.name}` }))
  const cashPortfoliosLoading = portfoliosResponse.isLoading
  const brokers: BrokerWithAccounts[] = brokersResponse.data?.data ?? []
  const brokersFailed = Boolean(brokersResponse.error)
  return (
    <div className="container mx-auto p-4">
      <form
        className="max-w-lg mx-auto bg-white p-6 rounded shadow-md"
        onSubmit={handleSubmit(onSubmit)}
      >
        {saveState.kind === "success" && (
          <Alert variant="success" className="mb-4">
            {"Portfolio saved."}
          </Alert>
        )}
        {saveState.kind === "error" && (
          <Alert variant="error" className="mb-4">
            {saveState.message}
          </Alert>
        )}
        <label className="block text-gray-700 text-sm font-bold mb-2">
          {"Code"}
        </label>
        <input
          {...register("code")}
          type="text"
          className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          autoFocus={true}
          placeholder={"Unique short identifier"}
          defaultValue={portfolio.code}
        />
        <div className="text-red-600 text-xs italic">
          {errors?.code?.message}
        </div>
        <label className="block text-gray-700 text-sm font-bold mb-2">
          {"Name"}
        </label>
        <input
          {...register("name", { required: true, maxLength: 100 })}
          className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          type="text"
          placeholder={"Descriptive name"}
          defaultValue={portfolio.name}
        />
        <div className="text-red-600 text-xs italic">
          {errors?.name?.message}
        </div>
        <label className="block text-gray-700 text-sm font-bold mb-2">
          {"Portfolio Reporting Currency"}
        </label>
        <Controller
          name="currency"
          control={control}
          defaultValue={toCurrencyOption(portfolio.currency)}
          rules={{ required: true }}
          render={({ field }) => (
            <ReactSelect
              {...field}
              defaultValue={toCurrencyOption(portfolio.currency)}
              options={ccyOptions}
              onChange={(event) => {
                if (event) {
                  field.onChange(toCurrency(event.value, currencies))
                }
              }}
            />
          )}
        />

        <label className="block text-gray-700 text-sm font-bold mb-2">
          {"Cost Currency"}
        </label>
        <Controller
          name="base"
          control={control}
          rules={{ required: true }}
          defaultValue={toCurrencyOption(defaultBaseCurrency || portfolio.base)}
          render={({ field }) => (
            <ReactSelect
              {...field}
              defaultValue={toCurrencyOption(
                defaultBaseCurrency || portfolio.base,
              )}
              options={ccyOptions}
              onChange={(event) => {
                if (event) {
                  field.onChange(toCurrency(event.value, currencies))
                }
              }}
            />
          )}
        />
        <label className="block text-gray-700 text-sm font-bold mb-2 mt-4">
          {"Cash Funding Portfolio"}
        </label>
        <Controller
          name="cashPortfolioId"
          control={control}
          defaultValue={portfolio.cashPortfolioId}
          render={({ field }) => {
            const current =
              cashPortfolioOptions.find((o) => o.value === field.value) ?? null
            return (
              <ReactSelect
                isClearable
                isLoading={cashPortfoliosLoading}
                isDisabled={cashPortfoliosLoading}
                placeholder={
                  cashPortfoliosLoading
                    ? "Loading portfolios…"
                    : "Use account default (none)"
                }
                options={cashPortfolioOptions}
                value={current}
                onChange={(event) => {
                  field.onChange(event?.value)
                }}
              />
            )
          }}
        />
        <p className="text-gray-500 text-xs mt-1">
          {
            "Cash-impacting trades in this portfolio will auto-emit a compensating transfer against the funding portfolio. Leave blank to use your account default."
          }
        </p>
        <label
          htmlFor="portfolio-default-broker"
          className="block text-gray-700 text-sm font-bold mb-2 mt-4"
        >
          {"Default brokerage"}
        </label>
        <Controller
          name="defaultBrokerId"
          control={control}
          defaultValue={portfolio.defaultBrokerId ?? ""}
          render={({ field }) => (
            <select
              id="portfolio-default-broker"
              name={field.name}
              ref={field.ref}
              value={field.value ?? ""}
              onBlur={field.onBlur}
              onChange={(event) => field.onChange(event.target.value)}
              disabled={brokersResponse.isLoading || brokersFailed}
              className="shadow border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            >
              <option value="">{"None"}</option>
              {field.value && !brokers.some((b) => b.id === field.value) && (
                <option value={field.value}>
                  {brokersResponse.isLoading
                    ? "Loading brokerage accounts…"
                    : "Unlisted brokerage account"}
                </option>
              )}
              {brokersOfferedForTrade(brokers, field.value ?? undefined).map(
                (broker) => (
                  <option key={broker.id} value={broker.id}>
                    {brokerLabel(broker)}
                  </option>
                ),
              )}
            </select>
          )}
        />
        <p className="text-gray-500 text-xs mt-1">
          {brokersFailed
            ? "Brokerage accounts could not be loaded. The saved default is kept."
            : "New trades and imports in this portfolio start at this brokerage account."}
        </p>
        <div className="mt-4">
          <label className="flex items-center cursor-pointer">
            <input
              {...register("active")}
              type="checkbox"
              className="form-checkbox h-5 w-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
              defaultChecked={
                isNewPortfolio ? true : portfolio.active !== false
              }
            />
            <span className="ml-2 text-gray-700 text-sm font-bold">
              {"Active"}
            </span>
          </label>
          <p className="text-gray-500 text-xs mt-1 ml-7">
            {"Inactive portfolios are hidden from lists and aggregations"}
          </p>
        </div>
        <div className="flex items-center justify-between mt-4">
          <button
            type="submit"
            disabled={saveState.kind === "saving"}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-bold py-2 px-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            {saveState.kind === "saving" ? "Saving…" : "Submit"}
          </button>
          <button
            type="button"
            className="bg-gray-500 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            onClick={() => {
              router.push("/portfolios").then()
            }}
          >
            {"Cancel"}
          </button>
          <Link
            href={`/holdings/${portfolio.code}`}
            className="bg-gray-500 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            {"Holdings"}
          </Link>
        </div>
      </form>
      <div className="max-w-lg mx-auto mt-6">
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 text-center">
          <p className="text-sm text-gray-500 mb-4">
            {"Import transactions from a CSV file to add holdings"}
          </p>
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 inline-block cursor-pointer hover:border-gray-400 transition-colors">
            <i className="fas fa-file-csv text-4xl text-gray-400 mb-2"></i>
            <TrnDropZone
              portfolio={portfolio}
              purge={purgeTrn}
              hideIcon={true}
            />
            <p className="text-sm text-gray-500 mt-2">
              {"Click or drop a CSV file here"}
            </p>
          </div>
          <label className="flex items-center justify-center mt-4">
            <input
              type="checkbox"
              className="form-checkbox"
              checked={purgeTrn}
              onChange={() => setPurgeTrn(!purgeTrn)}
            />
            <span className="ml-2 text-sm text-gray-600">
              {"Delete existing transactions"}
            </span>
          </label>
        </div>
      </div>
    </div>
  )
})
