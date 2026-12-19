import {
  assignInstitutions,
  canMerge,
  choiceLabel,
  cleanInstitutionName,
  institutionChoices,
  institutionSections,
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

describe("institutionChoices", () => {
  const mine = makeInstitution({ id: "i1", name: "Zed", used: true })
  const sharedUsed = makeInstitution({
    id: "i2",
    name: "Mid",
    shared: true,
    used: true,
  })
  const spare = makeInstitution({ id: "i3", name: "Beta" })
  const catalogue = makeInstitution({ id: "i4", name: "Alpha", shared: true })

  it("splits the ones the user's assets name from the rest, each in the order sent", () => {
    expect(institutionChoices([mine, sharedUsed, spare, catalogue])).toEqual({
      used: [mine, sharedUsed],
      others: [spare, catalogue],
    })
  })

  it("never sorts: an order svc-data did not send is kept as it came", () => {
    expect(institutionChoices([catalogue, mine, spare, sharedUsed])).toEqual({
      used: [mine, sharedUsed],
      others: [catalogue, spare],
    })
  })

  it("is empty both ways for none", () => {
    expect(institutionChoices([])).toEqual({ used: [], others: [] })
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
