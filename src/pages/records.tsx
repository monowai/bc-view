import React, { useState } from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import PayslipsTab from "@components/features/records/PayslipsTab"
import ExpensesTab from "@components/features/records/ExpensesTab"
import { usePayslips } from "@components/features/independence/usePayslips"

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
          <div
            role="tablist"
            aria-label={"Records"}
            className="flex border-b border-gray-200"
          >
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`records-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`records-panel-${tab.id}`}
                className={`-mb-px border-b-2 py-3 px-6 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:bg-independence-50 ${
                  activeTab === tab.id
                    ? "border-independence-600 text-independence-700"
                    : "border-transparent text-gray-500 hover:text-gray-900"
                }`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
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
