import useSwr from "swr"
import type { AssetValuations } from "types/beancounter"
import { fetchValuations, valuationsKey } from "@utils/api/client/valuations"

export interface ValuationsState {
  /** Undefined until loaded, and when the load failed. */
  valuations: AssetValuations | undefined
  error: Error | undefined
  /** Stores the list a confirm returned, without reading it again. */
  store: (valuations: AssetValuations) => Promise<unknown>
}

/** svc-data's valuations, read under one key by every screen that shows them. */
export function useValuations(): ValuationsState {
  const { data, error, mutate } = useSwr<AssetValuations, Error>(
    valuationsKey,
    fetchValuations,
  )
  return {
    valuations: data,
    error,
    store: (valuations) => mutate(valuations, { revalidate: false }),
  }
}
