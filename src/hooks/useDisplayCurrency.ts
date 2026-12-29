import { useState } from "react"
import type { Currency } from "types/beancounter"
import { useDefaultDisplayCurrency } from "@hooks/useDefaultDisplayCurrency"

export interface DisplayCurrencyChoice {
  /** The one the user picked here, else their default. Null until `currencies` has loaded. */
  displayCurrency: Currency | null
  setDisplayCurrency: (currency: Currency) => void
}

export function useDisplayCurrency(
  currencies: Currency[],
  sourceCurrencyCodes: string[],
): DisplayCurrencyChoice {
  const byDefault = useDefaultDisplayCurrency(currencies, sourceCurrencyCodes)
  const [picked, setPicked] = useState<Currency | null>(null)
  return { displayCurrency: picked ?? byDefault, setDisplayCurrency: setPicked }
}
