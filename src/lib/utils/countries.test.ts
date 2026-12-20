import { COUNTRIES, countryName } from "@lib/countries"

describe("countryName", () => {
  it("names a country by its ISO code", () => {
    expect(countryName("SG")).toBe("Singapore")
    expect(countryName("GB")).toBe("United Kingdom")
  })

  it("falls back to the code it cannot name", () => {
    expect(countryName("QX")).toBe("QX")
    expect(countryName("not a code")).toBe("not a code")
  })
})

describe("COUNTRIES", () => {
  it("offers every country by name, A to Z, each code once", () => {
    const names = COUNTRIES.map((c) => c.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length)
    expect(COUNTRIES).toContainEqual({ code: "NZ", name: "New Zealand" })
    expect(COUNTRIES.every((c) => /^[A-Z]{2}$/.test(c.code))).toBe(true)
  })
})
