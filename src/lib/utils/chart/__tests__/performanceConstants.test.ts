import { percentOfCost } from "../performanceConstants"

describe("percentOfCost", () => {
  it("is the gain as a percent of what was put in", () => {
    expect(percentOfCost(25, 100)).toBe("25.0%")
  })

  it("is a dash when either is not known, or no more went in than came out", () => {
    expect(percentOfCost(null, 100)).toBe("–")
    expect(percentOfCost(25, null)).toBe("–")
    expect(percentOfCost(25, 0)).toBe("–")
    expect(percentOfCost(25, -100)).toBe("–")
  })
})
