import {
  defaultDisplayCurrency,
  portfolioCurrencyCodes,
} from "../displayCurrency"
import { makeCurrency } from "@test-fixtures/asset"
import { makePortfolio } from "@test-fixtures/portfolio"

const USD = makeCurrency({ code: "USD" })
const NZD = makeCurrency({ code: "NZD" })
const SGD = makeCurrency({ code: "SGD" })

describe("defaultDisplayCurrency", () => {
  it("is unknown until the currencies are", () => {
    expect(defaultDisplayCurrency([], "USD", ["USD"])).toBeNull()
  })

  it("is the user's base currency when it is a known currency", () => {
    expect(defaultDisplayCurrency([USD, NZD, SGD], "SGD", ["NZD"])).toBe(SGD)
  })

  it("falls back to the first portfolio currency that is known", () => {
    expect(defaultDisplayCurrency([USD, NZD], "SGD", ["SGD", "NZD"])).toBe(NZD)
    expect(defaultDisplayCurrency([USD, NZD], undefined, ["NZD"])).toBe(NZD)
  })

  it("falls back to the first currency with nothing else to go on", () => {
    expect(defaultDisplayCurrency([USD, NZD], undefined, [])).toBe(USD)
  })
})

describe("portfolioCurrencyCodes", () => {
  it("lists every base currency, then every reporting currency", () => {
    expect(
      portfolioCurrencyCodes([
        makePortfolio({ base: SGD, currency: USD }),
        makePortfolio({ base: NZD, currency: NZD }),
      ]),
    ).toEqual(["SGD", "NZD", "USD", "NZD"])
  })
})
