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
    <div className="space-y-3">
      <div
        className={`grid grid-cols-2 items-end gap-3 ${
          wide ? "md:grid-cols-[minmax(0,1fr)_7rem_8rem_8rem]" : ""
        }`}
      >
        <div>
          <label htmlFor="settings-monthOfBirth" className={LABEL_CLS}>
            Birth month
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
            Birth year
          </label>
          {yearOfBirthInput}
        </div>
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
              Independence age
            </label>
            {targetIndependenceAgeInput}
          </div>
        )}
        <div>
          <label htmlFor="settings-lifeExpectancy" className={LABEL_CLS}>
            Life expectancy
          </label>
          {lifeExpectancyInput}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-gray-500">
        <span>Age {ageDisplay}</span>
        <label className="flex items-center gap-2 text-gray-700">
          <input
            id="settings-retired"
            type="checkbox"
            checked={retired}
            onChange={(e) => onRetiredChange(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-independence-700"
          />
          I&apos;m retired
        </label>
        {!retired &&
          targetIndependenceAge != null &&
          lifeExpectancy != null &&
          lifeExpectancy > targetIndependenceAge && (
            <span>
              {lifeExpectancy - targetIndependenceAge}-year horizon (
              {targetIndependenceAge} to {lifeExpectancy})
            </span>
          )}
      </div>
    </div>
  )
}
