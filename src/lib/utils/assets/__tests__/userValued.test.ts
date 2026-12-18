import {
  isUserValued,
  showsNotInUse,
  skipValuationInput,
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

describe("skipValuationInput", () => {
  it("sends true or false for a category the user values", () => {
    expect(skipValuationInput("ACCOUNT", true)).toBe(true)
    expect(skipValuationInput("MUTUAL FUND", false)).toBe(false)
  })

  it("sends nothing for any other category, so the setting is left alone", () => {
    expect(skipValuationInput("RE", true)).toBeUndefined()
    expect(skipValuationInput("POLICY", false)).toBeUndefined()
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
