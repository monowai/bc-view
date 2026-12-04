import React from "react"
import { INPUT_CLS } from "@lib/ui/formClasses"
import { MONTHS } from "@components/features/independence/useIndependenceSettingsForm"

const LABEL_CLS = "block text-sm font-medium text-gray-700 mb-1"

interface IndependenceSettingsFieldsProps {
  monthOfBirth: number | undefined
  onMonthOfBirthChange: (value: number | undefined) => void
  yearOfBirthInput: React.ReactNode
  ageDisplay: string
  targetIndependenceAgeInput: React.ReactNode
  lifeExpectancyInput: React.ReactNode
  targetIndependenceAge: number | undefined
  lifeExpectancy: number | undefined
  retired: boolean
  onRetiredChange: (value: boolean) => void
  retiredOn: string
  onRetiredOnChange: (value: string) => void
  /** Latest selectable retired-on date (today, yyyy-MM-dd). */
  maxRetiredOn: string
  /** Lay "you" and "your plan's ages" side by side on a wide surface. */
  wide?: boolean
}

/** Field layout of the settings form; each form supplies its numeric inputs. */
export default function IndependenceSettingsFields({
  monthOfBirth,
  onMonthOfBirthChange,
  yearOfBirthInput,
  ageDisplay,
  targetIndependenceAgeInput,
  lifeExpectancyInput,
  targetIndependenceAge,
  lifeExpectancy,
  retired,
  onRetiredChange,
  retiredOn,
  onRetiredOnChange,
  maxRetiredOn,
  wide = false,
}: IndependenceSettingsFieldsProps): React.ReactElement {
  return (
    <div
      className={
        wide
          ? "grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-3"
          : "space-y-4"
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-[1fr_8rem] items-end gap-3">
          <div>
            <label htmlFor="settings-monthOfBirth" className={LABEL_CLS}>
              Month of Birth
            </label>
            <select
              id="settings-monthOfBirth"
              value={monthOfBirth ?? ""}
              onChange={(e) =>
                onMonthOfBirthChange(
                  e.target.value ? Number(e.target.value) : undefined,
                )
              }
              className={INPUT_CLS}
            >
              <option value="">--</option>
              {MONTHS.map((name, i) => (
                <option key={i + 1} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="settings-yearOfBirth" className={LABEL_CLS}>
              Year of Birth
            </label>
            {yearOfBirthInput}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-gray-500">Currently {ageDisplay}</span>
          <label className="flex items-center gap-2 font-medium text-gray-700">
            <input
              id="settings-retired"
              type="checkbox"
              checked={retired}
              onChange={(e) => onRetiredChange(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-independence-700"
            />
            I&apos;m retired
          </label>
        </div>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-2 items-end gap-3">
          {retired ? (
            <div>
              <label htmlFor="settings-retiredOn" className={LABEL_CLS}>
                Retired on
              </label>
              <input
                id="settings-retiredOn"
                type="date"
                value={retiredOn}
                max={maxRetiredOn}
                onChange={(e) => onRetiredOnChange(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
          ) : (
            <div>
              <label
                htmlFor="settings-targetIndependenceAge"
                className={LABEL_CLS}
              >
                Target Independence Age
              </label>
              {targetIndependenceAgeInput}
            </div>
          )}
          <div>
            <label htmlFor="settings-lifeExpectancy" className={LABEL_CLS}>
              Life Expectancy
            </label>
            {lifeExpectancyInput}
          </div>
        </div>
      </div>
      <div
        className={wide ? "space-y-3 md:col-span-2 xl:col-span-1" : "space-y-4"}
      >
        <p className="text-sm text-gray-500">
          {retired
            ? "Your plan treats you as retired from this date; the dashboard shows withdrawals instead of savings."
            : "Your baseline age for projections. You can explore different ages using scenarios later."}
        </p>

        {!retired &&
          targetIndependenceAge != null &&
          lifeExpectancy != null && (
            <p className="flex items-center gap-2 rounded-lg border border-independence-200 bg-independence-50 px-3 py-2 text-sm text-independence-700">
              <i className="fas fa-info-circle" aria-hidden="true"></i>
              <span>
                Your planning horizon will be{" "}
                {lifeExpectancy - targetIndependenceAge} years (from age{" "}
                {targetIndependenceAge} to {lifeExpectancy}).
              </span>
            </p>
          )}
      </div>
    </div>
  )
}
