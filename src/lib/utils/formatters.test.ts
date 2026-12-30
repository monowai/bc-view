import {
  countOf,
  signClass,
  signTone,
  formatSignedMoney,
  amountOrBlank,
  formatCompact,
  formatCompactBare,
  formatCompactSymbol,
  formatDate,
  formatFxRate,
  formatQuantity,
  formatShare,
  formatSignedPercent,
  formatWholePercent,
  localIsoDate,
  parseAmountOrBlank,
  roundOrUndefined,
  signOf,
  todayIso,
} from "./formatters"
import { LOCAL_MIDNIGHT_EDGES, pinDate } from "@test-fixtures/clock"

describe("todayIso", () => {
  afterEach(() => jest.useRealTimers())

  it.each(LOCAL_MIDNIGHT_EDGES)(
    "is the local calendar date at %i:%i",
    (hour, minute) => {
      pinDate(new Date(2026, 9, 21, hour, minute))
      expect(todayIso()).toBe("2026-10-21")
    },
  )
})

describe("localIsoDate", () => {
  it.each(LOCAL_MIDNIGHT_EDGES)(
    "formats a date by its local fields at %i:%i",
    (hour, minute) => {
      expect(localIsoDate(new Date(2026, 0, 5, hour, minute))).toBe(
        "2026-01-05",
      )
    },
  )
})

describe("formatDate", () => {
  // Locale decides ordering ("4 Aug 2026" vs "Aug 4, 2026"), so assert on the
  // parts rather than a fixed arrangement.
  const formatted = (dateString: string): string => formatDate(dateString)

  it("renders the calendar date named by a date-only string", () => {
    expect(formatted("2026-08-04")).toMatch(/Aug/)
    expect(formatted("2026-08-04")).toMatch(/4/)
    expect(formatted("2026-08-04")).toMatch(/2026/)
  })

  /**
   * `new Date("2026-08-04")` is midnight UTC, so west of UTC a naive
   * toLocaleDateString renders the 3rd. A "last checked" date must not report a
   * day early for anyone in the Americas.
   */
  it("does not shift a date-only string backwards in timezones west of UTC", () => {
    const inNewYork = formatDate("2026-08-04", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "America/New_York",
    })
    // An explicit timeZone option is honoured as the caller asked - so this one
    // does land on the 3rd. (Day-of-month asserted with a word boundary: locale
    // decides "Aug 3, 2026" vs "3 Aug 2026".)
    expect(inNewYork).toMatch(/Aug/)
    expect(inNewYork).toMatch(/\b3\b/)

    // ...but the default path pins date-only values to the calendar date.
    expect(formatted("2026-08-04")).toMatch(/\b4\b/)
    expect(formatted("2026-08-04")).not.toMatch(/\b3\b/)
  })

  it("leaves values that carry a time to be converted normally", () => {
    // Not date-only, so no UTC pinning - just assert it formats without throwing
    // and still names the right month and year.
    const result = formatDate("2026-08-04T12:00:00Z")
    expect(result).toMatch(/Aug/)
    expect(result).toMatch(/2026/)
  })
})

describe("formatCompact", () => {
  it("uses the currency it was given, not a bare dollar", () => {
    // A plan held in SGD was charted as "$2.14M", which reads as USD and
    // understates the figure by about a third.
    expect(formatCompact(2_140_000, "SGD")).toBe("S$2.14M")
    expect(formatCompact(180_000, "NZD")).toBe("NZ$180K")
    expect(formatCompact(950, "GBP")).toBe("£950")
  })

  it("falls back to a plain dollar with no currency", () => {
    expect(formatCompact(1_500_000)).toBe("$1.50M")
  })

  it("keeps the sign on negative amounts", () => {
    expect(formatCompact(-2_000_000, "SGD")).toBe("-S$2.00M")
    expect(formatCompact(-4_500, "SGD")).toBe("-S$5K")
  })

  it("switches scale at a million and a thousand", () => {
    expect(formatCompact(1_000_000, "USD")).toBe("$1.00M")
    expect(formatCompact(999, "USD")).toBe("$999")
    expect(formatCompact(1_000, "USD")).toBe("$1K")
  })

  it("never prints a four-digit K", () => {
    // 999,999 / 1,000 rounds to 1000, so the naive form said "$1000K" — a
    // number the reader has to divide by a thousand to understand. An earlier
    // version of this test asserted that as correct.
    expect(formatCompact(999_999, "USD")).toBe("$1.00M")
    expect(formatCompact(999_500, "USD")).toBe("$1.00M")
    expect(formatCompact(999_499, "USD")).toBe("$999K")
    expect(formatCompactBare(999_999)).toBe("1.0M")
    expect(formatCompactBare(999_499)).toBe("999K")
  })

  it("renders zero without a sign", () => {
    expect(formatCompact(0, "SGD")).toBe("S$0")
  })
})

