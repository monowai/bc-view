import useSWR, { mutate } from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  PrivateAssetConfig,
  PrivateAssetConfigRequest,
  PrivateAssetConfigResponse,
  PrivateAssetConfigsResponse,
} from "types/beancounter"
import {
  assetConfigsKey,
  deleteAssetConfig,
  saveAssetConfig,
} from "@utils/api/client/assets"

interface UsePrivateAssetConfigsResult {
  configs: PrivateAssetConfig[]
  assetNames: Record<string, string>
  isLoading: boolean
  error: Error | undefined
  saveConfig: (
    assetId: string,
    request: PrivateAssetConfigRequest,
  ) => Promise<PrivateAssetConfig | null>
  deleteConfig: (assetId: string) => Promise<void>
  getConfigForAsset: (assetId: string) => PrivateAssetConfig | undefined
  getTotalRentalByCurrency: () => Record<string, number>
  getConfigsByLiquidationOrder: () => PrivateAssetConfig[]
  isComposite: (config: PrivateAssetConfig) => boolean
  getCompositeConfigs: () => PrivateAssetConfig[]
  getCompositeTotal: (config: PrivateAssetConfig) => number
}

const API_URL = assetConfigsKey

/**
 * Hook to fetch and manage private asset configurations.
 *
 * These configs are stored at the asset level in svc-data,
 * not tied to specific retirement plans.
 *
 * @returns Asset configs, loading state, error, and mutation functions
 */
export function usePrivateAssetConfigs(): UsePrivateAssetConfigsResult {
  const { data, error, isLoading } = useSWR<PrivateAssetConfigsResponse>(
    API_URL,
    simpleFetcher(API_URL),
  )

  /**
   * Save (create or update) a private asset configuration.
   * Uses upsert semantics - if config exists, updates; otherwise creates.
   */
  const saveConfig = async (
    assetId: string,
    request: PrivateAssetConfigRequest,
  ): Promise<PrivateAssetConfig | null> => {
    const response = await saveAssetConfig(encodeURIComponent(assetId), request)

    if (!response.ok) {
      throw new Error("Failed to save asset config")
    }

    const result: PrivateAssetConfigResponse = await response.json()

    // Revalidate the configs list
    await mutate(API_URL)

    return result.data
  }

  /**
   * Delete a private asset configuration.
   */
  const deleteConfig = async (assetId: string): Promise<void> => {
    const response = await deleteAssetConfig(encodeURIComponent(assetId))

    if (!response.ok) {
      throw new Error("Failed to delete asset config")
    }

    // Revalidate the configs list
    await mutate(API_URL)
  }

  /**
   * Get config for a specific asset.
   * Returns undefined if not configured.
   */
  const getConfigForAsset = (
    assetId: string,
  ): PrivateAssetConfig | undefined => {
    return data?.data?.find((c) => c.assetId === assetId)
  }

  /**
   * Calculate total monthly gross rental income grouped by currency.
   * Excludes primary residences.
   */
  const getTotalRentalByCurrency = (): Record<string, number> => {
    if (!data?.data) return {}

    return data.data
      .filter((c) => !c.isPrimaryResidence)
      .reduce(
        (acc, c) => {
          const currency = c.rentalCurrency || "NZD"
          acc[currency] = (acc[currency] || 0) + c.monthlyRentalIncome
          return acc
        },
        {} as Record<string, number>,
      )
  }

  /**
   * Get configs sorted by liquidation priority (lowest first).
   */
  const getConfigsByLiquidationOrder = (): PrivateAssetConfig[] => {
    if (!data?.data) return []
    return [...data.data].sort(
      (a, b) => a.liquidationPriority - b.liquidationPriority,
    )
  }

  /**
   * Check if a config represents a composite policy asset (has sub-accounts).
   */
  const isComposite = (config: PrivateAssetConfig): boolean => {
    return (config.subAccounts?.length ?? 0) > 0
  }

  /**
   * Get all composite policy configs.
   */
  const getCompositeConfigs = (): PrivateAssetConfig[] => {
    if (!data?.data) return []
    return data.data.filter(isComposite)
  }

  /**
   * Get total balance across all sub-accounts of a composite config.
   */
  const getCompositeTotal = (config: PrivateAssetConfig): number => {
    if (!config.subAccounts) return 0
    return config.subAccounts.reduce((sum, sa) => sum + (sa.balance || 0), 0)
  }

  return {
    configs: data?.data || [],
    assetNames: data?.assetNames || {},
    isLoading,
    error,
    saveConfig,
    deleteConfig,
    getConfigForAsset,
    getTotalRentalByCurrency,
    getConfigsByLiquidationOrder,
    isComposite,
    getCompositeConfigs,
    getCompositeTotal,
  }
}
