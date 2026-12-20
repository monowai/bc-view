import { adjacentRuns } from "@lib/adjacentRuns"

describe("adjacentRuns", () => {
  it("groups neighbours by key, in order, and never sorts", () => {
    expect(adjacentRuns(["a1", "a2", "b1", "a3"], (s) => s[0])).toEqual([
      { key: "a", items: ["a1", "a2"] },
      { key: "b", items: ["b1"] },
      { key: "a", items: ["a3"] },
    ])
  })

  it("has no runs for no items", () => {
    expect(adjacentRuns([], (s: string) => s)).toEqual([])
  })
})
