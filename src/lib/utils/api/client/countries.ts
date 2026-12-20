/**
 * Browser-side read of the countries a picker offers (`/api/countries`,
 * svc-data), in svc-data's order: the user's own first, then by continent.
 * `countriesKey` doubles as the SWR cache key, so every picker shares one read.
 */
import type { CountryOption } from "types/beancounter"
import { dataOrThrow } from "@utils/api/client/request"

export const countriesKey = "/api/countries"

export async function fetchCountries(): Promise<CountryOption[]> {
  return dataOrThrow(await fetch(countriesKey), "Failed to load countries")
}
