import useSwr from "swr"
import type { AssetValuations } from "types/beancounter"
import { fetchValuations, valuationsKey } from "@utils/api/client/valuations"

export interface ValuationsState {
  /** Undefined until loaded, and when the load failed. */
  valuations: AssetValuations | undefined
  error: Error | undefined
  /** Reads the list again, so each row takes the place svc-data gives it. */
  reread: () => Promise<unknown>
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
    reread: () => mutate(),
  }
}
