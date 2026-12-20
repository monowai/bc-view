import useSwr from "swr"
import type { CountryOption } from "types/beancounter"
import { countriesKey, fetchCountries } from "@utils/api/client/countries"

export interface CountriesState {
  /** In svc-data's order; undefined until loaded. */
  countries: CountryOption[] | undefined
  /** The user's own country's code; empty when they have none, or until loaded. */
  ownCode: string
  error: Error | undefined
}

/** The countries every picker offers, read once under one key. */
export function useCountries(): CountriesState {
  const { data, error } = useSwr<CountryOption[], Error>(
    countriesKey,
    fetchCountries,
  )
  return {
    countries: data,
    ownCode: data?.find((c) => c.own)?.code ?? "",
    error,
  }
}
