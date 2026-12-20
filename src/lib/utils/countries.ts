/**
 * Countries by ISO 3166-1 alpha-2 code. A stored code is named in English by
 * the runtime's `Intl.DisplayNames`; the list a picker offers is svc-data's.
 */
import type { CountryOption } from "types/beancounter"

const names = new Intl.DisplayNames(["en"], {
  type: "region",
  fallback: "code",
})

/** The English name of the country [code], or the code when it has none. */
export const countryName = (code: string): string => {
  try {
    return names.of(code) ?? code
  } catch {
    return code
  }
}

/** Heads the user's own country in a picker. */
const YOUR_COUNTRY = "Your country"

/** One heading of a country picker and the countries under it. */
export interface CountryGroup {
  label: string
  countries: CountryOption[]
}

/**
 * A picker's headings: the user's own country, then one per run of
 * neighbours on the same continent. svc-data orders the list, so nothing is
 * sorted here; a continent that comes back later starts a new run.
 */
export function countryGroups(countries: CountryOption[]): CountryGroup[] {
  const groups: CountryGroup[] = []
  let run: CountryGroup | undefined
  for (const country of countries) {
    const label = country.own ? YOUR_COUNTRY : country.continent
    if (!run || run.label !== label) {
      run = { label, countries: [] }
      groups.push(run)
    }
    run.countries.push(country)
  }
  return groups
}
