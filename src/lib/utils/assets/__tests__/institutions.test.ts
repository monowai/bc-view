import {
  choiceLabel,
  cleanInstitutionName,
  institutionChoices,
} from "@lib/assets/institutions"
import { makeInstitution } from "@test-fixtures/institution"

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
