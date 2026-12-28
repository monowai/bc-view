import {
  addKnown,
  compareKnown,
  drawable,
  lessKnown,
  notDrawnNote,
  partOf,
  percentOf,
  sumKnown,
  timesKnown,
} from "./known"

describe("a sum with a part that is not known", () => {
  it("is not known, wherever the part stands", () => {
    expect(addKnown(5, null)).toBeNull()
    expect(addKnown(null, 5)).toBeNull()
    expect(sumKnown([1, null, 2])).toBeNull()
  })

  it("is the plain sum when every part is known, and 0 of nothing", () => {
    expect(sumKnown([1, 0, 2])).toBe(3)
    expect(sumKnown([])).toBe(0)
  })
})

describe("lessKnown", () => {
  it("is not known when either figure is not", () => {
    expect(lessKnown(null, 1)).toBeNull()
    expect(lessKnown(1, null)).toBeNull()
    expect(lessKnown(3, 1)).toBe(2)
  })
})

describe("partOf", () => {
  it("is not known when the part or the whole is not", () => {
    expect(partOf(null, 100)).toBeNull()
    expect(partOf(10, null)).toBeNull()
  })

  it("is a fraction of a positive whole, below zero for a part owed", () => {
    expect(partOf(25, 100)).toBe(0.25)
    expect(partOf(-25, 100)).toBe(-0.25)
  })

  it("is none of a whole of zero or less: nothing is a share of that", () => {
    expect(partOf(25, 0)).toBeNull()
    expect(partOf(25, -100)).toBeNull()
    expect(percentOf(0, 0)).toBeNull()
  })

  it("reads the same in percent", () => {
    expect(percentOf(25, 100)).toBe(25)
    expect(percentOf(null, 100)).toBeNull()
  })
})

describe("timesKnown", () => {
  it("is not known when either figure is not", () => {
    expect(timesKnown(null, 2)).toBeNull()
    expect(timesKnown(2, null)).toBeNull()
    expect(timesKnown(2, 3)).toBe(6)
  })
})

describe("compareKnown", () => {
  const sorted = (direction: "asc" | "desc"): (number | null)[] =>
    [2, null, -1, 0].sort((a, b) => compareKnown(a, b, direction))

  it("puts what is not known last, whichever way it sorts", () => {
    expect(sorted("asc")).toEqual([-1, 0, 2, null])
    expect(sorted("desc")).toEqual([2, 0, -1, null])
  })
})

describe("a chart of areas", () => {
  const alpha = { label: "Alpha", value: 1 }
  const beta = { label: "Beta", value: null }
  const gamma = { label: "Gamma", value: null }
  const cash = { label: "Cash", value: -5 }
  const empty = { label: "Empty", value: 0 }

  it("draws what is known and above zero", () => {
    expect(drawable([alpha, beta, cash, empty])).toEqual([alpha])
  })

  it("names what is not known", () => {
    expect(notDrawnNote([alpha, beta, gamma])).toBe(
      "Value not known, so not drawn: Beta, Gamma",
    )
  })

  it("names what is below zero, which has no area", () => {
    expect(notDrawnNote([alpha, cash])).toBe("Below zero, so not drawn: Cash")
    expect(notDrawnNote([beta, cash])).toBe(
      "Value not known, so not drawn: Beta. Below zero, so not drawn: Cash",
    )
  })

  it("has nothing to say when all is drawn, or worth nothing", () => {
    expect(notDrawnNote([alpha, empty])).toBeNull()
  })
})
