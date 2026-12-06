import { badgeCount } from "../badgeCount"

describe("badgeCount", () => {
  it("shows the count as is up to 99", () => {
    expect(badgeCount(99)).toBe("99")
  })

  it("caps larger counts at 99+", () => {
    expect(badgeCount(100)).toBe("99+")
  })
})
