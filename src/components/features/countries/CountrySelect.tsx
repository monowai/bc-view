import React from "react"
import type { CountryOption } from "types/beancounter"
import { ASSET_FORM_INPUT_CLASS } from "@components/features/assets/AssetDialogParts"
import { useCountries } from "@hooks/useCountries"
import { countryGroups } from "@lib/countries"

/** How a country reads in a picker: its name, or "JP - Japan". */
export type CountryFormat = "name" | "codeAndName"

const textOf = (country: CountryOption, format: CountryFormat): string =>
  format === "codeAndName" ? `${country.code} - ${country.name}` : country.name

/**
 * The options of a country picker, the only place they are drawn: the user's
 * own country first, then the rest under a heading per continent, in
 * svc-data's order. [exclude] leaves countries out before they are grouped,
 * so a heading with nothing left under it is not drawn.
 */
export function CountryOptions({
  countries,
  exclude,
  format = "name",
}: {
  countries: CountryOption[] | undefined
  exclude?: (code: string) => boolean
  format?: CountryFormat
}): React.ReactElement {
  const offered = (countries ?? []).filter((c) => !exclude?.(c.code))
  return (
    <>
      {countryGroups(offered).map((group) => (
        // A continent can head two runs, so the first code keys the group.
        <optgroup key={group.countries[0].code} label={group.label}>
          {group.countries.map((country) => (
            <option key={country.code} value={country.code}>
              {textOf(country, format)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )
}

/**
 * Chooses a country from svc-data's list; the empty choice, [placeholder],
 * stands for none chosen.
 */
export default function CountrySelect({
  value,
  onChange,
  label,
  id,
  placeholder = "Choose a country",
  exclude,
  format,
  required = false,
  disabled = false,
  className = ASSET_FORM_INPUT_CLASS,
}: {
  value: string
  onChange: (code: string) => void
  /** Names it for a screen reader when no `<label>` points at [id]. */
  label?: string
  id?: string
  placeholder?: string
  exclude?: (code: string) => boolean
  format?: CountryFormat
  required?: boolean
  disabled?: boolean
  className?: string
}): React.ReactElement {
  const { countries } = useCountries()
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      required={required}
      className={className}
    >
      <option value="">{placeholder}</option>
      <CountryOptions countries={countries} exclude={exclude} format={format} />
    </select>
  )
}
