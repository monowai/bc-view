import { payDateOnOrAfter } from "@utils/trns/payDates"

describe("payDateOnOrAfter", () => {
  it("is this month's pay day while it has not passed", () => {
    expect(payDateOnOrAfter("2026-12-06", 25)).toBe("2026-12-25")
    expect(payDateOnOrAfter("2026-12-25", 25)).toBe("2026-12-25")
  })

  it("is next month's pay day once this month's has passed", () => {
    expect(payDateOnOrAfter("2026-12-26", 25)).toBe("2027-01-25")
  })

  it("falls on a shorter month's last day", () => {
    expect(payDateOnOrAfter("2027-02-10", 31)).toBe("2027-02-28")
    expect(payDateOnOrAfter("2028-02-10", 31)).toBe("2028-02-29")
    expect(payDateOnOrAfter("2026-11-30", 31)).toBe("2026-11-30")
  })

  it("restores the pay day in a longer month", () => {
    expect(payDateOnOrAfter("2027-03-01", 31)).toBe("2027-03-31")
  })
})
