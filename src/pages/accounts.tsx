import React, { useState, useCallback } from "react"
import Link from "next/link"
import { useRouter, type NextRouter } from "next/router"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import useSwr, { mutate } from "swr"
import { simpleFetcher, ccyKey, categoriesKey } from "@utils/api/fetchHelper"
import { rootLoader } from "@components/ui/PageLoader"
import { Asset, AssetCategory, AssetEdits } from "types/beancounter"
import { currencyOptions } from "@lib/currency"
import SetAccountBalancesDialog from "@components/features/accounts/SetAccountBalancesDialog"
import SetBalanceDialog from "@components/features/holdings/SetBalanceDialog"
import AccountActions from "@components/features/accounts/AccountActions"
import OverviewTab from "@components/features/accounts/OverviewTab"
import ManageInstitutions from "@components/features/accounts/ManageInstitutions"
import AssetTable from "@components/features/accounts/AssetTable"
import AllAssetsTable from "@components/features/accounts/AllAssetsTable"
import MutualFundPriceTable from "@components/features/accounts/MutualFundPriceTable"
import EditAccountDialog from "@components/features/accounts/EditAccountDialog"
import DeleteAccountDialog from "@components/features/accounts/DeleteAccountDialog"
import SetPriceDialog from "@components/features/assets/SetPriceDialog"
import CsvImportDialog from "@components/ui/CsvImportDialog"
import Alert from "@components/ui/Alert"
import TabBar, { TabItem } from "@components/ui/TabBar"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import {
  SectorInfo,
  SectorOption,
  CategoryOption,
  EditAccountData,
  DeleteAccountData,
  SetPriceData,
  SetBalancesData,
  SetBalanceData,
  TabType,
  USER_ASSET_CATEGORIES,
} from "@components/features/accounts/accountTypes"
import {
  assetsKey,
  deleteAsset,
  importAssets,
  updateAsset,
} from "@utils/api/client/assets"
import { sectorsKey, setAssetSector } from "@utils/api/client/classifications"
import { aggregatedHoldingsTodayKey } from "@utils/api/client/holdings"
import { refreshNetWorth } from "@lib/wealth/refreshNetWorth"
import { writePrice } from "@utils/api/client/prices"
import { valuationsKey } from "@utils/api/client/valuations"
import { valuationsMayChange } from "@lib/assets/userValued"
import { UPDATE_VALUES_PATH } from "@lib/assets/updateValuesPath"
import { INSTITUTIONS_TAB } from "@lib/assets/institutions"

const categoryLabels: Record<string, string> = {
  PENSION: "Policies",
  ACCOUNT: "Bank Account",
  TRADE: "Trade Account",
  RE: "Real Estate",
  "MUTUAL FUND": "Mutual Fund",
  POLICY: "Policies",
}

/**
 * Refreshes what a write can move: holdings and net worth always, and the asset list
 * when [assetsChanged]. Resolves once the asset list has reloaded.
 */
async function refreshAfterWrite(assetsChanged: boolean): Promise<void> {
  const assetList = assetsChanged ? mutate(assetsKey) : undefined
  mutate(aggregatedHoldingsTodayKey)
  refreshNetWorth()
  await assetList
}

/** The link's `?[name]=`, once the router is ready; undefined until then. */
const queryParam = (router: NextRouter, name: string): string | undefined =>
  router.isReady ? String(router.query[name] ?? "") : undefined

// New balances and prices move holdings and net worth, not the asset list.
const refreshHoldings = (): void => {
  void refreshAfterWrite(false)
}

