import {
  cleanInstitutionName,
  institutionInput,
} from "@lib/assets/institutions"

describe("institutionInput", () => {
  it("sends the chosen institution's id", () => {
    expect(institutionInput("ACCOUNT", "i1")).toBe("i1")
  })

  it("sends an empty string to clear it, not nothing", () => {
    expect(institutionInput("MUTUAL FUND", "")).toBe("")
  })

  it("sends nothing for a category that has no institution, so it is left as it was", () => {
    expect(institutionInput("RE", "i1")).toBeUndefined()
    expect(institutionInput("POLICY", "")).toBeUndefined()
  })
})

describe("cleanInstitutionName", () => {
  it("trims the name", () => {
    expect(cleanInstitutionName("  Example Bank ")).toBe("Example Bank")
  })

  it("is null for a blank name", () => {
    expect(cleanInstitutionName("   ")).toBeNull()
    expect(cleanInstitutionName("")).toBeNull()
  })
})
