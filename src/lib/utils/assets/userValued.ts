/**
 * The assets whose value the user keeps current by hand: bank accounts and
 * private mutual funds. They are held with an institution, listed on Update
 * values, and can be marked as no longer in use to leave that list.
 */
import type { Asset } from "types/beancounter"
import { ACCOUNT_CATEGORY, MUTUAL_FUND_CATEGORY } from "@lib/assets/assetUtils"

const USER_VALUED: readonly string[] = [ACCOUNT_CATEGORY, MUTUAL_FUND_CATEGORY]

export const isUserValued = (category: string): boolean =>
  USER_VALUED.includes(category)

/**
 * The `skipValuation` to send when an asset is saved: what was ticked, for a
 * category the user values. Undefined, which svc-data reads as "leave it as it
 * is", for any other.
 */
export const skipValuationInput = (
  category: string,
  notInUse: boolean,
): boolean | undefined => (isUserValued(category) ? notInUse : undefined)

/** A user-valued asset that svc-data leaves out of Update values. */
export const showsNotInUse = (
  asset: Pick<Asset, "assetCategory" | "skipValuation">,
): boolean => asset.skipValuation && isUserValued(asset.assetCategory?.id ?? "")
