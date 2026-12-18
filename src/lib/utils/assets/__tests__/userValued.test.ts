import {
  isUserValued,
  showsNotInUse,
  userValuedEdits,
} from "@lib/assets/userValued"
import { makeAsset } from "@test-fixtures/asset"

describe("isUserValued", () => {
  it("is for bank accounts and mutual funds only", () => {
    expect(isUserValued("ACCOUNT")).toBe(true)
    expect(isUserValued("MUTUAL FUND")).toBe(true)
    expect(isUserValued("RE")).toBe(false)
    expect(isUserValued("POLICY")).toBe(false)
  })
})

describe("userValuedEdits", () => {
  it("sends the chosen institution and whether the asset is out of use", () => {
    expect(userValuedEdits("ACCOUNT", "i1", true)).toEqual({
      institutionId: "i1",
      skipValuation: true,
    })
  })

  it("sends an empty institution id to clear it, and false to bring the asset back", () => {
    expect(userValuedEdits("MUTUAL FUND", "", false)).toEqual({
      institutionId: "",
      skipValuation: false,
    })
  })

  it("sends neither for any other category, so both are left alone", () => {
    expect(userValuedEdits("RE", "i1", true)).toEqual({})
    expect(userValuedEdits("POLICY", "", false)).toEqual({})
  })
})

describe("showsNotInUse", () => {
  const of = (id: string, skipValuation: boolean): boolean =>
    showsNotInUse(makeAsset({ assetCategory: { id, name: id }, skipValuation }))

  it("marks a skipped bank account or fund", () => {
    expect(of("ACCOUNT", true)).toBe(true)
    expect(of("MUTUAL FUND", true)).toBe(true)
  })

  it("marks nothing that is in use, or that is never valued by the user", () => {
    expect(of("ACCOUNT", false)).toBe(false)
    expect(of("RE", true)).toBe(false)
  })

  it("defaults a fixture asset to in use", () => {
    expect(makeAsset().skipValuation).toBe(false)
  })
})
