import {
  AssetOption,
  buildCombinedAssetOptions,
  resolveFxCurrencyPair,
  resolveAssetSelection,
  calculateFxBuyAmount,
  filterFxBuyOptions,
  fxBuyChoice,
  buildCashCopyData,
  resolveFxDisplayInfo,
  groupAssetOptions,
  cashTypeOf,
  balanceAdjustmentTrn,
  CASH_TYPES,
  balanceAdjustmentTypes,
  cashTrnUnits,
} from "./cashFormHelpers"
import { Asset, Currency } from "types/beancounter"

const makeCurrency = (code: string): Currency => ({
  code,
  name: code,
  symbol: code,
})

const makeAsset = (
  id: string,
  code: string,
  name: string,
  priceSymbol: string,
  marketCode = "PRIVATE",
): Asset => ({
  id,
  code,
  name,
  priceSymbol,
  accountingType: {
    id: "ACCOUNT",
    category: "Account",
    currency: { code: priceSymbol, name: priceSymbol, symbol: priceSymbol },
  },
  assetCategory: { id: "ACCOUNT", name: "Account" },
  // As svc-data sends a private account: owner prefix dropped.
  displayCode: code.substring(code.indexOf(".") + 1),
  chartable: false,
  watchable: false,
  hasNews: false,
  cashLike: true,
  skipValuation: false,
  takesInstitution: false,
  market: {
    code: marketCode,
    name: marketCode,
    currency: { code: priceSymbol, name: priceSymbol, symbol: priceSymbol },
  },
})

