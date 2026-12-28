/**
 * An asset that a total leaves out, because what it is worth is not known.
 * Nothing of it is in the total: not its value, nor what it cost, gained or
 * paid.
 */
export interface LeftOut {
  assetId: string
  code: string
  name: string | null
  /** It is held and has no price, or there is no rate to the total's currency. */
  reason: "NO_PRICE" | "NO_RATE"
}
