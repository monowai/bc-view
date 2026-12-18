/**
 * The assets whose value the user keeps current by hand: bank accounts and
 * private mutual funds. They are held with an institution, listed on Update
 * values, and can be marked as no longer in use to leave that list.
 */
import type { Asset, AssetEdits } from "types/beancounter"
import { ACCOUNT_CATEGORY, MUTUAL_FUND_CATEGORY } from "@lib/assets/assetUtils"

const USER_VALUED: readonly string[] = [ACCOUNT_CATEGORY, MUTUAL_FUND_CATEGORY]

export const isUserValued = (category: string): boolean =>
  USER_VALUED.includes(category)

/**
 * A save can change what Update values lists when the asset is user-valued
 * after it, or was before it: changed to another category, it leaves the list.
 */
export const valuationsMayChange = (
  categoryBefore: string | undefined,
  categorySaved: string,
): boolean => isUserValued(categorySaved) || isUserValued(categoryBefore ?? "")

/**
 * What a save sends about a user-valued asset: its institution (an id, or an
 * empty string to clear it) and whether it is out of use. Nothing for any
 * other category, which svc-data reads as "leave both as they are".
 */
export const userValuedEdits = (
  category: string,
  institutionId: string,
  notInUse: boolean,
): Pick<AssetEdits, "institutionId" | "skipValuation"> =>
  isUserValued(category) ? { institutionId, skipValuation: notInUse } : {}

/** A user-valued asset that svc-data leaves out of Update values. */
export const showsNotInUse = (
  asset: Pick<Asset, "assetCategory" | "skipValuation">,
): boolean => asset.skipValuation && isUserValued(asset.assetCategory?.id ?? "")