describe("cashFormHelpers", () => {
  describe("buildCombinedAssetOptions", () => {
    const currencies: Currency[] = [makeCurrency("USD"), makeCurrency("NZD")]

    const accounts: Record<string, Asset> = {
      a1: makeAsset(
        "uuid-1",
        "148_OBRVTziEJUdnLKsSlA.SCB-USD",
        "SCB USD",
        "USD",
      ),
      a2: makeAsset(
        "uuid-2",
        "148_OBRVTziEJUdnLKsSlA.KiwiBank",
        "Kiwi Bank",
        "NZD",
      ),
    }

    const tradeAccounts: Record<string, Asset> = {
      t1: makeAsset(
        "uuid-3",
        "148_OBRVTziEJUdnLKsSlA.IBKR",
        "Interactive Brokers",
        "USD",
      ),
    }

    test("builds currency options with market CASH", () => {
      const result = buildCombinedAssetOptions(currencies, undefined, undefined)
      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({
        value: "USD",
        label: "USD",
        market: "CASH",
        currency: "USD",
      })
      expect(result[1]).toEqual({
        value: "NZD",
        label: "NZD",
        market: "CASH",
        currency: "NZD",
      })
    })

    test("builds account options with market PRIVATE", () => {
      const result = buildCombinedAssetOptions(undefined, accounts, undefined)
      expect(result).toHaveLength(2)
      expect(result[0]).toMatchObject({
        value: "SCB-USD",
        label: "SCB USD (USD)",
        market: "PRIVATE",
        currency: "USD",
        assetId: "uuid-1",
      })
      expect(result[1]).toMatchObject({
        value: "KiwiBank",
        label: "Kiwi Bank (NZD)",
        market: "PRIVATE",
        currency: "NZD",
        assetId: "uuid-2",
      })
    })

    test("builds trade account options with market TRADE", () => {
      const result = buildCombinedAssetOptions(
        undefined,
        undefined,
        tradeAccounts,
      )
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        value: "IBKR",
        label: "Interactive Brokers (USD)",
        market: "TRADE",
        currency: "USD",
        assetId: "uuid-3",
      })
    })

    test("combines all three sources", () => {
      const result = buildCombinedAssetOptions(
        currencies,
        accounts,
        tradeAccounts,
      )
      expect(result).toHaveLength(5)
      expect(result.filter((o) => o.market === "CASH")).toHaveLength(2)
      expect(result.filter((o) => o.market === "PRIVATE")).toHaveLength(2)
      expect(result.filter((o) => o.market === "TRADE")).toHaveLength(1)
    })

    test("returns empty array when all sources are undefined", () => {
      const result = buildCombinedAssetOptions(undefined, undefined, undefined)
      expect(result).toEqual([])
    })

    test("strips owner prefix from account codes", () => {
      const result = buildCombinedAssetOptions(undefined, accounts, undefined)
      expect(result[0].value).toBe("SCB-USD")
      expect(result[1].value).toBe("KiwiBank")
    })

    test("uses priceSymbol for account currency", () => {
      const result = buildCombinedAssetOptions(undefined, accounts, undefined)
      expect(result[0].currency).toBe("USD")
    })

    test("falls back to market currency when priceSymbol missing", () => {
      const noSymbol: Record<string, Asset> = {
        x: {
          ...makeAsset(
            "uuid-x",
            "148_OBRVTziEJUdnLKsSlA.Test",
            "Test Acct",
            "",
          ),
          priceSymbol: undefined,
        },
      }
      const result = buildCombinedAssetOptions(undefined, noSymbol, undefined)
      // priceSymbol is undefined, market.currency.code is "" (falsy), so falls to "?"
      expect(result[0].currency).toBe("?")
    })
  })

  describe("resolveFxCurrencyPair", () => {
    const options: AssetOption[] = [
      { value: "USD", label: "USD", market: "CASH", currency: "USD" },
      { value: "NZD", label: "NZD", market: "CASH", currency: "NZD" },
      {
        value: "SCB-USD",
        label: "SCB USD (USD)",
        market: "PRIVATE",
        currency: "USD",
        assetId: "uuid-1",
      },
      {
        value: "KiwiBank",
        label: "Kiwi Bank (NZD)",
        market: "PRIVATE",
        currency: "NZD",
        assetId: "uuid-2",
      },
    ]

    test("resolves currency pair for currency-to-currency", () => {
      const result = resolveFxCurrencyPair("USD", "NZD", options)
      expect(result).toEqual({ sellCurrency: "USD", buyCurrency: "NZD" })
    })

    test("resolves currency pair for currency-to-account", () => {
      const result = resolveFxCurrencyPair("USD", "KiwiBank", options)
      expect(result).toEqual({ sellCurrency: "USD", buyCurrency: "NZD" })
    })

    test("resolves currency pair for account-to-currency", () => {
      const result = resolveFxCurrencyPair("SCB-USD", "NZD", options)
      expect(result).toEqual({ sellCurrency: "USD", buyCurrency: "NZD" })
    })

    test("returns null when same currency", () => {
      const result = resolveFxCurrencyPair("USD", "SCB-USD", options)
      expect(result).toBeNull()
    })

    test("returns null when sell asset not found", () => {
      const result = resolveFxCurrencyPair("UNKNOWN", "NZD", options)
      expect(result).toBeNull()
    })

    test("uses cashCurrencyValue as fallback buy currency", () => {
      const result = resolveFxCurrencyPair("USD", "GBP", options)
      // GBP not in options, so buyCurrency = cashCurrencyValue = "GBP"
      expect(result).toEqual({ sellCurrency: "USD", buyCurrency: "GBP" })
    })
  })

  describe("resolveAssetSelection", () => {
    const options: AssetOption[] = [
      { value: "USD", label: "USD", market: "CASH", currency: "USD" },
      {
        value: "SCB-USD",
        label: "SCB USD",
        market: "PRIVATE",
        currency: "USD",
      },
    ]

    test("resolves cash currency", () => {
      const result = resolveAssetSelection("USD", options)
      expect(result).toEqual({ market: "CASH", currency: "USD" })
    })

    test("resolves bank account", () => {
      const result = resolveAssetSelection("SCB-USD", options)
      expect(result).toEqual({ market: "PRIVATE", currency: "USD" })
    })

    test("returns null for unknown asset", () => {
      const result = resolveAssetSelection("UNKNOWN", options)
      expect(result).toBeNull()
    })

    test("defaults market to CASH when option has no market", () => {
      const opts: AssetOption[] = [{ value: "X", label: "X" }]
      const result = resolveAssetSelection("X", opts)
      expect(result).toEqual({ market: "CASH", currency: "X" })
    })
  })

  describe("calculateFxBuyAmount", () => {
    test("multiplies quantity by rate", () => {
      expect(calculateFxBuyAmount(1000, 1.5)).toBe(1500)
    })

    test("rounds to 2 decimal places", () => {
      expect(calculateFxBuyAmount(100, 1.555)).toBe(155.5)
    })

    test("handles zero quantity", () => {
      expect(calculateFxBuyAmount(0, 1.5)).toBe(0)
    })

    test("handles fractional quantities", () => {
      expect(calculateFxBuyAmount(33.33, 1.2)).toBe(40)
    })
  })

  describe("filterFxBuyOptions", () => {
    const options: AssetOption[] = [
      { value: "USD", label: "USD", market: "CASH", currency: "USD" },
      { value: "NZD", label: "NZD", market: "CASH", currency: "NZD" },
      {
        value: "SCB-USD",
        label: "SCB USD",
        market: "PRIVATE",
        currency: "USD",
      },
      {
        value: "KiwiBank",
        label: "Kiwi Bank",
        market: "PRIVATE",
        currency: "NZD",
      },
    ]

    test("filters out options with same currency as sell", () => {
      const result = filterFxBuyOptions(options, "USD")
      expect(result).toHaveLength(2)
      expect(result.every((o) => o.currency !== "USD")).toBe(true)
    })

    test("returns all options when sell currency is undefined", () => {
      const result = filterFxBuyOptions(options, undefined)
      expect(result).toHaveLength(4)
    })

    test("returns all options when no currency matches", () => {
      const result = filterFxBuyOptions(options, "GBP")
      expect(result).toHaveLength(4)
    })
  })

  describe("buildCashCopyData", () => {
    test("adds market and price=1, maps comment to comments", () => {
      const formData = {
        type: { value: "DEPOSIT", label: "DEPOSIT" },
        asset: "USD",
        quantity: 500,
        comment: "Test deposit",
      }
      const result = buildCashCopyData(formData, "CASH")
      expect(result.market).toBe("CASH")
      expect(result.price).toBe(1)
      expect(result.comments).toBe("Test deposit")
    })

    test("maps null comment to undefined comments", () => {
      const formData = { comment: null }
      const result = buildCashCopyData(formData, "CASH")
      expect(result.comments).toBeUndefined()
    })

    test("maps missing comment to undefined comments", () => {
      const formData = {}
      const result = buildCashCopyData(formData, "PRIVATE")
      expect(result.comments).toBeUndefined()
      expect(result.market).toBe("PRIVATE")
    })

    test("preserves original form fields", () => {
      const formData = {
        type: { value: "FX", label: "FX" },
        quantity: 1000,
        comment: "",
      }
      const result = buildCashCopyData(formData, "CASH")
      expect(result.type).toEqual({ value: "FX", label: "FX" })
      expect(result.quantity).toBe(1000)
    })
  })

  describe("resolveFxDisplayInfo", () => {
    const options: AssetOption[] = [
      { value: "USD", label: "USD", market: "CASH", currency: "USD" },
      { value: "NZD", label: "NZD", market: "CASH", currency: "NZD" },
      {
        value: "SCB-USD",
        label: "SCB USD (USD)",
        market: "PRIVATE",
        currency: "USD",
      },
    ]

    test("returns currency code for CASH options", () => {
      const result = resolveFxDisplayInfo("USD", options)
      expect(result).toEqual({ label: "USD", isCash: true })
    })

    test("returns full label for account options", () => {
      const result = resolveFxDisplayInfo("SCB-USD", options)
      expect(result).toEqual({ label: "SCB USD (USD)", isCash: false })
    })

    test("returns value as fallback for unknown options", () => {
      const result = resolveFxDisplayInfo("GBP", options)
      expect(result).toEqual({ label: "GBP", isCash: true })
    })
  })
})

