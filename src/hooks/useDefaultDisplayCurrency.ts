import type { Currency } from "types/beancounter"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { defaultDisplayCurrency } from "@lib/wealth/displayCurrency"

/**
 * The display currency the user gets without choosing one, from their
 * preferences. Null until `currencies` has loaded.
 */
export function useDefaultDisplayCurrency(
  currencies: Currency[],
  sourceCurrencyCodes: string[],
): Currency | null {
  const { preferences } = useUserPreferences()
  return defaultDisplayCurrency(
    currencies,
    preferences?.baseCurrencyCode,
    sourceCurrencyCodes,
  )
}