function AccountsPage(): React.ReactElement {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<TabType>("overview")
  // The `?tab=` last opened, so a link opens its tab once the router is ready.
  const [openedLink, setOpenedLink] = useState("")
  // Unsaved changes on the open tab's table, and the tab asked for while it had some.
  const [dirtyCount, setDirtyCount] = useState(0)
  const [pendingTab, setPendingTab] = useState<TabType | null>(null)
  const {
    data: accountsData,
    error,
    isLoading,
  } = useSwr(assetsKey, simpleFetcher(assetsKey))
  const { data: ccyData, isLoading: ccyLoading } = useSwr(
    ccyKey,
    simpleFetcher(ccyKey),
  )
  const { data: categoriesData, isLoading: categoriesLoading } = useSwr(
    categoriesKey,
    simpleFetcher(categoriesKey),
  )
  const { data: sectorsData, isLoading: sectorsLoading } = useSwr<{
    data: SectorInfo[]
  }>(sectorsKey, simpleFetcher(sectorsKey))

  // Convert backend categories to select options, filtering to user asset types
  const categoryOptions: CategoryOption[] = categoriesData?.data
    ? categoriesData.data
        .filter((cat: AssetCategory) => USER_ASSET_CATEGORIES.includes(cat.id))
        .map((cat: AssetCategory) => ({
          value: cat.id,
          label: cat.name,
        }))
    : []

  // Convert sectors to select options
  const sectorOptions: SectorOption[] = sectorsData?.data
    ? sectorsData.data.map((sector: SectorInfo) => ({
        value: sector.name,
        label: sector.name,
      }))
    : []

  const [editData, setEditData] = useState<EditAccountData | undefined>(
    undefined,
  )
  const [deleteData, setDeleteData] = useState<DeleteAccountData | undefined>(
    undefined,
  )
  const [setPriceData, setSetPriceData] = useState<SetPriceData | undefined>(
    undefined,
  )
  const [setBalancesData, setSetBalancesData] = useState<
    SetBalancesData | undefined
  >(undefined)
  const [setBalanceData, setSetBalanceData] = useState<
    SetBalanceData | undefined
  >(undefined)
  const [showImportDialog, setShowImportDialog] = useState(false)

  const handleEdit = useCallback((asset: Asset) => {
    setEditData({ asset })
  }, [])

  const handleDelete = useCallback((asset: Asset) => {
    setDeleteData({ asset })
  }, [])

  const handleEditClose = useCallback(() => {
    setEditData(undefined)
  }, [])

  const handleDeleteClose = useCallback(() => {
    setDeleteData(undefined)
  }, [])

  const handleEditSave = useCallback(
    async (assetId: string, { sector, ...asset }: AssetEdits) => {
      const response = await updateAsset(assetId, {
        market: "PRIVATE",
        ...asset,
      })
      if (!response.ok) {
        const error = new Error("Failed to update asset")
        console.error("Error updating asset:", error)
        throw error
      }
      // Update sector classification if provided
      if (sector) {
        try {
          await setAssetSector(assetId, sector)
        } catch (err) {
          console.error("Failed to update sector classification:", err)
        }
      }
      // Its institution, whether it is in use, and a change of type all shape
      // what is due a value.
      if (
        valuationsMayChange(
          editData?.asset.assetCategory?.id,
          asset.category,
          asset.status,
        )
      )
        void mutate(valuationsKey)
      await refreshAfterWrite(true)
      setEditData(undefined)
    },
    [editData],
  )

  const handleDeleteConfirm = useCallback(async (assetId: string) => {
    const response = await deleteAsset(assetId)
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      const message =
        (errorData as Record<string, string>).error || "Failed to delete asset"
      const error = new Error(message)
      console.error("Error deleting asset:", message)
      throw error
    }
    await refreshAfterWrite(true)
    setDeleteData(undefined)
  }, [])

  const handleSetPrice = useCallback((asset: Asset) => {
    setSetPriceData({ asset })
  }, [])

  const handleSetPriceClose = useCallback(() => {
    setSetPriceData(undefined)
  }, [])

  const handleSetBalances = useCallback((asset: Asset) => {
    setSetBalancesData({ asset })
  }, [])

  const handleSetBalancesClose = useCallback(() => {
    setSetBalancesData(undefined)
  }, [])

  const handleSetBalancesComplete = useCallback(() => {
    setSetBalancesData(undefined)
  }, [])

  // POLICY asset balance handlers
  const handleSetBalance = useCallback((asset: Asset) => {
    setSetBalanceData({ asset })
  }, [])

  const handleSetBalanceClose = useCallback(() => {
    setSetBalanceData(undefined)
  }, [])

  const handleSetBalanceComplete = useCallback(async () => {
    await refreshAfterWrite(true)
    setSetBalanceData(undefined)
  }, [])

  const handleImportClick = useCallback(() => {
    setShowImportDialog(true)
  }, [])

  const handleImportClose = useCallback(() => {
    setShowImportDialog(false)
  }, [])

  const handleImportComplete = useCallback(async () => {
    await refreshAfterWrite(true)
    setShowImportDialog(false)
  }, [])

  const handleSetPriceSave = useCallback(
    async (assetId: string, date: string, price: string) => {
      const response = await writePrice({
        assetId,
        date,
        closePrice: parseFloat(price),
      })
      if (!response.ok) {
        const error = new Error("Failed to set price")
        console.error("Error setting price:", error)
        throw error
      }
      setSetPriceData(undefined)
    },
    [],
  )

  // Leaving a table with unsaved changes asks first; with none, the tab switches.
  const switchTab = (tab: TabType): void => {
    if (tab === activeTab) return
    if (dirtyCount > 0) setPendingTab(tab)
    else setActiveTab(tab)
  }

  const discardAndSwitch = (tab: TabType): void => {
    setDirtyCount(0)
    setPendingTab(null)
    setActiveTab(tab)
  }

  // Convert accounts data to array
  const accounts: Asset[] = accountsData?.data
    ? Object.values(accountsData.data as Record<string, Asset>)
    : []

  // Currency options
  const ccyOptions = ccyData?.data ? currencyOptions(ccyData.data) : []

  // Filter accounts based on active tab
  let filteredAccounts: Asset[]
  if (activeTab === "overview" || activeTab === INSTITUTIONS_TAB) {
    filteredAccounts = []
  } else if (activeTab === "all") {
    filteredAccounts = accounts
  } else {
    filteredAccounts = accounts.filter(
      (account) => account.assetCategory?.id === activeTab,
    )
  }

  const perCategory = new Map<string, number>()
  for (const a of accounts) {
    const id = a.assetCategory?.id
    if (id) perCategory.set(id, (perCategory.get(id) ?? 0) + 1)
  }
  const tabs: TabItem<TabType>[] = [
    { id: "overview", label: "Overview" },
    { id: "all", label: "All", count: accounts.length },
    ...categoryOptions.map((cat) => ({
      id: cat.value,
      label: cat.label,
      count: perCategory.get(cat.value) ?? 0,
    })),
    { id: INSTITUTIONS_TAB, label: "Institutions" },
  ]
  // A link opens one of these tabs once they are known; any other is ignored.
  const linkedTab = queryParam(router, "tab") ?? ""
  if (!categoriesLoading && linkedTab !== openedLink) {
    setOpenedLink(linkedTab)
    if (tabs.some((tab) => tab.id === linkedTab)) setActiveTab(linkedTab)
  }

  if (isLoading || ccyLoading || categoriesLoading || sectorsLoading) {
    return rootLoader("Loading...")
  }

  if (error) {
    return (
      <div className="p-4">
        <Alert className="p-4">{"Error loading custom assets"}</Alert>
      </div>
    )
  }

  return (
    <div className="p-4">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4">
        <h1 className="text-2xl font-semibold">{"Custom Assets"}</h1>
        <AccountActions
          onImportClick={handleImportClick}
          activeTab={activeTab}
        />
      </div>

      <div className="mb-6">
        <TabBar
          tabs={tabs}
          active={activeTab}
          onChange={switchTab}
          label="Custom asset categories"
        />
      </div>

      {/* Update values is for the assets, not the Institutions tab. */}
      {activeTab !== INSTITUTIONS_TAB && (
        <div className="flex flex-wrap justify-end gap-2 mb-3">
          <Link
            href={UPDATE_VALUES_PATH}
            className="px-4 py-2 rounded-md text-sm font-medium border border-gray-300 bg-white text-gray-900 hover:bg-gray-50"
          >
            <i className="fas fa-balance-scale mr-2"></i>
            {"Update values"}
          </Link>
        </div>
      )}

      {/* Tab Content */}
      {activeTab === "overview" ? (
        <OverviewTab
          accounts={accounts}
          categoryOptions={categoryOptions}
          onSelectCategory={switchTab}
        />
      ) : activeTab === INSTITUTIONS_TAB ? (
        <ManageInstitutions
          onDirtyChange={setDirtyCount}
          section={queryParam(router, "section")}
        />
      ) : activeTab === "all" ? (
        <AllAssetsTable
          assets={accounts}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onSetPrice={handleSetPrice}
          onSetBalances={handleSetBalances}
          onSetBalance={handleSetBalance}
          onSaved={refreshHoldings}
          onDirtyChange={setDirtyCount}
        />
      ) : activeTab === "MUTUAL FUND" ? (
        <MutualFundPriceTable
          funds={filteredAccounts}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onDirtyChange={setDirtyCount}
        />
      ) : (
        <AssetTable
          accounts={filteredAccounts}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onSetPrice={handleSetPrice}
          onSetBalances={handleSetBalances}
          onSetBalance={handleSetBalance}
          emptyMessage={`No ${categoryLabels[activeTab] || activeTab} assets yet.`}
        />
      )}

      {/* Edit Dialog */}
      {editData && (
        <EditAccountDialog
          asset={editData.asset}
          currencies={ccyOptions}
          categories={categoryOptions}
          sectors={sectorOptions}
          onClose={handleEditClose}
          onSave={handleEditSave}
        />
      )}

      {/* Delete Confirmation Dialog */}
      {deleteData && (
        <DeleteAccountDialog
          asset={deleteData.asset}
          onClose={handleDeleteClose}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {/* Set Price Dialog */}
      {setPriceData && (
        <SetPriceDialog
          asset={setPriceData.asset}
          onClose={handleSetPriceClose}
          onSave={handleSetPriceSave}
        />
      )}

      {/* Set Balances Dialog (for ACCOUNT category) */}
      {setBalancesData && (
        <SetAccountBalancesDialog
          asset={setBalancesData.asset}
          onClose={handleSetBalancesClose}
          onComplete={handleSetBalancesComplete}
        />
      )}

      {/* Set Balance Dialog (for POLICY/Retirement Fund category) */}
      {setBalanceData && (
        <SetBalanceDialog
          asset={setBalanceData.asset}
          onClose={handleSetBalanceClose}
          onComplete={handleSetBalanceComplete}
        />
      )}

      {pendingTab !== null && (
        <ConfirmDialog
          title={"Unsaved changes"}
          message={`Discard ${dirtyCount} unsaved change(s)?`}
          confirmLabel={"Discard"}
          cancelLabel={"Keep editing"}
          variant="red"
          onConfirm={() => discardAndSwitch(pendingTab)}
          onCancel={() => setPendingTab(null)}
        />
      )}

      {/* Import Dialog */}
      {showImportDialog && (
        <CsvImportDialog
          title="Import Assets"
          description="Import assets from a CSV file. The file should have columns: Code, Name, Category, Currency."
          importCsv={importAssets}
          noun="asset"
          onClose={handleImportClose}
          onComplete={handleImportComplete}
        />
      )}
    </div>
  )
}

export default withPageAuthRequired(AccountsPage)