describe("groupAssetOptions", () => {
  const options: AssetOption[] = [
    { value: "USD", label: "USD", market: "CASH", currency: "USD" },
    { value: "BANK", label: "Bank (NZD)", market: "PRIVATE", currency: "NZD" },
    { value: "NZD", label: "NZD", market: "CASH", currency: "NZD" },
  ]

  it("groups currencies first, then bank accounts, skipping empty groups", () => {
    const groups = groupAssetOptions(options)
    expect(groups.map((g) => g.label)).toEqual(["Currencies", "Bank accounts"])
    expect(groups[0].options.map((o) => o.value)).toEqual(["USD", "NZD"])
    expect(groups[1].options.map((o) => o.value)).toEqual(["BANK"])
  })

  it("puts trade accounts last", () => {
    const groups = groupAssetOptions([
      { value: "IB", label: "IB (USD)", market: "TRADE", currency: "USD" },
      ...options,
    ])
    expect(groups.map((g) => g.label)).toEqual([
      "Currencies",
      "Bank accounts",
      "Trade accounts",
    ])
  })
})

describe("cashTypeOf", () => {
  it("describes each cash type in words", () => {
    expect(cashTypeOf("DEPOSIT").title).toBe("Deposit cash")
    expect(cashTypeOf("FX").title).toBe("Exchange currency")
    expect(CASH_TYPES.map((t) => t.value)).toEqual([
      "DEPOSIT",
      "WITHDRAWAL",
      "INCOME",
      "DEDUCTION",
      "FX",
    ])
  })

  it("marks withdrawals and deductions as money out", () => {
    expect(cashTypeOf("WITHDRAWAL").flow).toBe("out")
    expect(cashTypeOf("DEDUCTION").flow).toBe("out")
    expect(cashTypeOf("DEPOSIT").flow).toBe("in")
    expect(cashTypeOf("INCOME").flow).toBe("in")
  })

  it("falls back to a deposit for an unknown type", () => {
    expect(cashTypeOf("NOPE").value).toBe("DEPOSIT")
  })
})

