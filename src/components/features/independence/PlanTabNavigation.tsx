import React from "react"
import TabBar, { TabItem } from "@components/ui/TabBar"
import { TabId, TABS } from "./types"

interface PlanTabNavigationProps {
  /** Currently active section */
  activeTab: TabId
  /** Callback when the section is changed */
  onTabChange: (tabId: TabId) => void
  /** Whether the plan has assets loaded (some sections need them) */
  hasAssets: boolean
}

/** Sections that need assets before they can say anything true. */
const TABS_REQUIRING_ASSETS: TabId[] = ["path"]

/**
 * Section navigation for one stage of a plan.
 *
 * Two reading sections and a Set up destination, matching the shape of the
 * composite plan page — the reader crosses between the two surfaces
 * constantly, and until now each taught a different vocabulary for the same
 * ideas.
 */
export default function PlanTabNavigation({
  activeTab,
  onTabChange,
  hasAssets,
}: PlanTabNavigationProps): React.ReactElement {
  const active = TABS.find((t) => t.id === activeTab)
  const tabs: TabItem<TabId>[] = TABS.map((tab) => {
    const disabled = TABS_REQUIRING_ASSETS.includes(tab.id) && !hasAssets
    return {
      id: tab.id,
      label: tab.label,
      icon: tab.icon,
      disabled,
      title: disabled
        ? "Add some holdings and this will have something to chart"
        : undefined,
    }
  })

  return (
    <div className="mb-5">
      {/* Full width on a phone so three tabs share it; its own width above. */}
      <div className="sm:w-fit">
        <TabBar
          fill
          label="Plan sections"
          tabs={tabs}
          active={activeTab}
          onChange={onTabChange}
        />
      </div>
      {active && (
        <p className="mt-2 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {active.byline}
        </p>
      )}
    </div>
  )
}
