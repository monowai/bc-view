import React, { useState } from "react"
import { useIndependenceSettings } from "@components/features/independence/useIndependenceSettings"
import { planningHorizon, planRetirementAge } from "@lib/independence/age"
import IndependenceSettingsModal from "./IndependenceSettingsModal"
import { MONTHS } from "./useIndependenceSettingsForm"

const currentYear = new Date().getFullYear()

/** "March 2024" from a yyyy-MM-dd date. */
function monthYear(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number)
  return `${MONTHS[month - 1] ?? ""} ${year}`.trim()
}

export default function IndependenceSettingsSummary(): React.ReactElement {
  const { settings, isLoading } = useIndependenceSettings()
  const [showModal, setShowModal] = useState(false)

  const yearOfBirth = settings?.yearOfBirth
  const currentAge = yearOfBirth ? currentYear - yearOfBirth : undefined
  const retiredOn = settings?.retiredOn ?? undefined
  const lifeExpectancy = settings?.lifeExpectancy
  // Horizon starts at the age the user retired, once they have.
  const horizonStartAge = planRetirementAge(settings)
  const horizonYears = planningHorizon(settings)
  const horizonText = ((): string => {
    if (horizonYears === undefined) {
      return "Set your target independence age and life expectancy to see your planning horizon."
    }
    return horizonYears > 0
      ? `Your planning horizon will be ${horizonYears} years (from age ${horizonStartAge} to ${lifeExpectancy}).`
      : `Your life expectancy is at or before your retirement age (${horizonStartAge}); edit your settings to set a planning horizon.`
  })()

  return (
    <>
      <div className="mb-6 space-y-3">
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-gray-700">
              Your Independence Settings
            </h3>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="text-sm text-independence-700 hover:text-independence-800 font-medium"
            >
              <i className="fas fa-edit mr-1"></i>
              Edit
            </button>
          </div>

          {isLoading ? (
            <p className="text-sm text-gray-500">Loading settings...</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-gray-500 mb-1">Year of Birth</p>
                <p className="text-sm font-medium text-gray-900">
                  {yearOfBirth ?? "Not set"}
                </p>
                {currentAge !== undefined && (
                  <p className="text-xs text-gray-500">
                    Currently {currentAge} years old
                  </p>
                )}
              </div>
              {retiredOn ? (
                <div>
                  <p className="text-xs text-gray-500 mb-1">Retirement</p>
                  <p className="text-sm font-medium text-gray-900">
                    Retired since {monthYear(retiredOn)}
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs text-gray-500 mb-1">
                    Target Independence Age
                  </p>
                  <p className="text-sm font-medium text-gray-900">
                    {settings?.targetIndependenceAge ?? "Not set"}
                  </p>
                </div>
              )}
              <div>
                <p className="text-xs text-gray-500 mb-1">Life Expectancy</p>
                <p className="text-sm font-medium text-gray-900">
                  {lifeExpectancy ?? "Not set"}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="bg-independence-50 border border-independence-200 rounded-lg p-4">
          <div className="flex">
            <i className="fas fa-info-circle text-independence-700 mt-0.5 mr-3"></i>
            <div className="text-sm text-independence-700">
              <p className="font-medium">Planning horizon</p>
              <p className="mt-1">
                {horizonText} These settings apply across all your independence
                plans.
              </p>
            </div>
          </div>
        </div>
      </div>

      <IndependenceSettingsModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
      />
    </>
  )
}
