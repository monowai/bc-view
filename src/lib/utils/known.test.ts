import {
  addKnown,
  compareKnown,
  lessKnown,
  namesOfUnknown,
  notKnownNote,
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

describe("naming what is missing", () => {
  const slices = [
    { label: "Alpha", value: 1 },
    { label: "Beta", value: null },
    { label: "Gamma", value: null },
  ]

  it("lists the labels of the values not known", () => {
    expect(namesOfUnknown(slices)).toEqual(["Beta", "Gamma"])
  })

  it("says so in words, and nothing when all are known", () => {
    expect(notKnownNote(["Beta", "Gamma"])).toBe(
      "Value not known, so not drawn: Beta, Gamma",
    )
    expect(notKnownNote([])).toBeNull()
  })
})