describe("balanceAdjustmentTypes", () => {
  it.each([
    ["in", ["DEPOSIT", "INCOME"]],
    ["out", ["WITHDRAWAL", "DEDUCTION"]],
  ] as const)("offers the %s types without FX", (flow, expected) => {
    const { options } = balanceAdjustmentTypes(flow, null)
    expect(options.map((t) => t.value)).toEqual(expected)
  })

  it("keeps a choice that moves cash the needed way", () => {
    expect(balanceAdjustmentTypes("out", "DEDUCTION").type).toBe("DEDUCTION")
  })

  it("falls back to the first type when the choice moves cash the other way", () => {
    expect(balanceAdjustmentTypes("out", "INCOME").type).toBe("WITHDRAWAL")
    expect(balanceAdjustmentTypes("in", null).type).toBe("DEPOSIT")
  })
})

describe("cashTrnUnits", () => {
  it("prices income as one unit at the amount", () => {
    expect(cashTrnUnits("INCOME", 250)).toEqual({ quantity: 1, price: 250 })
  })

  it.each(["DEPOSIT", "WITHDRAWAL", "DEDUCTION"] as const)(
    "carries a %s amount as the quantity",
    (trnType) => {
      expect(cashTrnUnits(trnType, 250)).toEqual({ quantity: 250 })
    },
  )
})

describe("fxBuyChoice", () => {
  it("keeps an account's currency and market apart from its code", () => {
    expect(
      fxBuyChoice({
        value: "BANK-SGD",
        label: "Bank SGD",
        currency: "SGD",
        market: "PRIVATE",
      }),
    ).toEqual({
      value: "BANK-SGD",
      label: "Bank SGD",
      currency: "SGD",
      market: "PRIVATE",
    })
  })

  it("reads a bare currency option as that currency on the CASH market", () => {
    expect(fxBuyChoice({ value: "EUR", label: "EUR" })).toEqual({
      value: "EUR",
      label: "EUR",
      currency: "EUR",
      market: "CASH",
    })
  })
})

describe("balanceAdjustmentTrn", () => {
  const base = {
    assetId: "acc-1",
    amount: 55.2,
    currency: "NZD",
    comments: "Set Saver balance to NZD 100.00",
  }

  it("records INCOME as one unit priced at the amount, settling to the account", () => {
    expect(balanceAdjustmentTrn({ ...base, trnType: "INCOME" })).toEqual({
      assetId: "acc-1",
      cashAssetId: "acc-1",
      trnType: "INCOME",
      quantity: 1,
      price: 55.2,
      tradeAmount: 55.2,
      cashAmount: 55.2,
      tradeCurrency: "NZD",
      cashCurrency: "NZD",
      status: "SETTLED",
      comments: "Set Saver balance to NZD 100.00",
    })
  })

  it("carries a withdrawal's amount as its quantity", () => {
    const trn = balanceAdjustmentTrn({ ...base, trnType: "WITHDRAWAL" })
    expect(trn.quantity).toBe(55.2)
    expect(trn.price).toBeUndefined()
    expect(trn.cashAmount).toBe(55.2)
  })
})