describe("formatCompactSymbol", () => {
  it("takes a display symbol as served, and the decimals at millions", () => {
    expect(formatCompactSymbol(2_140_000, "RM", 1)).toBe("RM2.1M")
    expect(formatCompactSymbol(2_140_000, "RM")).toBe("RM2.14M")
    expect(formatCompactSymbol(65_000, "$", 1)).toBe("$65K")
    expect(formatCompactSymbol(950, "$", 1)).toBe("$950")
  })

  it("puts the sign before the symbol (the chart copy printed $-5K)", () => {
    expect(formatCompactSymbol(-4_500, "$", 1)).toBe("-$5K")
    expect(formatCompactSymbol(-1_200_000, "$", 1)).toBe("-$1.2M")
  })

  it("never prints 1000K (the chart copy did at 999,999)", () => {
    expect(formatCompactSymbol(999_999, "$", 1)).toBe("$1.0M")
  })
})

describe("formatCompactBare", () => {
  it("drops the symbol — axis gridlines repeat it for nothing", () => {
    expect(formatCompactBare(2_140_000)).toBe("2.1M")
    expect(formatCompactBare(180_000)).toBe("180K")
    expect(formatCompactBare(950)).toBe("950")
    expect(formatCompactBare(-1_200_000)).toBe("-1.2M")
  })
})

describe("formatQuantity", () => {
  it("shows whole units bare and fractional units to at most 4dp", () => {
    expect(formatQuantity(100)).toBe((100).toLocaleString())
    expect(formatQuantity(1.5)).toBe((1.5).toLocaleString())
    expect(formatQuantity(0.123456)).toBe(
      (0.1235).toLocaleString(undefined, { maximumFractionDigits: 4 }),
    )
  })
})

describe("formatSignedPercent", () => {
  it("prefixes a gain with a plus sign", () => {
    expect(formatSignedPercent(0.16)).toBe("+16.00%")
  })

  it("keeps the minus sign of a loss", () => {
    expect(formatSignedPercent(-0.0237)).toBe("-2.37%")
  })

  it("shows zero without a sign", () => {
    expect(formatSignedPercent(0)).toBe("0.00%")
  })
})

describe("signOf", () => {
  it("leads a gain with plus, a loss with minus and zero with nothing", () => {
    expect(signOf(12.5)).toBe("+")
    expect(signOf(-0.01)).toBe("-")
    expect(signOf(0)).toBe("")
  })
})

describe("formatFxRate", () => {
  it("quotes a rate to four decimals", () => {
    expect(formatFxRate(1.7)).toBe("1.7000")
    expect(formatFxRate(0.584795)).toBe("0.5848")
  })
})

describe("formatWholePercent", () => {
  it.each([
    [0, "0%"],
    [0.3, "<1%"],
    [0.5, "1%"],
    [17.4, "17%"],
    [99.4, "99%"],
    [99.7, ">99%"],
    [100, "100%"],
  ])("formats %d as %s", (value, expected) => {
    expect(formatWholePercent(value)).toBe(expected)
  })
})

describe("formatShare", () => {
  it.each([
    [170, 1000, "17%"],
    [3, 1000, "<1%"],
    [997, 1000, ">99%"],
  ])("formats %d of %d as %s", (count, total, expected) => {
    expect(formatShare(count, total)).toBe(expected)
  })
})

describe("emptied MathInput values", () => {
  it("keeps an emptied amount blank as text and back", () => {
    expect(amountOrBlank(undefined)).toBe("")
    expect(amountOrBlank(0)).toBe("0")
    expect(amountOrBlank(12.5)).toBe("12.5")
    expect(parseAmountOrBlank("")).toBe("")
    expect(parseAmountOrBlank("12.5")).toBe(12.5)
  })

  it("rounds a value and leaves an emptied one undefined", () => {
    expect(roundOrUndefined(undefined)).toBeUndefined()
    expect(roundOrUndefined(64.6)).toBe(65)
  })
})

describe("countOf", () => {
  it("names one thing in the singular and any other count in the plural", () => {
    expect(countOf(1, "line")).toBe("1 line")
    expect(countOf(0, "line")).toBe("0 lines")
    expect(countOf(3, "card")).toBe("3 cards")
  })
})

describe("signClass", () => {
  it("colours a good figure as a gain, a bad one as a loss, and a flat one neutral", () => {
    expect(signClass(5)).toBe("text-gain")
    expect(signClass(-5)).toBe("text-loss")
    expect(signClass(0)).toBe("text-gray-900")
    expect(signClass(0, "text-gray-600")).toBe("text-gray-600")
  })
})

describe("signTone", () => {
  it("colours by the sign, and neither zero nor an unknown figure", () => {
    expect(signTone(5, "text-slate-600")).toBe("text-emerald-700")
    expect(signTone(-5, "text-slate-600")).toBe("text-red-600")
    expect(signTone(0, "text-slate-600")).toBe("text-slate-600")
    expect(signTone(null, "text-slate-600")).toBe("text-slate-600")
    expect(signTone(undefined, "text-slate-600")).toBe("text-slate-600")
  })
})

describe("formatSignedMoney", () => {
  it("leads a gain with a plus, a loss with a minus, and nothing with neither", () => {
    expect(formatSignedMoney(1234.5, "USD")).toBe("+$1,234.50")
    expect(formatSignedMoney(-1234.5, "USD")).toBe("-$1,234.50")
    expect(formatSignedMoney(0, "USD")).toBe("$0.00")
  })
})
