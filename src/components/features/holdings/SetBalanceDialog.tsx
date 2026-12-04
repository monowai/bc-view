import React, { useState, useEffect } from "react"
import { useDialogSubmit } from "@hooks/useDialogSubmit"
import {
  Asset,
  Portfolio,
  PrivateAssetConfig,
  SubAccount,
} from "types/beancounter"

const CATEGORY_LABELS: Record<string, string> = {
  PENSION: "Policies",
  ACCOUNT: "Bank Account",
  TRADE: "Trade Account",
  RE: "Real Estate",
  "MUTUAL FUND": "Mutual Fund",
  POLICY: "Policies",
}
import useSwr from "swr"
import { portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
import MathInput from "@components/ui/MathInput"
import DateInput from "@components/ui/DateInput"
import Dialog from "@components/ui/Dialog"
import SubAccountBalanceInputs from "@components/features/transactions/SubAccountBalanceInputs"
import { getAssetCurrency } from "@lib/assets/assetUtils"
import { todayIso } from "@lib/formatters"
import { getAssetConfig, getAssetPositions } from "@utils/api/client/assets"
import { createTrns } from "@utils/api/client/trns"

interface PortfoliosResponse {
  data: Portfolio[]
}

interface AssetPosition {
  portfolio: Portfolio
  balance: number
}

interface SetBalanceDialogProps {
  asset: Asset
  onClose: () => void
  onComplete: () => Promise<void>
}

export default function SetBalanceDialog({
  asset,
  onClose,
  onComplete,
}: SetBalanceDialogProps): React.ReactElement {
  const [date, setDate] = useState(todayIso())
  const [targetBalance, setTargetBalance] = useState<number>(0)
  const [currentBalance, setCurrentBalance] = useState<number>(0)
  const [selectedPortfolioId, setSelectedPortfolioId] = useState("")
  const {
    isSubmitting,
    submitError: error,
    handleSubmit,
  } = useDialogSubmit({
    fallbackError: "Failed to set balance",
  })
  const [isLoadingBalance, setIsLoadingBalance] = useState(true)

  // Sub-account state
  const [configSubAccounts, setConfigSubAccounts] = useState<SubAccount[]>([])
  const [subAccountBalances, setSubAccountBalances] = useState<
    Record<string, number>
  >({})

  // Fetch portfolios
  const { data: portfoliosData } = useSwr<PortfoliosResponse>(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )

  // Fetch asset config to check for sub-accounts
  useEffect(() => {
    const fetchConfig = async (): Promise<void> => {
      try {
        const response = await getAssetConfig(asset.id)
        if (response.ok) {
          const data: { data: PrivateAssetConfig } = await response.json()
          if (data.data?.subAccounts?.length) {
            setConfigSubAccounts(data.data.subAccounts)
            // Initialize sub-account balances from config
            const balances: Record<string, number> = {}
            data.data.subAccounts.forEach((sa) => {
              balances[sa.code] = sa.balance || 0
            })
            setSubAccountBalances(balances)
          }
        }
      } catch {
        // No config or not a POLICY asset — proceed without sub-accounts
      }
    }
    fetchConfig()
  }, [asset.id])

  const hasSubAccounts = configSubAccounts.length > 0

  // When sub-accounts change, update total target balance. Render-phase sync
  // (React's "store previous value" pattern) instead of an effect, to avoid
  // cascading renders.
  const [prevSubAccountState, setPrevSubAccountState] = useState({
    subAccountBalances,
    hasSubAccounts,
  })
  if (
    prevSubAccountState.subAccountBalances !== subAccountBalances ||
    prevSubAccountState.hasSubAccounts !== hasSubAccounts
  ) {
    setPrevSubAccountState({ subAccountBalances, hasSubAccounts })
    if (hasSubAccounts) {
      const total = Object.values(subAccountBalances).reduce(
        (sum, v) => sum + (v || 0),
        0,
      )
      setTargetBalance(total)
    }
  }

  // Check current balance
  useEffect(() => {
    const fetchBalance = async (): Promise<void> => {
      setIsLoadingBalance(true)
      try {
        const response = await getAssetPositions(asset.id)
        if (response.ok) {
          const data = await response.json()
          const positions: AssetPosition[] = data.data || []
          const totalBalance = positions.reduce(
            (sum, p) => sum + (p.balance || 0),
            0,
          )
          setCurrentBalance(totalBalance)
          if (!hasSubAccounts) {
            setTargetBalance(totalBalance)
          }
          // Auto-select first portfolio if asset is in one
          if (positions.length > 0 && positions[0].portfolio?.id) {
            setSelectedPortfolioId(positions[0].portfolio.id)
          }
        }
      } catch (err) {
        console.error("Failed to fetch balance:", err)
      } finally {
        setIsLoadingBalance(false)
      }
    }
    fetchBalance()
  }, [asset.id, hasSubAccounts])

  const balanceChanged = targetBalance !== currentBalance

  const handleSave = async (): Promise<void> => {
    if (!balanceChanged || !selectedPortfolioId) return
    await handleSubmit(async () => {
      const assetCurrency = getAssetCurrency(asset) || "USD"

      // Composite policies (CPF / ILP) ship a per-sub-account map; the
      // backend BalanceBehaviour overwrites the snapshot. Non-composite
      // policies just set the total.
      let subAccountsMap: Record<string, number> | undefined
      if (hasSubAccounts) {
        const filtered = Object.entries(subAccountBalances).filter(
          ([, v]) => v > 0,
        )
        if (filtered.length > 0) {
          subAccountsMap = Object.fromEntries(filtered)
        }
      }

      const trnData: Record<string, unknown> = {
        assetId: asset.id,
        trnType: "BALANCE",
        quantity: targetBalance,
        tradeAmount: targetBalance,
        tradeDate: date,
        tradeCurrency: assetCurrency,
        cashCurrency: assetCurrency,
        status: "SETTLED",
        comments: `Set ${asset.name || asset.displayCode} balance to ${assetCurrency} ${targetBalance.toLocaleString()}`,
      }

      if (subAccountsMap) {
        trnData.subAccounts = subAccountsMap
      }

      const response = await createTrns({
        portfolioId: selectedPortfolioId,
        data: [trnData],
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(
          errorData.message || errorData.detail || "Failed to set balance",
        )
      }

      await onComplete()
    })
  }

  return (
    <Dialog
      title={"Set Account Balance"}
      onClose={onClose}
      scrollable
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} label={"Cancel"} />
          <Dialog.SubmitButton
            onClick={handleSave}
            label={"Set Balance"}
            loadingLabel={"Saving..."}
            isSubmitting={isSubmitting}
            disabled={!balanceChanged || !selectedPortfolioId}
            variant="amber"
          />
        </>
      }
    >
      {/* Asset Info */}
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
        <div className="font-semibold text-lg">{asset.name}</div>
        <div className="text-sm text-gray-600">
          {asset.displayCode} -{" "}
          {CATEGORY_LABELS[asset.assetCategory?.id || ""] ||
            asset.assetCategory?.name}
        </div>
      </div>

      {/* Date */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          {"Transaction Date"}
        </label>
        <DateInput
          value={date}
          onChange={setDate}
          className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-amber-500 focus:border-amber-500"
        />
      </div>

      {/* Sub-account balances (for POLICY assets with sub-accounts) */}
      {hasSubAccounts ? (
        <div>
          <SubAccountBalanceInputs
            subAccounts={configSubAccounts}
            values={subAccountBalances}
            onChange={(code, value) =>
              setSubAccountBalances((prev) => ({ ...prev, [code]: value }))
            }
            currency={getAssetCurrency(asset)}
            total={targetBalance}
          />
          {!isLoadingBalance && (
            <div className="mt-2 text-sm">
              <span className="text-gray-500">{"Current Balance"}:</span>{" "}
              <span className="font-medium">
                {getAssetCurrency(asset)} {currentBalance.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {"Target Balance"} ({getAssetCurrency(asset) || "USD"})
          </label>
          <MathInput
            value={targetBalance}
            onChange={(value) => setTargetBalance(value)}
            // An emptied field is no change, not the last digit typed.
            onClear={() => setTargetBalance(currentBalance)}
            placeholder={"Enter the balance you want to set"}
            className="w-full border-gray-300 rounded-md shadow-sm px-4 py-3 text-lg border focus:ring-amber-500 focus:border-amber-500"
          />
          {!isLoadingBalance && (
            <div className="mt-2 text-sm">
              <span className="text-gray-500">{"Current Balance"}:</span>{" "}
              <span className="font-medium">
                {getAssetCurrency(asset)} {currentBalance.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Portfolio Selection */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          {"Portfolio"}
        </label>
        <select
          value={selectedPortfolioId}
          onChange={(e) => setSelectedPortfolioId(e.target.value)}
          className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-amber-500 focus:border-amber-500"
        >
          <option value="">{"Select portfolio for transaction"}</option>
          {portfoliosData?.data?.map((portfolio) => (
            <option key={portfolio.id} value={portfolio.id}>
              {portfolio.code} - {portfolio.name}
            </option>
          ))}
        </select>
      </div>

      {/* Snapshot Preview */}
      {balanceChanged && (
        <div className="rounded-lg p-3 text-sm bg-amber-50 border border-amber-200 text-amber-800">
          <div className="flex items-center">
            <i className="fas fa-piggy-bank mr-2"></i>
            <span className="font-medium">{"New snapshot"}:</span>
            <span className="ml-2">
              {getAssetCurrency(asset)} {targetBalance.toLocaleString()}
            </span>
          </div>
          <p className="text-xs text-amber-700 mt-1">
            {
              "Records a BALANCE trn — no cash impact, overwrites prior snapshot."
            }
          </p>
        </div>
      )}

      <Dialog.ErrorAlert message={error} />
    </Dialog>
  )
}
