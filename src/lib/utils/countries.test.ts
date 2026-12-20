import { countryGroups, countryName } from "@lib/countries"
import { makeCountries, makeCountry } from "@test-fixtures/country"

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

describe("countryGroups", () => {
  const labelled = (
    groups: ReturnType<typeof countryGroups>,
  ): [string, string[]][] =>
    groups.map((g) => [g.label, g.countries.map((c) => c.code)])

  it("puts the user's own first, then one group per run of a continent, in svc-data's order", () => {
    expect(labelled(countryGroups(makeCountries()))).toEqual([
      ["Your country", ["SG"]],
      ["Asia", ["JP", "MY"]],
      ["Europe", ["GB"]],
      ["North America", ["US"]],
      ["Oceania", ["AU", "NZ"]],
    ])
  })

  it("never sorts: a continent that comes back later is a group of its own", () => {
    const oceania = makeCountry({ code: "NZ", continent: "Oceania" })
    const asia = makeCountry({ code: "JP" })
    expect(labelled(countryGroups([asia, oceania, asia]))).toEqual([
      ["Asia", ["JP"]],
      ["Oceania", ["NZ"]],
      ["Asia", ["JP"]],
    ])
  })

  it("has no own group when the user has no country, and none for no countries", () => {
    expect(
      labelled(countryGroups(makeCountries().filter((c) => !c.own)))[0][0],
    ).toBe("Asia")
    expect(countryGroups([])).toEqual([])
  })
})
