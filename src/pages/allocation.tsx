import React, { useState, useMemo, useEffect } from "react"
import { useRouter } from "next/router"
import useSwr from "swr"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import { ccyKey, simpleFetcher } from "@utils/api/fetchHelper"
import { errorOut } from "@components/errors/ErrorOut"
import { rootLoader } from "@components/ui/PageLoader"
import Spinner from "@components/ui/Spinner"
import { Currency, HoldingContract } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  slicesTotal,
  transformToAllocationSlices,
  GroupingMode,
} from "@lib/allocation/aggregateHoldings"
import AllocationChart from "@components/features/allocation/AllocationChart"
import AllocationControls from "@components/features/allocation/AllocationControls"
import { useFxRate } from "@hooks/useFxRate"
import { convertAt } from "@lib/currency"
import { totalsViewOf } from "@lib/holdings/calculateHoldings"
import { aggregatedHoldingsCodesKey } from "@utils/api/client/holdings"

export default withPageAuthRequired(function Allocation(): React.ReactElement {
  const router = useRouter()

  // Get portfolio codes from URL query parameter
  const codes = router.query.codes as string | undefined
  const portfolioCodes = useMemo(() => (codes ? codes.split(",") : []), [codes])

  // Build the API URL with optional codes parameter
  const aggregatedHoldingsKey = aggregatedHoldingsCodesKey(codes)

  const [groupBy, setGroupBy] = useState<GroupingMode>("category")
  const [valueIn, setValueIn] = useState<ValueIn>(ValueIn.PORTFOLIO)

  // Currency display state (same pattern as portfolios)
  const [displayCurrency, setDisplayCurrency] = useState<Currency | null>(null)

  const { data, error, isLoading } = useSwr<{ data: HoldingContract }>(
    aggregatedHoldingsKey,
    simpleFetcher(aggregatedHoldingsKey),
  )

  // Shared SWR key with useCurrencies / usePortfolios — collapses to one
  // /api/currencies request across the tree.
  const { data: currenciesPayload } = useSwr<{ data: Currency[] }>(
    ccyKey,
    simpleFetcher(ccyKey),
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  )
  const currencies = currenciesPayload?.data ?? []

  // Set default display currency from portfolio's currency
  useEffect(() => {
    if (data?.data?.portfolio?.currency && !displayCurrency) {
      setDisplayCurrency(data.data.portfolio.currency)
    }
  }, [data, displayCurrency])

  // svc-position's total of this view, in the currency its values are in
  const total = data?.data?.totals[totalsViewOf(data.data, valueIn)]
  const baseCurrency = total?.currency ?? data?.data?.portfolio.currency

  const { rate: fxRate, isPending: ratePending } = useFxRate(
    baseCurrency?.code,
    displayCurrency?.code,
  )

  const allocationData = useMemo(() => {
    if (!data?.data) return []
    const slices = transformToAllocationSlices(data.data, groupBy, valueIn)
    // Apply FX rate to values
    return slices.map((slice) => ({
      ...slice,
      value: convertAt(slice.value, fxRate),
    }))
  }, [data, groupBy, valueIn, fxRate])

  const totalValue =
    total?.marketValue === undefined
      ? slicesTotal(allocationData)
      : convertAt(total.marketValue, fxRate)

  const currencySymbol = useMemo(() => {
    return displayCurrency?.symbol || "$"
  }, [displayCurrency])

  // Determine the subtitle based on selected portfolios
  const subtitle = useMemo(() => {
    if (portfolioCodes.length === 0) {
      return "Showing allocation across all portfolios"
    }
    if (portfolioCodes.length === 1) {
      return `Showing allocation for ${portfolioCodes[0]}`
    }
    return `Showing allocation for ${portfolioCodes.length} portfolios: ${codes}`
  }, [portfolioCodes, codes])

  if (error) {
    return errorOut("Failed to load allocation data", error)
  }

  if (isLoading) {
    return rootLoader("Loading...")
  }

  return (
    <div className="w-full py-4">
      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {"Asset Allocation"}
          </h1>
          <p className="text-sm text-gray-600 mt-1">{subtitle}</p>
        </div>
        {currencies.length > 0 && displayCurrency && (
          <select
            value={displayCurrency.code}
            onChange={(e) => {
              const selected = currencies.find((c) => c.code === e.target.value)
              if (selected) setDisplayCurrency(selected)
            }}
            className="border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            title={"Display Currency"}
          >
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol}
                {c.code}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="bg-white shadow-sm border border-gray-200 rounded-lg p-6">
        <AllocationControls
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          valueIn={valueIn}
          onValueInChange={setValueIn}
        />

        {ratePending ? (
          <div className="py-16 text-center">
            <Spinner label="Loading..." size="lg" />
          </div>
        ) : (
          <AllocationChart
            data={allocationData}
            totalValue={totalValue}
            currencySymbol={currencySymbol}
          />
        )}
      </div>
    </div>
  )
})
