import { formChanged } from "@lib/formChanged"

describe("formChanged", () => {
  const opened = { name: "Savings", institutionId: "", subs: [{ code: "OA" }] }

  it("is false while the form holds what it opened with", () => {
    expect(formChanged(opened, { ...opened, subs: [{ code: "OA" }] })).toBe(
      false,
    )
  })

  it("is true when any field differs, however deep", () => {
    expect(formChanged(opened, { ...opened, institutionId: "i1" })).toBe(true)
    expect(formChanged(opened, { ...opened, subs: [{ code: "SA" }] })).toBe(
      true,
    )
  })

  it("is false again when a field is put back", () => {
    const edited = { ...opened, name: "Other" }
    expect(formChanged(opened, { ...edited, name: "Savings" })).toBe(false)
  })

  it("reads an absent field and an undefined one alike", () => {
    expect(formChanged({ a: 1 }, { a: 1, b: undefined })).toBe(false)
  })
})
