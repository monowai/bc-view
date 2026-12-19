import {
  PRICE_HISTORY_LIMIT,
  latestPrices,
  priceHistoryRange,
  shownPricesText,
} from "@lib/assets/priceHistory"
import { makePricePoint } from "@test-fixtures/marketData"

describe("latestPrices", () => {
  const point = (
    priceDate: string,
    close = 1,
  ): ReturnType<typeof makePricePoint> => makePricePoint({ priceDate, close })

  it("lists the prices newest first, whatever order they arrive in", () => {
    const { shown } = latestPrices([
      point("2026-02-28"),
      point("2026-04-30"),
      point("2026-03-31"),
    ])
    expect(shown.map((p) => p.priceDate)).toEqual([
      "2026-04-30",
      "2026-03-31",
      "2026-02-28",
    ])
  })

  it("keeps only the latest, and says how many there were", () => {
    const prices = Array.from({ length: 30 }, (_, i) =>
      point(`2025-01-${String(i + 1).padStart(2, "0")}`, i),
    )
    const { shown, total } = latestPrices(prices)
    expect(PRICE_HISTORY_LIMIT).toBe(24)
    expect(shown).toHaveLength(24)
    expect(shown[0].priceDate).toBe("2025-01-30")
    expect(shown[23].priceDate).toBe("2025-01-07")
    expect(total).toBe(30)
  })

  it("is empty for no prices", () => {
    expect(latestPrices([])).toEqual({ shown: [], total: 0 })
  })

  it("leaves the list it was given alone", () => {
    const prices = [point("2026-01-01"), point("2026-02-01")]
    latestPrices(prices)
    expect(prices[0].priceDate).toBe("2026-01-01")
  })
})

describe("shownPricesText", () => {
  it("says nothing when every price is on show", () => {
    expect(shownPricesText(24, 24)).toBeNull()
    expect(shownPricesText(3, 3)).toBeNull()
  })

  it("says how many of how many are shown when the list is cut", () => {
    expect(shownPricesText(24, 30)).toBe("Showing the latest 24 of 30 prices.")
  })
})

describe("priceHistoryRange", () => {
  it("reaches ten years back from today", () => {
    expect(priceHistoryRange("2026-12-19")).toEqual({
      from: "2016-12-19",
      to: "2026-12-19",
    })
  })

  it("lands on a real day from a leap day", () => {
    expect(priceHistoryRange("2028-02-29")).toEqual({
      from: "2018-03-01",
      to: "2028-02-29",
    })
  })
})
