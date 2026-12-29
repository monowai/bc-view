import type { Broker, PortfolioRequests } from "types/beancounter"
import { codeFromName } from "@lib/codeFromName"
import { brokerLabel } from "./BrokerageAccountPicker"

/** The Portfolio choice that creates one when the holdings are recorded. */
export const CREATE_PORTFOLIO = "__NEW__"

/** The currency a new portfolio starts in when the firm names none. */
export const FALLBACK_CURRENCY = "USD"

/** A portfolio to create, named for an account or by the user. */
export interface NewPortfolio {
  code: string
  name: string
  currency: string
}

/**
 * A new portfolio for `broker`, or for a name alone: its code is that name in capitals
 * (IBKR Main is IBKR-MAIN), with a number added when that code is in use.
 */
export function newPortfolioFor(
  broker: Pick<Broker, "name" | "accountNumber">,
  codesInUse: string[],
  currency: string,
): NewPortfolio {
  const base = codeFromName(broker.name, "IMPORT")
  const taken = new Set(codesInUse.map((code) => code.toUpperCase()))
  let code = base
  for (let n = 2; taken.has(code); n++) code = `${base}-${n}`
  return { code, name: brokerLabel(broker), currency }
}

/** The request that creates it, reporting in the currency it is kept in. */
export const newPortfolioRequest = ({
  code,
  name,
  currency,
}: NewPortfolio): PortfolioRequests => ({
  data: [{ code, name, currency, base: currency }],
})

/** Why a portfolio is chosen here, and what importing into an existing one does. */
export const PORTFOLIO_HELP =
  "You can create a portfolio per brokerage account, or use a portfolio per investment strategy - it's up to you. If you choose to import into an existing portfolio, then positions are merged and the quantity you import from each broker will be accurately recorded. Either way, Beancounter will allow you to view an aggregate accumulation of all your positions as if it were a single portfolio."
