import {
  VALUATION_STALE_DAYS_DEFAULT,
  staleDaysToSave,
} from "@lib/user/valuationWindow"

describe("staleDaysToSave", () => {
  it("accepts a whole number of days from 1 to 365", () => {
    expect(staleDaysToSave(1)).toEqual({ ok: true, value: 1 })
    expect(staleDaysToSave(45)).toEqual({ ok: true, value: 45 })
    expect(staleDaysToSave(365)).toEqual({ ok: true, value: 365 })
  })

  it("sends nothing for a blank, leaving the server's window as it is", () => {
    expect(staleDaysToSave("")).toEqual({ ok: true, value: undefined })
  })

  it.each([0, -3, 366, 1.5])("refuses %s", (days) => {
    expect(staleDaysToSave(days)).toEqual({
      ok: false,
      error: "Revalue assets every 1 to 365 days",
    })
  })

  it("names the server's default for the placeholder", () => {
    expect(VALUATION_STALE_DAYS_DEFAULT).toBe(30)
  })
})
