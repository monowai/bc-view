import React from "react"
import { renderHook, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"
import {
  useDisplayCurrencyConversion,
  useCurrencies,
} from "../useDisplayCurrencyConversion"
import { forgetFxRates } from "@hooks/useFxRate"
import { Currency, Portfolio } from "types/beancounter"

// Isolated SWR cache so a malformed /api/currencies payload in one test does
// not leak into others via the shared module-level cache.
function isolatedWrapper({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  return React.createElement(
    SWRConfig,
    { value: { provider: () => new Map() } },
    children,
  )
}

jest.mock("@lib/holdings/holdingState", () => ({
  useHoldingState: jest.fn(),
}))
import { useHoldingState } from "@lib/holdings/holdingState"

const mockUseHoldingState = useHoldingState as jest.MockedFunction<
  typeof useHoldingState
>

const mockFetch = jest.fn()
global.fetch = mockFetch

const USD: Currency = {
  code: "USD",
  name: "US Dollar",
  symbol: "$",
} as Currency
const NZD: Currency = {
  code: "NZD",
  name: "NZ Dollar",
  symbol: "NZ$",
} as Currency
const GBP: Currency = {
  code: "GBP",
  name: "Pound",
  symbol: "£",
} as Currency

const portfolio = {
  currency: USD,
  base: NZD,
} as Portfolio

type DisplayMode = "PORTFOLIO" | "BASE" | "TRADE" | "CUSTOM"

function withDisplay(mode: DisplayMode, customCode?: string): void {
  mockUseHoldingState.mockReturnValue({
    displayCurrency: { mode, customCode },
  } as ReturnType<typeof useHoldingState>)
}

describe("useDisplayCurrencyConversion", () => {
  beforeEach(() => {
    forgetFxRates()
    mockUseHoldingState.mockReset()
    mockFetch.mockReset()
  })

  it("PORTFOLIO mode returns portfolio.currency, sync rate of 1", () => {
    withDisplay("PORTFOLIO")

    const { result } = renderHook(() =>
      useDisplayCurrencyConversion({ sourceCurrency: USD, portfolio }),
    )

    expect(result.current.currencyCode).toBe("USD")
    expect(result.current.currencySymbol).toBe("$")
    expect(result.current.convert(100)).toBe(100)
    expect(result.current.isCustomCurrency).toBe(false)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("BASE mode returns portfolio.base", async () => {
    withDisplay("BASE")

    const { result } = renderHook(() =>
      // sourceCurrency NZD = portfolio.base NZD → sync rate of 1
      useDisplayCurrencyConversion({ sourceCurrency: NZD, portfolio }),
    )

    expect(result.current.currencyCode).toBe("NZD")
    await waitFor(() => {
      expect(result.current.convert(100)).toBe(100)
    })
  })

  it("TRADE mode returns sourceCurrency", () => {
    withDisplay("TRADE")

    const { result } = renderHook(() =>
      useDisplayCurrencyConversion({ sourceCurrency: GBP, portfolio }),
    )

    expect(result.current.currencyCode).toBe("GBP")
    expect(result.current.currencySymbol).toBe("£")
    expect(result.current.convert(100)).toBe(100)
  })

  it("falls back to sourceCurrency when sourceCurrency is undefined", () => {
    withDisplay("TRADE")

    const { result } = renderHook(() =>
      useDisplayCurrencyConversion({ sourceCurrency: undefined, portfolio }),
    )

    expect(result.current.currencyCode).toBe("")
    expect(result.current.currencySymbol).toBe("$")
  })

  it("converts to not known when the pair has no rate, never at 1", async () => {
    withDisplay("PORTFOLIO")
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: { rates: {} } }),
    })

    const { result } = renderHook(() =>
      useDisplayCurrencyConversion({
        sourceCurrency: { code: "XXX", name: "No rate", symbol: "X" },
        portfolio,
      }),
    )

    await waitFor(() => expect(result.current.convert(100)).toBeNull())
    // Nothing is nothing in any currency.
    expect(result.current.convert(0)).toBe(0)
  })

  it("fetches FX rate when source and target currencies differ", async () => {
    withDisplay("PORTFOLIO") // target = portfolio.currency = USD; source = NZD
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          data: { rates: { "NZD:USD": { rate: 0.6 } } },
        }),
    })

    const { result } = renderHook(() =>
      useDisplayCurrencyConversion({ sourceCurrency: NZD, portfolio }),
    )

    await waitFor(() => {
      expect(result.current.convert(100)).toBeCloseTo(60, 5)
    })
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/fx",
      expect.objectContaining({ method: "POST" }),
    )
  })

  it("keeps the amount in its own currency, so labelled, until it is converted", async () => {
    withDisplay("PORTFOLIO")
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ data: { rates: { "NZD:USD": { rate: 0.6 } } } }),
    })
    const seen: string[] = []

    renderHook(() => {
      const shown = useDisplayCurrencyConversion({
        sourceCurrency: NZD,
        portfolio,
      })
      seen.push(
        `${shown.currencySymbol}${shown.convert(100)} ${shown.currencyCode}`,
      )
    })

    await waitFor(() => expect(seen).toContain("$60 USD"))
    expect([...new Set(seen)]).toEqual(["NZ$100 NZD", "$60 USD"])
  })

  it("CUSTOM mode fetches currencies list and uses matching code", async () => {
    withDisplay("CUSTOM", "GBP")
    // Currencies fetch
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: [USD, NZD, GBP] }),
    })
    // FX fetch (USD → GBP)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          data: { rates: { "USD:GBP": { rate: 0.79 } } },
        }),
    })

    const { result } = renderHook(() =>
      useDisplayCurrencyConversion({ sourceCurrency: USD, portfolio }),
    )

    await waitFor(() => {
      expect(result.current.currencyCode).toBe("GBP")
    })
    expect(result.current.isCustomCurrency).toBe(true)
  })

  it("does not throw when /api/currencies returns a non-array payload", async () => {
    withDisplay("CUSTOM", "GBP")
    // Malformed payload: data is an object, not an array. Was crashing with
    // "t.find is not a function" (BC-VIEW-3Q).
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { unexpected: "shape" } }),
    })

    const { result } = renderHook(
      () => useDisplayCurrencyConversion({ sourceCurrency: USD, portfolio }),
      { wrapper: isolatedWrapper },
    )

    // Falls back to sourceCurrency (rate 1) instead of throwing.
    await waitFor(() => {
      expect(result.current.currencyCode).toBe("USD")
    })
    expect(result.current.convert(100)).toBe(100)
  })
})

// useCurrencies has a module-scoped cache so it's stateful across tests; the
// assertion below targets only post-fetch state (the cache will already be
// populated from earlier tests in this file in many cases — that's fine, the
// hook should still return the populated list and report isLoading false).
describe("useCurrencies", () => {
  beforeEach(() => {
    mockFetch.mockReset()
    // If cache is empty, this fetch satisfies the first call. If cache is
    // populated from an earlier test, the hook short-circuits and this is
    // unused.
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [USD, NZD] }),
    })
  })

  it("eventually exposes a non-empty currency list and isLoading=false", async () => {
    const { result } = renderHook(() => useCurrencies())

    await waitFor(() => {
      expect(result.current.currencies.length).toBeGreaterThan(0)
      expect(result.current.isLoading).toBe(false)
    })
  })

  it("returns [] when the payload is a non-array object", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { unexpected: "shape" } }),
    })

    const { result } = renderHook(() => useCurrencies(), {
      wrapper: isolatedWrapper,
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(Array.isArray(result.current.currencies)).toBe(true)
    expect(result.current.currencies).toHaveLength(0)
  })
})
