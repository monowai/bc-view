import React, { useState } from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import PayslipsTab from "@components/features/records/PayslipsTab"
import ExpensesTab from "@components/features/records/ExpensesTab"
import { usePayslips } from "@components/features/independence/usePayslips"
import TabBar from "@components/ui/TabBar"

const TABS = [
  { id: "payslips", label: "Payslips" },
  { id: "expenses", label: "Expenses" },
] as const

type Tab = (typeof TABS)[number]["id"]

/** Recorded payslips and monthly expense sheets, each open for amending. */
function RecordsPage(): React.ReactElement {
  const { payslips, isLoading, error } = usePayslips()
  const [chosenTab, setActiveTab] = useState<Tab | null>(null)
  // Someone with no payslips, a retiree say, only records spend: open there.
  const noPayslips = !isLoading && !error && payslips.length === 0
  const activeTab = chosenTab ?? (noPayslips ? "expenses" : "payslips")
  return (
    <div className="w-full py-4">
      <div className="max-w-5xl mx-auto px-4">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-independence-50 rounded-lg flex items-center justify-center">
            <i className="fas fa-folder-open text-independence-700"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {"Payslips & Expenses"}
            </h1>
            <p className="text-sm text-gray-500">
              {"What you have recorded. Amend an entry and your totals follow."}
            </p>
          </div>
        </div>

        <div className="bg-white shadow-sm border border-gray-200 rounded-lg">
          <div className="px-4 pt-4">
            <TabBar
              label="Records"
              idPrefix="records"
              tabs={TABS}
              active={activeTab}
              onChange={setActiveTab}
            />
          </div>
          <div
            role="tabpanel"
            id={`records-panel-${activeTab}`}
            aria-labelledby={`records-tab-${activeTab}`}
            className="p-4"
          >
            {activeTab === "payslips" ? <PayslipsTab /> : <ExpensesTab />}
          </div>
        </div>
      </div>
    </div>
  )
}

export default withPageAuthRequired(RecordsPage)
