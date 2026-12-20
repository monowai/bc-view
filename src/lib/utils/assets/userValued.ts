/**
 * The assets whose value the user keeps current by hand: bank accounts,
 * private mutual funds and retirement funds. They are held with an institution, listed on Update
 * values, and can be made inactive to leave that list.
 */
import type { Asset, AssetEdits, AssetStatus } from "types/beancounter"
import {
  ACCOUNT_CATEGORY,
  MUTUAL_FUND_CATEGORY,
  POLICY_CATEGORY,
} from "@lib/assets/assetUtils"

const USER_VALUED: readonly string[] = [
  ACCOUNT_CATEGORY,
  MUTUAL_FUND_CATEGORY,
  POLICY_CATEGORY,
]

export const isUserValued = (category: string): boolean =>
  USER_VALUED.includes(category)

/**
 * A save can change what Update values lists when the asset is user-valued
 * after it, or was before it (changed to another category, it leaves the
 * list), and when it set the asset's status: an inactive asset is left out.
 */
export const valuationsMayChange = (
  categoryBefore: string | undefined,
  categorySaved: string,
  statusSaved?: AssetStatus,
): boolean =>
  statusSaved !== undefined ||
  isUserValued(categorySaved) ||
  isUserValued(categoryBefore ?? "")

/** Whether svc-data has the asset as active; one with no status is. */
export const isActive = (asset: Pick<Asset, "status">): boolean =>
  asset.status !== "Inactive"

/**
 * What a save sends about a user-valued asset: its institution (an id, or an
 * empty string to clear it), and its status only when [active] differs from
 * what the asset has. Nothing for any other category, which svc-data reads as
 * "leave both as they are".
 */
export const userValuedEdits = (
  category: string,
  institutionId: string,
  asset: Pick<Asset, "status">,
  active: boolean,
): Pick<AssetEdits, "institutionId" | "status"> => {
  if (!isUserValued(category)) return {}
  return active === isActive(asset)
    ? { institutionId }
    : { institutionId, status: active ? "Active" : "Inactive" }
}
