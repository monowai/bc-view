import React from "react"
import type { TaxRate } from "types/beancounter"
import {
  CountriesUnavailable,
  CountryOptions,
} from "@components/features/countries/CountrySelect"
import { useCountries } from "@hooks/useCountries"
import { countryName } from "@lib/countries"

/**
 * The country of a tax rate to add: every country without a rate, by
 * continent, then those with one under "Update existing", named as svc-data
 * names them.
 */
export default function TaxRateCountrySelect({
  taxRates,
  value,
  onChange,
}: {
  taxRates: TaxRate[]
  value: string
  onChange: (code: string) => void
}): React.ReactElement {
  const { countries, error } = useCountries()
  const hasRate = (code: string): boolean =>
    taxRates.some((r) => r.countryCode === code)
  const nameOf = (code: string): string =>
    countries?.find((c) => c.code === code)?.name ?? countryName(code)
  return (
    <>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border-gray-300 rounded-md shadow-sm px-3 py-2 border focus:ring-blue-500 focus:border-blue-500"
      >
        <option value="">{"Select country..."}</option>
        <CountryOptions countries={countries} exclude={hasRate} withCode />
        {taxRates.length > 0 && (
          <optgroup label={"Update existing"}>
            {taxRates.map((rate) => (
              <option key={rate.countryCode} value={rate.countryCode}>
                {`${rate.countryCode} - ${nameOf(rate.countryCode)}`}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {error && <CountriesUnavailable />}
    </>
  )
}
