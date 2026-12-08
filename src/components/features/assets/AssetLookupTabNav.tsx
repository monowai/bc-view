import React from "react"
import TabBar, { TabItem } from "@components/ui/TabBar"

export type AssetLookupTabId = "portfolios" | "brokers" | "models"

const TABS: TabItem<AssetLookupTabId>[] = [
  { id: "portfolios", label: "Portfolios", icon: "fa-briefcase" },
  { id: "brokers", label: "Brokerage Accounts", icon: "fa-building-columns" },
  { id: "models", label: "Models", icon: "fa-sitemap" },
]

interface AssetLookupTabNavProps {
  activeTab: AssetLookupTabId
  onTabChange: (tabId: AssetLookupTabId) => void
}

/** Tab navigation for the asset lookup results screen. */
export default function AssetLookupTabNav({
  activeTab,
  onTabChange,
}: AssetLookupTabNavProps): React.ReactElement {
  return (
    <div className="mb-4">
      <TabBar
        tabs={TABS}
        active={activeTab}
        onChange={onTabChange}
        label="Asset lookup results"
        idPrefix="lookup"
      />
    </div>
  )
}
