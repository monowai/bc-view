import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import InstitutionHint from "../InstitutionHint"
import { makeAsset, makeCashAsset } from "@test-fixtures/asset"
import { Asset } from "types/beancounter"

const HINT = "Add an institution"
const onEdit = jest.fn()

const renderHint = (asset: Asset): void => {
  render(<InstitutionHint asset={asset} onEdit={onEdit} />)
}

const privateAsset = (id: string, overrides: Partial<Asset> = {}): Asset =>
  makeAsset({
    name: "Example asset",
    assetCategory: { id, name: id },
    takesInstitution: true,
    ...overrides,
  })

describe("InstitutionHint", () => {
  beforeEach(() => onEdit.mockReset())

  it.each(["ACCOUNT", "MUTUAL FUND", "POLICY"])(
    "hints at a private %s that svc-data says takes an institution and has none",
    (category) => {
      renderHint(privateAsset(category))
      expect(
        screen.getByRole("button", {
          name: "Add an institution to Example asset",
        }),
      ).toHaveTextContent(HINT)
    },
  )

  it("says nothing once the asset has an institution", () => {
    renderHint(privateAsset("ACCOUNT", { institutionId: "i1" }))
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it("never hints at real estate or cash, which svc-data flags as taking none", () => {
    renderHint(makeAsset({ assetCategory: { id: "RE", name: "Real Estate" } }))
    renderHint(makeCashAsset())
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it("reads the flag alone, whatever the category", () => {
    renderHint(privateAsset("ACCOUNT", { takesInstitution: false }))
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it("opens the editor for that asset when clicked", async () => {
    const asset = privateAsset("POLICY")
    renderHint(asset)
    await userEvent.click(screen.getByRole("button", { name: /^Add an inst/ }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith(asset)
  })
})
