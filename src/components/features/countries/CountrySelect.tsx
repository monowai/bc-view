import React from "react"
import type { CountryOption } from "types/beancounter"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import { useCountries } from "@hooks/useCountries"
import { countryGroups, countryName } from "@lib/countries"

/**
 * The options of a country picker, the only place they are drawn: the user's
 * own country first, then the rest under a heading per continent, in
 * svc-data's order. Each reads as its name, or "JP - Japan" [withCode].
 * [exclude] leaves countries out before they are grouped, so a heading with
 * nothing left under it is not drawn.
 */
export function CountryOptions({
  countries,
  exclude,
  withCode = false,
}: {
  countries: CountryOption[] | undefined
  exclude?: (code: string) => boolean
  withCode?: boolean
}): React.ReactElement {
  const offered = (countries ?? []).filter((c) => !exclude?.(c.code))
  return (
    <>
      {countryGroups(offered).map((group) => (
        // A continent can head two runs, so the first code keys the group.
        <optgroup key={group.countries[0].code} label={group.label}>
          {group.countries.map((country) => (
            <option key={country.code} value={country.code}>
              {withCode ? `${country.code} - ${country.name}` : country.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )
}

/** Shown under a picker whose list could not be read. */
export function CountriesUnavailable(): React.ReactElement {
  return (
    <p role="alert" className="text-xs text-red-600 mt-1">
      {"The countries could not be loaded. Reload the page to choose another."}
    </p>
  )
}

/**
 * Chooses a country from svc-data's list. The empty choice, [placeholder],
 * stands for none chosen; with no placeholder there is no empty choice. A
 * chosen country the list does not hold, or not yet, is still offered, so
 * the picker shows what is chosen.
 */
export default function CountrySelect({
  value,
  onChange,
  label,
  id,
  placeholder = "Choose a country",
  withCode = false,
  required = false,
  disabled = false,
  className = ASSET_FORM_INPUT_CLASS,
}: {
  value: string
  onChange: (code: string) => void
  /** Names it for a screen reader when no `<label>` points at [id]. */
  label?: string
  id?: string
  placeholder?: string | null
  withCode?: boolean
  required?: boolean
  disabled?: boolean
  className?: string
}): React.ReactElement {
  const { countries, error } = useCountries()
  const unlisted = value !== "" && !countries?.some((c) => c.code === value)
  const name = countryName(value)
  return (
    <>
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        required={required}
        className={className}
      >
        {placeholder !== null && <option value="">{placeholder}</option>}
        {unlisted && (
          <option value={value}>
            {withCode ? `${value} - ${name}` : name}
          </option>
        )}
        <CountryOptions countries={countries} withCode={withCode} />
      </select>
      {error && <CountriesUnavailable />}
    </>
  )
}
