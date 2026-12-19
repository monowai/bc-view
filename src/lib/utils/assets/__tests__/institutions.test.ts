import {
  assignInstitutions,
  canMerge,
  choiceLabel,
  cleanInstitutionName,
  defaultCountry,
  institutionGroups,
  institutionSections,
  needsCountryCount,
  mergeTargets,
  needsInstitutionTitle,
  pickedCount,
} from "@lib/assets/institutions"
import {
  makeAssetWithoutInstitution,
  makeInstitution,
} from "@test-fixtures/institution"

describe("cleanInstitutionName", () => {
  it("trims the name", () => {
    expect(cleanInstitutionName("  Example Bank ")).toBe("Example Bank")
  })

  it("is null for a blank name", () => {
    expect(cleanInstitutionName("   ")).toBeNull()
    expect(cleanInstitutionName("")).toBeNull()
  })
})

describe("institutionGroups", () => {
  const mine = makeInstitution({ id: "i1", name: "Zed", used: true })
  const sharedUsed = makeInstitution({
    id: "i2",
    name: "Mid",
    shared: true,
    used: true,
    country: "GB",
  })
  const sgA = makeInstitution({ id: "i3", name: "Beta" })
  const sgB = makeInstitution({ id: "i4", name: "Gamma", shared: true })
  const gb = makeInstitution({ id: "i5", name: "Alpha", country: "GB" })
  const nz = makeInstitution({ id: "i6", name: "Kiwi", country: "NZ" })
  const unplaced = makeInstitution({ id: "i7", name: "Old", country: null })

  const labelled = (
    groups: ReturnType<typeof institutionGroups>,
  ): [string, string[]][] =>
    groups.map((g) => [g.label, g.institutions.map((i) => i.id)])

  it("puts the used ones first, then one group per run of a country, labelled by its name", () => {
    expect(
      labelled(
        institutionGroups([mine, sharedUsed, sgA, sgB, gb, nz, unplaced]),
      ),
    ).toEqual([
      ["Used by you", ["i1", "i2"]],
      ["Singapore", ["i3", "i4"]],
      ["United Kingdom", ["i5"]],
      ["New Zealand", ["i6"]],
      ["No country", ["i7"]],
    ])
  })

  it("never sorts: a country that comes back later is a group of its own", () => {
    expect(labelled(institutionGroups([gb, sgA, nz, sgB]))).toEqual([
      ["United Kingdom", ["i5"]],
      ["Singapore", ["i3"]],
      ["New Zealand", ["i6"]],
      ["Singapore", ["i4"]],
    ])
  })

  it("has no group for none", () => {
    expect(institutionGroups([])).toEqual([])
  })
})

describe("defaultCountry", () => {
  it("is the country of the first one the user does not use, which svc-data puts the asset's country on", () => {
    expect(
      defaultCountry([
        makeInstitution({ used: true, country: "GB" }),
        makeInstitution({ id: "i2", country: "NZ" }),
      ]),
    ).toBe("NZ")
  })

  it("is empty when that one has no country, or there is none", () => {
    expect(defaultCountry([makeInstitution({ country: null })])).toBe("")
    expect(defaultCountry(undefined)).toBe("")
  })
})

describe("needsCountryCount", () => {
  it("counts those with no country", () => {
    expect(
      needsCountryCount([
        makeInstitution(),
        makeInstitution({ id: "i2", country: null }),
        makeInstitution({ id: "i3", country: null }),
      ]),
    ).toBe(2)
  })
})

describe("choiceLabel", () => {
  it("marks the user's own institution, and leaves a shared one bare", () => {
    expect(choiceLabel(makeInstitution({ name: "Mine" }))).toBe("Mine (yours)")
    expect(choiceLabel(makeInstitution({ name: "Big", shared: true }))).toBe(
      "Big",
    )
  })
})

describe("the manage page's rules", () => {
  const mine = makeInstitution({ id: "i1", name: "Zed" })
  const spare = makeInstitution({ id: "i3", name: "Beta" })
  const catalogue = makeInstitution({
    id: "i4",
    name: "Alpha",
    shared: true,
    editable: false,
  })
  const all = [mine, catalogue, spare]

  it("sets the user's own apart from the shared, each in the order sent", () => {
    expect(institutionSections(all)).toEqual({
      own: [mine, spare],
      shared: [catalogue],
    })
  })

  it("offers every other institution as a merge target, in the order sent", () => {
    expect(mergeTargets(all, mine)).toEqual([catalogue, spare])
  })

  it("merges only the user's own that they may change", () => {
    expect(canMerge(mine)).toBe(true)
    expect(canMerge({ ...mine, editable: false })).toBe(false)
    // An admin may rename or delete a shared one, never merge it away.
    expect(canMerge({ ...catalogue, editable: true })).toBe(false)
  })

  it("counts the rows an institution was picked for", () => {
    expect(pickedCount({})).toBe(0)
    expect(pickedCount({ a1: "i1", a2: "", a3: "i4" })).toBe(2)
  })

  it("words the home task in the singular and the plural", () => {
    expect(needsInstitutionTitle(1)).toBe("1 asset needs an institution")
    expect(needsInstitutionTitle(3)).toBe("3 assets need an institution")
  })
})

describe("assignInstitutions", () => {
  const savings = makeAssetWithoutInstitution()
  const fund = makeAssetWithoutInstitution({
    assetId: "a2",
    code: "FUNDX",
    name: "Example fund",
    category: "MUTUAL FUND",
    currency: "USD",
  })

  it("assigns each picked row and no other", async () => {
    const assign = jest.fn().mockResolvedValue(undefined)
    const result = await assignInstitutions(
      [savings, fund],
      { a1: "i1", a2: "" },
      assign,
    )
    expect(assign.mock.calls).toEqual([[savings, "i1"]])
    expect(result).toEqual({ errors: [], assignedIds: ["a1"] })
  })

  it("names the asset that failed with the reason, and still assigns the rest", async () => {
    const assign = jest
      .fn()
      .mockRejectedValueOnce(new Error("Not yours"))
      .mockResolvedValueOnce(undefined)
    const result = await assignInstitutions(
      [savings, fund],
      { a1: "i1", a2: "i4" },
      assign,
    )
    expect(result).toEqual({
      errors: ["Everyday savings: Not yours"],
      assignedIds: ["a2"],
    })
  })

  it("ignores a pick for an asset no longer listed", async () => {
    const assign = jest.fn().mockResolvedValue(undefined)
    const result = await assignInstitutions([fund], { a1: "i1" }, assign)
    expect(assign).not.toHaveBeenCalled()
    expect(result).toEqual({ errors: [], assignedIds: [] })
  })
})
