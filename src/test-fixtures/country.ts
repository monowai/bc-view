import type { CountryOption, CountriesResponse } from "types/beancounter"

/** A country as svc-data's `/countries` sends one: by default not the user's own. */
export function makeCountry(
  overrides: Partial<CountryOption> = {},
): CountryOption {
  return {
    code: "SG",
    name: "Singapore",
    continent: "Asia",
    own: false,
    ...overrides,
  }
}

/**
 * svc-data's order for a user whose own country is Singapore: it first, then
 * the rest by continent and name, Singapore not repeated.
 */
export function makeCountries(): CountryOption[] {
  return [
    makeCountry({ own: true }),
    makeCountry({ code: "JP", name: "Japan" }),
    makeCountry({ code: "MY", name: "Malaysia" }),
    makeCountry({ code: "GB", name: "United Kingdom", continent: "Europe" }),
    makeCountry({
      code: "US",
      name: "United States",
      continent: "North America",
    }),
    makeCountry({ code: "AU", name: "Australia", continent: "Oceania" }),
    makeCountry({ code: "NZ", name: "New Zealand", continent: "Oceania" }),
  ]
}

/** svc-data `GET /countries`, in its `data` envelope. */
export function makeCountriesResponse(
  countries: CountryOption[] = makeCountries(),
): CountriesResponse {
  return { data: countries }
}
