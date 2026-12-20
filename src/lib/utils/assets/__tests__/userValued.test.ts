import {
  isActive,
  isUserValued,
  userValuedEdits,
  valuationsMayChange,
} from "@lib/assets/userValued"
import { makeAsset } from "@test-fixtures/asset"

describe("isUserValued", () => {
  it("is for bank accounts, mutual funds and retirement funds only", () => {
    expect(isUserValued("ACCOUNT")).toBe(true)
    expect(isUserValued("MUTUAL FUND")).toBe(true)
    expect(isUserValued("POLICY")).toBe(true)
    expect(isUserValued("RE")).toBe(false)
    expect(isUserValued("EQUITY")).toBe(false)
  })
})

describe("valuationsMayChange", () => {
  it("is true when the saved category is user-valued", () => {
    expect(valuationsMayChange("RE", "ACCOUNT")).toBe(true)
    expect(valuationsMayChange("MUTUAL FUND", "MUTUAL FUND")).toBe(true)
  })

  it("is true when the asset stops being user-valued, so it leaves the list", () => {
    expect(valuationsMayChange("ACCOUNT", "RE")).toBe(true)
  })

  it("is false when it was not user-valued and still is not", () => {
    expect(valuationsMayChange("RE", "RE")).toBe(false)
    expect(valuationsMayChange("EQUITY", "RE")).toBe(false)
    expect(valuationsMayChange(undefined, "RE")).toBe(false)
  })
})

describe("valuationsMayChange on a status change", () => {
  it("is true when the save set a status, whatever the category", () => {
    expect(valuationsMayChange("RE", "RE", "Inactive")).toBe(true)
    expect(valuationsMayChange("POLICY", "POLICY", "Active")).toBe(true)
  })
})

describe("isActive", () => {
  it("reads svc-data's status, taking an asset with none as active", () => {
    expect(isActive(makeAsset({ status: "Active" }))).toBe(true)
    expect(isActive(makeAsset({ status: "Inactive" }))).toBe(false)
    expect(isActive(makeAsset({ status: undefined }))).toBe(true)
  })

  it("defaults a fixture asset to active", () => {
    expect(makeAsset().status).toBe("Active")
  })
})

describe("userValuedEdits", () => {
  const active = makeAsset({ status: "Active" })
  const inactive = makeAsset({ status: "Inactive" })

  it("sends the chosen institution, and no status while it is unchanged", () => {
    expect(userValuedEdits("ACCOUNT", "i1", active, true)).toEqual({
      institutionId: "i1",
    })
    expect(userValuedEdits("ACCOUNT", "i1", inactive, false)).toEqual({
      institutionId: "i1",
    })
  })

  it("sends Inactive when an active asset is unticked", () => {
    expect(userValuedEdits("ACCOUNT", "i1", active, false)).toEqual({
      institutionId: "i1",
      status: "Inactive",
    })
  })

  it("sends the institution of a retirement fund", () => {
    expect(userValuedEdits("POLICY", "i1", active, true)).toEqual({
      institutionId: "i1",
    })
  })

  it("sends Active to bring an inactive asset back, and an empty institution id to clear it", () => {
    expect(userValuedEdits("MUTUAL FUND", "", inactive, true)).toEqual({
      institutionId: "",
      status: "Active",
    })
  })

  it("sends neither for any other category, so both are left alone", () => {
    expect(userValuedEdits("RE", "i1", active, false)).toEqual({})
    expect(userValuedEdits("EQUITY", "", inactive, true)).toEqual({})
  })
})
