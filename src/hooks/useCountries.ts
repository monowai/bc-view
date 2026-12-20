import useSWRImmutable from "swr/immutable"
import type { KeyedMutator } from "swr"
import type { CountryOption } from "types/beancounter"
import { countriesKey, fetchCountries } from "@utils/api/client/countries"

export interface CountriesState {
  /** In svc-data's order; undefined until loaded. */
  countries: CountryOption[] | undefined
  /** The user's own country's code; empty when they have none, or until loaded. */
  ownCode: string
  error: Error | undefined
  /** Reads the list again. */
  mutate: KeyedMutator<CountryOption[]>
}

/**
 * The countries every picker offers, read once under one key. The list only
 * changes when the user's country or base currency does, and the preferences
 * reload reads it again then, so it is not revalidated on focus or reconnect.
 */
export function useCountries(): CountriesState {
  const { data, error, mutate } = useSWRImmutable<CountryOption[], Error>(
    countriesKey,
    fetchCountries,
  )
  return {
    countries: data,
    ownCode: data?.find((c) => c.own)?.code ?? "",
    error,
    mutate,
  }
}
