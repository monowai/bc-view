import {
  computeWeightInfo,
  computeCurrentPositionWeight,
  computeResultingPositionWeight,
  calculateQuantityFromTargetWeight,
  calculateNewPositionQuantityFromTargetWeight,
  calculateQuantityFromTradeValue,
  buildEditModeValues,
  rescaleCashAmount,
  buildQuickSellValues,
  buildCreateModeValues,
  buildInitialSettlementAccount,
  filterBankAccountsByCurrency,
  buildAllCashBalances,
  buildDefaultCashAsset,
  resolveBrokerSettlementAccount,
  brokerHasSettlementForCurrency,
  resolveBrokerCashAssetId,
  resolveSellableQuantity,
  heldQuantityForBroker,
  brokersOfferedForTrade,
  singleHeldBrokerId,
  deriveTradeToPortfolioFxRate,
} from "./tradeFormHelpers"
import { Transaction } from "types/beancounter"
import { makeAsset, makeTrn } from "@test-fixtures/beancounter"

describe("tradeFormHelpers", () => {
  describe("computeWeightInfo", () => {
    test("returns null when quantity is 0", () => {
      expect(
        computeWeightInfo({
          quantity: 0,
          price: 100,
          tax: 0,
          fees: 0,
          tradeType: "BUY",
          portfolioMarketValue: 10000,
          actualPositionQuantity: 0,
        }),
      ).toBeNull()
    })

    test("returns null when price is 0", () => {
      expect(
        computeWeightInfo({
          quantity: 10,
          price: 0,
          tax: 0,
          fees: 0,
          tradeType: "BUY",
          portfolioMarketValue: 10000,
          actualPositionQuantity: 0,
        }),
      ).toBeNull()
    })

    test("returns null when portfolio market value is 0", () => {
      expect(
        computeWeightInfo({
          quantity: 10,
          price: 100,
          tax: 0,
          fees: 0,
          tradeType: "BUY",
          portfolioMarketValue: 0,
          actualPositionQuantity: 0,
        }),
      ).toBeNull()
    })

    test("SELL with existing position returns new weight and trade weight", () => {
      const result = computeWeightInfo({
        quantity: 50,
        price: 10,
        tax: 0,
        fees: 0,
        tradeType: "SELL",
        portfolioMarketValue: 10000,
        actualPositionQuantity: 100,
      })
      expect(result).toEqual({
        label: "New Weight",
        value: 5, // 50 remaining * 10 / 10000 = 5%
        tradeWeight: 5, // 500 / 10000 = 5%
      })
    })

    test("BUY with existing position returns new weight and trade weight", () => {
      const result = computeWeightInfo({
        quantity: 50,
        price: 10,
        tax: 0,
        fees: 0,
        tradeType: "BUY",
        portfolioMarketValue: 10000,
        actualPositionQuantity: 100,
      })
      // current value = 100 * 10 = 1000, trade = 50 * 10 = 500
      // new value = 1500, new weight = 15%
      expect(result).toEqual({
        label: "New Weight",
        value: 15,
        tradeWeight: 5,
      })
    })

    test("BUY without existing position returns trade weight only", () => {
      const result = computeWeightInfo({
        quantity: 10,
        price: 100,
        tax: 0,
        fees: 0,
        tradeType: "BUY",
        portfolioMarketValue: 10000,
        actualPositionQuantity: 0,
      })
      expect(result).toEqual({
        label: "Trade Weight",
        value: 10, // 1000 / 10000 = 10%
      })
    })

    test("SELL without existing position returns selling weight", () => {
      const result = computeWeightInfo({
        quantity: 10,
        price: 100,
        tax: 0,
        fees: 0,
        tradeType: "SELL",
        portfolioMarketValue: 10000,
        actualPositionQuantity: 0,
      })
      expect(result).toEqual({
        label: "Selling",
        value: 10,
      })
    })

    test("returns null for DIVI type", () => {
      expect(
        computeWeightInfo({
          quantity: 10,
          price: 1,
          tax: 0,
          fees: 0,
          tradeType: "DIVI",
          portfolioMarketValue: 10000,
          actualPositionQuantity: 100,
        }),
      ).toBeNull()
    })

    test("includes fees in trade amount for BUY", () => {
      const result = computeWeightInfo({
        quantity: 10,
        price: 100,
        tax: 0,
        fees: 10,
        tradeType: "BUY",
        portfolioMarketValue: 10000,
        actualPositionQuantity: 0,
      })
      // tradeAmount = 10 * 100 + 10 = 1010
      expect(result!.value).toBeCloseTo(10.1, 1)
    })

    test("weights a foreign-currency BUY against a base-converted price", () => {
      // BUY, no existing position: trade weight = qty*priceBase / base PV.
      // priceBase = 100 * 2 = 200; tradeAmount = 10*200 = 2000; 2000/10000 = 20%.
      const result = computeWeightInfo({
        quantity: 10,
        price: 100,
        tax: 0,
        fees: 0,
        tradeType: "BUY",
        portfolioMarketValue: 10000,
        actualPositionQuantity: 0,
        fxRate: 2,
      })
      expect(result).toEqual({ label: "Trade Weight", value: 20 })
    })
  })

  describe("deriveTradeToPortfolioFxRate", () => {
    // One holding, two buckets: USD 3,482 == SGD 4,462.53.
    const voo = {
      TRADE: { marketValue: 3482 },
      PORTFOLIO: { marketValue: 4462.53 },
    }

    test("converts the trade-currency price to the portfolio currency", () => {
      expect(deriveTradeToPortfolioFxRate(voo)).toBeCloseTo(1.2816, 4)
    })

    test("returns 1 for same-currency holdings (equal values)", () => {
      expect(
        deriveTradeToPortfolioFxRate({
          TRADE: { marketValue: 5000 },
          PORTFOLIO: { marketValue: 5000 },
        }),
      ).toBe(1)
    })

    test("returns 1 when the trade market value is zero or missing", () => {
      expect(
        deriveTradeToPortfolioFxRate({
          TRADE: { marketValue: 0 },
          PORTFOLIO: { marketValue: 100 },
        }),
      ).toBe(1)
      expect(
        deriveTradeToPortfolioFxRate({ PORTFOLIO: { marketValue: 100 } }),
      ).toBe(1)
    })
  })

  describe("computeCurrentPositionWeight", () => {
    test("returns weight percentage for valid inputs", () => {
      expect(computeCurrentPositionWeight(100, 10, 10000)).toBe(10)
    })

    test("returns null when positionQuantity is 0", () => {
      expect(computeCurrentPositionWeight(0, 10, 10000)).toBeNull()
    })

    test("returns null when price is 0", () => {
      expect(computeCurrentPositionWeight(100, 0, 10000)).toBeNull()
    })

    test("returns null when portfolioMarketValue is 0", () => {
      expect(computeCurrentPositionWeight(100, 10, 0)).toBeNull()
    })

    test("converts trade-currency price to base via fxRate before weighting", () => {
      // Numerator (qty*price) is in the asset's trade currency; the
      // portfolioMarketValue denominator is in the portfolio's base currency.
      // fxRate (trade->base) must be applied so both sides share a currency.
      // 100 * 10 * 2 = 2000 base / 10000 base = 20%.
      expect(computeCurrentPositionWeight(100, 10, 10000, 2)).toBe(20)
    })

    test("fxRate defaults to 1 (same-currency, unchanged behaviour)", () => {
      expect(computeCurrentPositionWeight(100, 10, 10000)).toBe(
        computeCurrentPositionWeight(100, 10, 10000, 1),
      )
    })
  })

  describe("calculateQuantityFromTargetWeight", () => {
    test("calculates shares to buy when target > current", () => {
      const result = calculateQuantityFromTargetWeight(15, 10, 10, 10000)
      // target value = 15% of 10000 = 1500, current = 10% of 10000 = 1000
      // diff = 500, shares = round(500 / 10) = 50
      expect(result).toEqual({ quantity: 50, tradeType: "BUY" })
    })

    test("calculates shares to sell when target < current", () => {
      const result = calculateQuantityFromTargetWeight(5, 10, 10, 10000)
      // target = 500, current = 1000, diff = -500, shares = 50
      expect(result).toEqual({ quantity: 50, tradeType: "SELL" })
    })

    test("returns null when price is 0", () => {
      expect(calculateQuantityFromTargetWeight(10, 5, 0, 10000)).toBeNull()
    })

    test("returns null when portfolio value is 0", () => {
      expect(calculateQuantityFromTargetWeight(10, 5, 10, 0)).toBeNull()
    })

    test("returns null for NaN target weight", () => {
      expect(calculateQuantityFromTargetWeight(NaN, 5, 10, 10000)).toBeNull()
    })

    test("divides the base-currency value diff by the base-converted price", () => {
      // target 15% and current 10% are base-currency weights of a base PV.
      // The required-share count must divide the base value diff by the price
      // expressed in base currency (price * fxRate), not the raw trade price.
      // diff = 500 base; priceBase = 10 * 2 = 20; shares = round(500/20) = 25.
      const result = calculateQuantityFromTargetWeight(15, 10, 10, 10000, 2)
      expect(result).toEqual({ quantity: 25, tradeType: "BUY" })
    })
  })

  describe("calculateNewPositionQuantityFromTargetWeight", () => {
    test("sizes a new position to the target weight of the post-trade portfolio", () => {
      // PV = 30000, want 70%. V = 0.7*30000/0.3 = 70000. qty = floor(70000/10) = 7000
      const result = calculateNewPositionQuantityFromTargetWeight(70, 10, 30000)
      expect(result).toEqual({
        quantity: 7000,
        tradeType: "BUY",
        nominalPortfolioValue: 100000,
      })
      // verify the realised weight lands on target
      const { quantity, nominalPortfolioValue } = result!
      expect(((quantity * 10) / nominalPortfolioValue) * 100).toBeCloseTo(70, 5)
    })

    test("handles a 50% target (new position equals existing portfolio)", () => {
      const result = calculateNewPositionQuantityFromTargetWeight(50, 5, 10000)
      // V = 0.5*10000/0.5 = 10000, qty = 2000, nominal = 20000
      expect(result).toEqual({
        quantity: 2000,
        tradeType: "BUY",
        nominalPortfolioValue: 20000,
      })
    })

    test("returns null when price is 0", () => {
      expect(
        calculateNewPositionQuantityFromTargetWeight(70, 0, 10000),
      ).toBeNull()
    })

    test("returns null when portfolio value is 0 (empty portfolio)", () => {
      expect(calculateNewPositionQuantityFromTargetWeight(70, 10, 0)).toBeNull()
    })

    test("returns null for a target weight of 100% or more (unreachable)", () => {
      expect(
        calculateNewPositionQuantityFromTargetWeight(100, 10, 10000),
      ).toBeNull()
      expect(
        calculateNewPositionQuantityFromTargetWeight(150, 10, 10000),
      ).toBeNull()
    })

    test("returns null for a non-positive or NaN target weight", () => {
      expect(
        calculateNewPositionQuantityFromTargetWeight(0, 10, 10000),
      ).toBeNull()
      expect(
        calculateNewPositionQuantityFromTargetWeight(NaN, 10, 10000),
      ).toBeNull()
    })

    test("sizes a foreign-currency new position using the base-converted price", () => {
      // PV (base) = 30000, want 70%. Target base value V = 0.7*30000/0.3 = 70000.
      // priceBase = 10 * 2 = 20; qty = round(70000/20) = 3500;
      // nominal = 30000 + 3500*20 = 100000. Realised weight lands on 70%.
      const result = calculateNewPositionQuantityFromTargetWeight(
        70,
        10,
        30000,
        2,
      )
      expect(result).toEqual({
        quantity: 3500,
        tradeType: "BUY",
        nominalPortfolioValue: 100000,
      })
      const { quantity, nominalPortfolioValue } = result!
      expect(((quantity * 20) / nominalPortfolioValue) * 100).toBeCloseTo(70, 5)
    })
  })

  describe("calculateQuantityFromTradeValue", () => {
    test("calculates quantity from investment value", () => {
      expect(calculateQuantityFromTradeValue(1000, 10)).toBe(100)
    })

    test("floors partial shares", () => {
      expect(calculateQuantityFromTradeValue(1050, 10)).toBe(105)
    })

    test("returns null when price is 0", () => {
      expect(calculateQuantityFromTradeValue(1000, 0)).toBeNull()
    })

    test("returns null when price is negative", () => {
      expect(calculateQuantityFromTradeValue(1000, -10)).toBeNull()
    })

    test("returns null for NaN value", () => {
      expect(calculateQuantityFromTradeValue(NaN, 10)).toBeNull()
    })
  })

  describe("buildEditModeValues", () => {
    const baseTransaction: Transaction = makeTrn({
      callerRef: { provider: "MANUAL", batch: "20240115", callerId: "" },
      portfolio: {
        id: "p1",
        code: "TEST",
        name: "Test Portfolio",
        currency: { code: "NZD", name: "NZ Dollar", symbol: "$" },
        base: { code: "NZD", name: "NZ Dollar", symbol: "$" },
        marketValue: 10000,
        irr: 0.05,
      },
      asset: makeAsset({
        id: "a1",
        name: "Apple Inc",
        assetCategory: { id: "1", name: "Equity" },
      }),
      fees: 5,
      comments: "Test trade",
    })

    test("maps transaction fields to form values", () => {
      const result = buildEditModeValues(baseTransaction)
      expect(result.type).toEqual({ value: "BUY", label: "BUY" })
      expect(result.status).toEqual({ value: "SETTLED", label: "SETTLED" })
      expect(result.tradeDate).toBe("2024-01-15")
      expect(result.quantity).toBe(10)
      expect(result.price).toBe(150)
      expect(result.tradeCurrency).toEqual({ value: "USD", label: "USD" })
      expect(result.tradeAmount).toBe(1500)
      expect(result.cashAmount).toBe(-1500)
      expect(result.fees).toBe(5)
      expect(result.tax).toBe(0)
      expect(result.comment).toBe("Test trade")
    })

    test("maps broker ID when present", () => {
      const trn = {
        ...baseTransaction,
        broker: { id: "b1", name: "Test Broker" },
      }
      const result = buildEditModeValues(trn)
      expect(result.brokerId).toBe("b1")
    })

    test("defaults brokerId to empty when no broker", () => {
      const result = buildEditModeValues(baseTransaction)
      expect(result.brokerId).toBe("")
    })
  })

  describe("buildQuickSellValues", () => {
    test("maps quick sell data with defaults", () => {
      const defaults = {
        type: { value: "BUY", label: "BUY" },
        status: { value: "PROPOSED", label: "PROPOSED" },
        asset: "",
        market: "US",
        tradeDate: "2024-01-15",
        quantity: 0,
        price: 0,
        tradeCurrency: { value: "USD", label: "USD" },
        settlementAccount: { value: "", label: "", currency: "" },
        tradeAmount: 0,
        cashAmount: 0,
        fees: 0,
        tax: 0,
        comment: "",
        brokerId: "",
      }
      const quickSell = {
        asset: "AAPL",
        market: "NASDAQ",
        quantity: 50,
        price: 150,
        type: "SELL" as const,
      }
      const result = buildQuickSellValues(quickSell, defaults)
      expect(result.type).toEqual({ value: "SELL", label: "SELL" })
      expect(result.asset).toBe("AAPL")
      expect(result.market).toBe("NASDAQ")
      expect(result.quantity).toBe(50)
      expect(result.price).toBe(150)
    })

    test("defaults tradeType to SELL when not specified", () => {
      const defaults = {
        type: { value: "BUY", label: "BUY" },
        status: { value: "PROPOSED", label: "PROPOSED" },
        asset: "",
        market: "US",
        tradeDate: "2024-01-15",
        quantity: 0,
        price: 0,
        tradeCurrency: { value: "USD", label: "USD" },
        settlementAccount: { value: "", label: "", currency: "" },
        tradeAmount: 0,
        cashAmount: 0,
        fees: 0,
        tax: 0,
        comment: "",
        brokerId: "",
      }
      const quickSell = {
        asset: "AAPL",
        market: "NASDAQ",
        quantity: 50,
        price: 150,
      }
      const result = buildQuickSellValues(quickSell, defaults)
      expect(result.type).toEqual({ value: "SELL", label: "SELL" })
    })

    test("opens an expense Settled and a sell Proposed", () => {
      const defaults = {
        type: { value: "BUY", label: "BUY" },
        status: { value: "PROPOSED", label: "PROPOSED" },
        asset: "",
        market: "US",
        tradeDate: "2024-01-15",
        quantity: 0,
        price: 0,
        tradeCurrency: { value: "USD", label: "USD" },
        settlementAccount: { value: "", label: "", currency: "" },
        tradeAmount: 0,
        cashAmount: 0,
        fees: 0,
        tax: 0,
        comment: "",
        brokerId: "",
      }
      const open = (type: "EXPENSE" | "SELL"): string =>
        buildQuickSellValues(
          { asset: "AAPL", market: "NASDAQ", quantity: 0, price: 0, type },
          defaults,
        ).status.value
      expect(open("EXPENSE")).toBe("SETTLED")
      expect(open("SELL")).toBe("PROPOSED")
    })
  })

  describe("buildCreateModeValues", () => {
    test("creates fresh form values with portfolio defaults", () => {
      const defaults = {
        type: { value: "BUY", label: "BUY" },
        status: { value: "PROPOSED", label: "PROPOSED" },
        asset: "",
        market: "US",
        tradeDate: "2024-01-15",
        quantity: 0,
        price: 0,
        tradeCurrency: { value: "USD", label: "USD" },
        settlementAccount: { value: "", label: "", currency: "" },
        tradeAmount: 0,
        cashAmount: 0,
        fees: 0,
        tax: 0,
        comment: "",
        brokerId: "",
      }
      const result = buildCreateModeValues(defaults, "NZX", "NZD")
      expect(result.market).toBe("NZX")
      expect(result.tradeCurrency).toEqual({ value: "NZD", label: "NZD" })
    })
  })

  describe("buildInitialSettlementAccount", () => {
    test("returns null when transaction has no cashAsset", () => {
      const trn = {
        cashAsset: undefined,
        tradeCurrency: { code: "USD", name: "US Dollar", symbol: "$" },
      }
      expect(buildInitialSettlementAccount(trn as any)).toBeNull()
    })

    test("builds option from cashAsset with name", () => {
      const trn = {
        cashAsset: {
          id: "ca1",
          code: "SCB-USD",
          name: "SCB USD Account",
          market: { code: "PRIVATE" },
          priceSymbol: "USD",
          accountingType: {
            id: "ACCOUNT",
            category: "Account",
            currency: { code: "USD" },
          },
        },
        tradeCurrency: { code: "USD", name: "US Dollar", symbol: "$" },
      }
      const result = buildInitialSettlementAccount(trn as any)
      expect(result).toEqual({
        value: "ca1",
        label: "SCB USD Account",
        currency: "USD",
        market: "PRIVATE",
      })
    })

    test("builds label from code for CASH market assets", () => {
      const trn = {
        cashAsset: {
          id: "ca2",
          code: "USD",
          displayCode: "USD",
          name: "",
          market: { code: "CASH" },
          priceSymbol: "USD",
        },
        tradeCurrency: { code: "USD", name: "US Dollar", symbol: "$" },
      }
      const result = buildInitialSettlementAccount(trn as any)
      expect(result!.label).toContain("USD")
      expect(result!.label).toContain("Cash")
    })
  })

  describe("filterBankAccountsByCurrency", () => {
    const accounts = [
      {
        id: "a1",
        code: "SCB-USD",
        name: "SCB USD",
        market: { code: "PRIVATE" },
        priceSymbol: "USD",
      },
      {
        id: "a2",
        code: "SCB-SGD",
        name: "SCB SGD",
        market: { code: "PRIVATE" },
        priceSymbol: "SGD",
      },
      {
        id: "a3",
        code: "WISE-USD",
        name: "WISE USD",
        market: { code: "PRIVATE" },
        priceSymbol: "USD",
      },
    ]

    test("filters accounts matching currency", () => {
      const result = filterBankAccountsByCurrency(accounts, "USD")
      expect(result).toHaveLength(2)
      expect(result.map((a: any) => a.code)).toEqual(["SCB-USD", "WISE-USD"])
    })

    test("sorts filtered accounts alphabetically by name", () => {
      const result = filterBankAccountsByCurrency(accounts, "USD")
      expect(result[0].name).toBe("SCB USD")
      expect(result[1].name).toBe("WISE USD")
    })

    test("returns empty array when no match", () => {
      expect(filterBankAccountsByCurrency(accounts, "GBP")).toEqual([])
    })
  })

  describe("buildAllCashBalances", () => {
    test("merges existing and synthetic cash balances", () => {
      const existing = [
        { id: "c1", code: "USD", name: "USD", market: { code: "CASH" } },
      ]
      const currencies = ["USD", "NZD", "SGD"]
      const result = buildAllCashBalances(existing, currencies, "USD")
      expect(result).toHaveLength(3)
    })

    test("uses existing assets when available", () => {
      const existing = [
        { id: "c1", code: "USD", name: "US Dollar", market: { code: "CASH" } },
      ]
      const currencies = ["USD", "NZD"]
      const result = buildAllCashBalances(existing, currencies, "USD")
      const usd = result.find((a: any) => a.code === "USD")!
      expect(usd.id).toBe("c1")
      expect(usd.name).toBe("US Dollar")
    })

    test("creates synthetic entries for missing currencies", () => {
      const existing: any[] = []
      const currencies = ["NZD"]
      const result = buildAllCashBalances(existing, currencies, "NZD")
      expect(result[0]).toEqual({
        id: "cash:NZD",
        code: "NZD",
        name: "NZD",
        market: { code: "CASH" },
      })
    })

    test("sorts matching currency first", () => {
      const existing: any[] = []
      const currencies = ["AUD", "NZD", "USD"]
      const result = buildAllCashBalances(existing, currencies, "NZD")
      expect(result[0].code).toBe("NZD")
    })
  })

  describe("buildDefaultCashAsset", () => {
    test("returns first matching cash asset as settlement option", () => {
      const filtered = [
        { id: "c1", code: "NZD", name: "NZD", market: { code: "CASH" } },
      ]
      const result = buildDefaultCashAsset(filtered, "NZD")
      expect(result).toEqual({
        value: "c1",
        label: "NZD",
        currency: "NZD",
        market: "CASH",
      })
    })

    test("returns synthetic fallback when no match", () => {
      const result = buildDefaultCashAsset([], "GBP")
      expect(result).toEqual({
        value: "cash:GBP",
        label: "GBP Cash",
        currency: "GBP",
        market: "CASH",
      })
    })
  })

  describe("resolveBrokerSettlementAccount", () => {
    const brokers = [
      {
        id: "b1",
        name: "Broker1",
        settlementAccounts: [
          { currencyCode: "USD", accountId: "a1" },
          { currencyCode: "NZD", accountId: "a2" },
        ],
      },
    ]
    const allBankAccounts = [
      {
        id: "a1",
        code: "SCB-USD",
        name: "SCB USD",
        market: { code: "PRIVATE" },
        priceSymbol: "USD",
      },
      {
        id: "a2",
        code: "KIWI-NZD",
        name: "Kiwi NZD",
        market: { code: "PRIVATE" },
        priceSymbol: "NZD",
      },
    ]

    test("resolves settlement account for broker and currency", () => {
      const result = resolveBrokerSettlementAccount({
        brokerId: "b1",
        tradeCurrency: "USD",
        brokers: brokers as any,
        allBankAccounts,
      })
      expect(result).toEqual({
        value: "a1",
        label: "SCB USD (USD)",
        currency: "USD",
        market: "PRIVATE",
      })
    })

    test("returns null when broker not found", () => {
      const result = resolveBrokerSettlementAccount({
        brokerId: "unknown",
        tradeCurrency: "USD",
        brokers: brokers as any,
        allBankAccounts,
      })
      expect(result).toBeNull()
    })

    test("falls back to first settlement account when no currency match", () => {
      const result = resolveBrokerSettlementAccount({
        brokerId: "b1",
        tradeCurrency: "GBP",
        brokers: brokers as any,
        allBankAccounts,
      })
      expect(result).toEqual({
        value: "a1",
        label: "SCB USD (USD)",
        currency: "USD",
        market: "PRIVATE",
      })
    })

    test("returns null when bank account not found", () => {
      const result = resolveBrokerSettlementAccount({
        brokerId: "b1",
        tradeCurrency: "USD",
        brokers: brokers as any,
        allBankAccounts: [], // No bank accounts
      })
      expect(result).toBeNull()
    })

    test("returns null when broker has empty settlementAccounts", () => {
      const emptyBrokers = [{ id: "b2", name: "Empty", settlementAccounts: [] }]
      const result = resolveBrokerSettlementAccount({
        brokerId: "b2",
        tradeCurrency: "USD",
        brokers: emptyBrokers as any,
        allBankAccounts,
      })
      expect(result).toBeNull()
    })
  })

  describe("resolveBrokerCashAssetId", () => {
    // IBRK has no explicit mapping (the real-world case for brokers created
    // before settlement mappings existed); SCB has an explicit one.
    const brokers = [
      { id: "ibrk", name: "IBRK", settlementAccounts: [] },
      {
        id: "scb",
        name: "SCB",
        settlementAccounts: [{ currencyCode: "USD", accountId: "scb-usd-id" }],
      },
    ]
    // Asset codes carry an owner-id prefix, as the API returns them.
    const accountAssets = [
      {
        id: "ibrk-usd-id",
        code: "2xstJu-9QzaiX_Ou1U2Ssw.IBRK-USD",
        name: "IBRK USD",
        market: { code: "PRIVATE" },
      },
      {
        id: "scb-usd-id",
        code: "2xstJu-9QzaiX_Ou1U2Ssw.SCB-USD",
        name: "SCB USD Trade Account",
        market: { code: "PRIVATE" },
      },
    ]

    test("uses the explicit settlement mapping when present", () => {
      expect(
        resolveBrokerCashAssetId({
          brokerId: "scb",
          currency: "USD",
          brokers: brokers as any,
          accountAssets: accountAssets as any,
        }),
      ).toBe("scb-usd-id")
    })

    test("falls back to the broker's own {code}-{ccy} cash line by convention", () => {
      expect(
        resolveBrokerCashAssetId({
          brokerId: "ibrk",
          currency: "USD",
          brokers: brokers as any,
          accountAssets: accountAssets as any,
        }),
      ).toBe("ibrk-usd-id")
    })

    test("returns null when no broker selected", () => {
      expect(
        resolveBrokerCashAssetId({
          brokerId: undefined,
          currency: "USD",
          brokers: brokers as any,
          accountAssets: accountAssets as any,
        }),
      ).toBeNull()
    })

    test("returns null when no account matches the convention", () => {
      expect(
        resolveBrokerCashAssetId({
          brokerId: "ibrk",
          currency: "SGD", // no IBRK-SGD account exists
          brokers: brokers as any,
          accountAssets: accountAssets as any,
        }),
      ).toBeNull()
    })
  })

  describe("brokerHasSettlementForCurrency", () => {
    const brokers = [
      {
        id: "b1",
        name: "Broker1",
        settlementAccounts: [{ currencyCode: "USD", accountId: "a1" }],
      },
    ]

    test("returns true when broker has settlement for currency", () => {
      expect(
        brokerHasSettlementForCurrency({
          brokerId: "b1",
          tradeCurrency: "USD",
          brokers: brokers as any,
        }),
      ).toBe(true)
    })

    test("returns false when no settlement for currency", () => {
      expect(
        brokerHasSettlementForCurrency({
          brokerId: "b1",
          tradeCurrency: "GBP",
          brokers: brokers as any,
        }),
      ).toBe(false)
    })

    test("returns false when broker not found", () => {
      expect(
        brokerHasSettlementForCurrency({
          brokerId: "unknown",
          tradeCurrency: "USD",
          brokers: brokers as any,
        }),
      ).toBe(false)
    })
  })

  describe("brokersOfferedForTrade", () => {
    const active = { id: "ib", name: "IB", settlementAccounts: [] }
    const unmarked = { id: "scb", name: "SCB", settlementAccounts: [] }
    const inactive = {
      id: "dbs",
      name: "DBS",
      active: false,
      settlementAccounts: [],
    }
    const brokers = [active, { ...unmarked }, inactive]

    test("leaves out a deactivated broker", () => {
      expect(
        brokersOfferedForTrade(brokers, undefined).map((b) => b.id),
      ).toEqual(["ib", "scb"])
    })

    test("keeps a deactivated broker the trade already names", () => {
      expect(brokersOfferedForTrade(brokers, "dbs").map((b) => b.id)).toEqual([
        "ib",
        "scb",
        "dbs",
      ])
    })
  })

  describe("heldQuantityForBroker", () => {
    const brokers = [
      { id: "dbs", name: "DBS" },
      { id: "ib", name: "IB" },
    ]
    const held = { DBS: 367, IB: 47 }

    test("returns the broker's held quantity", () => {
      expect(heldQuantityForBroker(held, "dbs", brokers as any)).toBe(367)
    })

    test("returns undefined when no broker is selected", () => {
      expect(heldQuantityForBroker(held, undefined, brokers as any)).toBe(
        undefined,
      )
    })

    test("returns undefined when held is missing", () => {
      expect(heldQuantityForBroker(undefined, "dbs", brokers as any)).toBe(
        undefined,
      )
    })

    test("returns undefined when the broker holds none", () => {
      expect(heldQuantityForBroker({ DBS: 367 }, "ib", brokers as any)).toBe(
        undefined,
      )
    })
  })

  describe("singleHeldBrokerId", () => {
    const brokers = [
      { id: "dbs", name: "DBS" },
      { id: "ib", name: "IB" },
    ]

    test("returns the broker id when held at exactly one brokerage", () => {
      expect(singleHeldBrokerId({ DBS: 367 }, brokers as any)).toBe("dbs")
    })

    test("returns undefined when held at multiple brokerages", () => {
      expect(
        singleHeldBrokerId({ DBS: 367, IB: 47 }, brokers as any),
      ).toBeUndefined()
    })

    test("returns undefined when held is empty or missing", () => {
      expect(singleHeldBrokerId({}, brokers as any)).toBeUndefined()
      expect(singleHeldBrokerId(undefined, brokers as any)).toBeUndefined()
    })

    test("returns undefined when the single broker name is unknown", () => {
      expect(singleHeldBrokerId({ Unknown: 5 }, brokers as any)).toBeUndefined()
    })
  })

  describe("resolveSellableQuantity", () => {
    const brokers = [
      { id: "dbs", name: "DBS" },
      { id: "ib", name: "IB" },
    ]
    const held = { DBS: 40, IB: 10 }

    test("returns the selected broker's held quantity", () => {
      expect(
        resolveSellableQuantity({
          held,
          brokerId: "dbs",
          brokers: brokers as any,
          quantity: 50,
        }),
      ).toBe(40)
    })

    test("falls back to the whole-holding total when no broker is selected", () => {
      expect(
        resolveSellableQuantity({
          held,
          brokerId: undefined,
          brokers: brokers as any,
          quantity: 50,
        }),
      ).toBe(50)
    })

    test("returns 0 when the selected broker holds none", () => {
      expect(
        resolveSellableQuantity({
          held: { DBS: 0 },
          brokerId: "dbs",
          brokers: brokers as any,
          quantity: 50,
        }),
      ).toBe(0)
    })

    test("falls back to the total when held has no entry for the broker", () => {
      expect(
        resolveSellableQuantity({
          held: { DBS: 40 },
          brokerId: "ib",
          brokers: brokers as any,
          quantity: 50,
        }),
      ).toBe(50)
    })

    test("prefers currentPositionQuantity over quantity when no held match", () => {
      expect(
        resolveSellableQuantity({
          brokers: brokers as any,
          currentPositionQuantity: 25,
          quantity: 50,
        }),
      ).toBe(25)
    })
  })

  describe("computeResultingPositionWeight", () => {
    test("adds a BUY to an existing holding against a fixed portfolio value", () => {
      // 100 held @ 10 in a 10,000 portfolio = 10%. Buying 50 more takes the
      // position to 150 * 10 = 1,500 of the same 10,000 = 15%.
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: 50,
          tradeType: "BUY",
          price: 10,
          portfolioMarketValue: 10000,
        }),
      ).toBeCloseTo(15, 6)
    })

    test("subtracts a SELL from an existing holding", () => {
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: 50,
          tradeType: "SELL",
          price: 10,
          portfolioMarketValue: 10000,
        }),
      ).toBeCloseTo(5, 6)
    })

    test("selling the whole holding lands on 0%", () => {
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: 100,
          tradeType: "SELL",
          price: 10,
          portfolioMarketValue: 10000,
        }),
      ).toBe(0)
    })

    test("a new position grows the portfolio it is weighed against", () => {
      // No holding yet: the buy is funded from outside, so 1,000 of new value
      // in a 10,000 portfolio is 1000/11000 — matching the sizing helper.
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 0,
          tradeQuantity: 100,
          tradeType: "BUY",
          price: 10,
          portfolioMarketValue: 10000,
        }),
      ).toBeCloseTo((1000 / 11000) * 100, 6)
    })

    test("converts the trade-currency price to base via fxRate", () => {
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: 0,
          tradeType: "BUY",
          price: 10,
          portfolioMarketValue: 10000,
          fxRate: 2,
        }),
      ).toBeCloseTo(20, 6)
    })

    test("returns null without a price or a portfolio to weigh against", () => {
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: 10,
          tradeType: "BUY",
          price: 0,
          portfolioMarketValue: 10000,
        }),
      ).toBeNull()
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: 10,
          tradeType: "BUY",
          price: 10,
          portfolioMarketValue: 0,
        }),
      ).toBeNull()
    })

    test("round-trips the existing-holding target weight it was sized from", () => {
      const sized = calculateQuantityFromTargetWeight(15, 10, 10, 10000)!
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: sized.quantity,
          tradeType: sized.tradeType,
          price: 10,
          portfolioMarketValue: 10000,
        }),
      ).toBeCloseTo(15, 6)
    })

    test("round-trips a SELL-side target weight", () => {
      const sized = calculateQuantityFromTargetWeight(4, 10, 10, 10000)!
      expect(sized.tradeType).toBe("SELL")
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 100,
          tradeQuantity: sized.quantity,
          tradeType: sized.tradeType,
          price: 10,
          portfolioMarketValue: 10000,
        }),
      ).toBeCloseTo(4, 6)
    })

    test("round-trips the new-position target weight it was sized from", () => {
      const sized = calculateNewPositionQuantityFromTargetWeight(70, 10, 30000)!
      expect(
        computeResultingPositionWeight({
          currentPositionQuantity: 0,
          tradeQuantity: sized.quantity,
          tradeType: sized.tradeType,
          price: 10,
          portfolioMarketValue: 30000,
        }),
      ).toBeCloseTo(70, 6)
    })
  })
})

