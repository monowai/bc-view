import React, { useMemo, useState } from "react"
import useSwr from "swr"
import { Asset, BulkPriceResponse, StoredPrice } from "types/beancounter"
import MathInput from "@components/ui/MathInput"
import Alert from "@components/ui/Alert"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { todayIso } from "@lib/formatters"
import {
  bulkPricesUrl,
  getBulkPrices,
  writePrice,
} from "@utils/api/client/prices"
import { readServerMessage } from "@utils/api/client/request"

interface MutualFundPriceTableProps {
  funds: Asset[]
  onEdit: (asset: Asset) => void
  onDelete: (asset: Asset) => void
}

interface PriceEdit {
  price: number | ""
  date: string
}

const NONE = "—"

// Fund unit prices carry more places than money; show what was entered.
const PRICE_DISPLAY_DECIMALS = 6

const formatPrice = (close: number): string =>
  close.toLocaleString(undefined, {
    maximumFractionDigits: PRICE_DISPLAY_DECIMALS,
  })

/** Each fund's latest stored price, keyed by asset id. */
async function fetchStoredPrices(
  assetIds: string[],
): Promise<Map<string, StoredPrice>> {
  const response = await getBulkPrices({
    dates: ["today"],
    assets: assetIds.map((assetId) => ({ assetId })),
  })
  if (!response.ok) throw new Error("Failed to load prices")
  const body: BulkPriceResponse = await response.json()
  // One date was asked for, so the response holds one list; svc-data always sends it.
  const [prices] = Object.values(body.data)
  if (!prices) throw new Error("Prices reply had no date")
  return new Map(prices.map((p) => [p.asset.id, p]))
}

/**
 * Private mutual funds with their current price and its date, and a new price and
 * date to enter per fund. One Save writes every fund given a new price.
 */
const MutualFundPriceTable: React.FC<MutualFundPriceTableProps> = ({
  funds,
  onEdit,
  onDelete,
}) => {
  const assetIds = funds.map((f) => f.id)
  const {
    data: stored,
    error: loadError,
    mutate,
  } = useSwr(assetIds.length ? [bulkPricesUrl, ...assetIds] : null, () =>
    fetchStoredPrices(assetIds),
  )
  const [edits, setEdits] = useState<Record<string, PriceEdit>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const sorted = useMemo(() => [...funds].sort(compareByName), [funds])

  const editOf = (assetId: string): PriceEdit =>
    edits[assetId] ?? { price: "", date: todayIso() }

  const changes = Object.entries(edits).filter(
    ([, e]) => e.price !== "" && e.price > 0,
  )

  const edit = (assetId: string, patch: Partial<PriceEdit>): void =>
    setEdits((prev) => ({
      ...prev,
      [assetId]: { ...editOf(assetId), ...patch },
    }))

  const handleSave = async (): Promise<void> => {
    setIsSaving(true)
    setSaveError(null)
    try {
      for (const [assetId, { price, date }] of changes) {
        const response = await writePrice({ assetId, date, closePrice: price })
        if (!response.ok) {
          const fund = funds.find((f) => f.id === assetId)?.name ?? assetId
          const reason = await readServerMessage(response)
          throw new Error(
            `Failed to save the price for ${fund}${reason ? `: ${reason}` : ""}`,
          )
        }
      }
      setEdits({})
      // Hand SWR the fresh read: a bare mutate() resolved to the cached prices.
      await mutate(fetchStoredPrices(assetIds), { revalidate: false })
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save prices")
    } finally {
      setIsSaving(false)
    }
  }

  if (funds.length === 0) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center text-gray-600">
        <p>{"No Mutual Fund assets yet."}</p>
        <p className="text-sm mt-2">{"Click Add Asset to create one."}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={changes.length === 0 || isSaving}
          className="px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
        >
          {isSaving
            ? "Saving..."
            : changes.length === 0
              ? "Save prices"
              : `Save prices (${changes.length})`}
        </button>
      </div>

      {(saveError || loadError) && (
        <Alert className="p-3">
          {saveError ?? "Could not load current prices"}
        </Alert>
      )}

      <div className="bg-white shadow rounded-lg overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50">
            <tr className="text-xs font-medium uppercase tracking-wider text-gray-500">
              <th className="px-4 py-3 text-left">{"Code"}</th>
              <th className="px-4 py-3 text-left">{"Name"}</th>
              <th className="px-4 py-3 text-left">{"Ccy"}</th>
              <th className="px-4 py-3 text-right">{"Current price"}</th>
              <th className="px-4 py-3 text-left">{"Price date"}</th>
              <th className="px-4 py-3 text-right">{"New price"}</th>
              <th className="px-4 py-3 text-left">{"Date"}</th>
              <th className="px-4 py-3 text-right">{"Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {sorted.map((fund) => {
              const current = stored?.get(fund.id)
              const { price, date } = editOf(fund.id)
              return (
                <tr key={fund.id}>
                  <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">
                    {fund.displayCode}
                  </td>
                  <td className="px-4 py-2 text-gray-700">{fund.name}</td>
                  <td className="px-4 py-2 text-gray-500">
                    {getAssetCurrency(fund) || NONE}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {current ? formatPrice(current.close) : NONE}
                  </td>
                  <td className="px-4 py-2 text-gray-500 whitespace-nowrap">
                    {current ? current.priceDate : NONE}
                  </td>
                  <td className="px-4 py-2">
                    <MathInput
                      aria-label={`New price for ${fund.name}`}
                      value={price}
                      onChange={(value) => edit(fund.id, { price: value })}
                      onClear={() => edit(fund.id, { price: "" })}
                      className="w-28 text-right border-gray-300 rounded-md shadow-sm px-2 py-1 border focus:ring-blue-500 focus:border-blue-500"
                      disabled={isSaving}
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="date"
                      aria-label={`Price date for ${fund.name}`}
                      value={date}
                      max={todayIso()}
                      onChange={(e) => edit(fund.id, { date: e.target.value })}
                      className="border-gray-300 rounded-md shadow-sm px-2 py-1 border focus:ring-blue-500 focus:border-blue-500"
                      disabled={isSaving}
                    />
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    <div className="flex justify-end gap-4 font-medium">
                      <button
                        onClick={() => onEdit(fund)}
                        className="text-indigo-600 hover:text-indigo-900"
                      >
                        <i className="fas fa-edit mr-1"></i>
                        {"Edit"}
                      </button>
                      <button
                        onClick={() => onDelete(fund)}
                        className="text-red-600 hover:text-red-900"
                      >
                        <i className="fas fa-trash mr-1"></i>
                        {"Delete"}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default MutualFundPriceTable