describe("target weight never sizes a trade to zero shares", () => {
  // 0.09% of 226,000 is about 203 — less than half a share at 1,000.
  test("a small step up buys one share", () => {
    expect(calculateQuantityFromTargetWeight(15, 14.91, 1000, 226000)).toEqual({
      quantity: 1,
      tradeType: "BUY",
    })
  })

  test("a small step down sells one share", () => {
    expect(
      calculateQuantityFromTargetWeight(14.8, 14.91, 1000, 226000),
    ).toEqual({ quantity: 1, tradeType: "SELL" })
  })

  // The target box shows the current weight to two decimals.
  test("the current weight, as shown, trades nothing", () => {
    expect(
      calculateQuantityFromTargetWeight(14.91, 14.9134, 1000, 226000)?.quantity,
    ).toBe(0)
  })

  test("a small new position buys one share", () => {
    expect(
      calculateNewPositionQuantityFromTargetWeight(0.01, 1000, 10000)?.quantity,
    ).toBe(1)
  })
})

describe("rescaleCashAmount", () => {
  type Saved = Parameters<typeof rescaleCashAmount>[0]
  const sgd = (tradeAmount: number, cashAmount: number): Saved => ({
    tradeAmount,
    cashAmount,
    tradeCurrency: { code: "USD" },
    cashCurrency: "SGD",
  })
  const usd = (tradeAmount: number, cashAmount: number): Saved => ({
    ...sgd(tradeAmount, cashAmount),
    cashCurrency: "USD",
  })

  it("keeps the saved cash in another currency when the amount is unchanged", () => {
    expect(rescaleCashAmount(sgd(200, -270), 200)).toBe(-270)
  })

  it("moves cash in another currency with the amount at the settled rate", () => {
    expect(rescaleCashAmount(sgd(200, -270), 300)).toBe(-405)
  })

  it("settles a same-currency trade for its amount", () => {
    expect(rescaleCashAmount(usd(200, -200), 300)).toBe(-300)
  })

  it("puts right a same-currency trade saved with the wrong cash", () => {
    expect(rescaleCashAmount(usd(400, -200), 400)).toBe(-400)
  })

  it("keeps a credit positive", () => {
    expect(rescaleCashAmount(usd(200, 200), 50)).toBe(50)
  })

  it("rounds to cents", () => {
    expect(rescaleCashAmount(sgd(3, -1), 1)).toBe(-0.33)
  })

  it("leaves the cash to be worked out when nothing was saved", () => {
    expect(rescaleCashAmount(sgd(0, 0), 100)).toBe(0)
    expect(rescaleCashAmount(usd(100, 0), 200)).toBe(0)
  })
})
