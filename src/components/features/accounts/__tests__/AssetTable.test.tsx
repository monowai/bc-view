import React from "react"
import { render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import AssetTable from "@components/features/accounts/AssetTable"
import { makeAsset } from "@test-fixtures/asset"

const account = (
  id: string,
  name: string,
  skipValuation: boolean,
): ReturnType<typeof makeAsset> =>
  makeAsset({
    id,
    code: id,
    displayCode: id,
    name,
    skipValuation,
    assetCategory: { id: "ACCOUNT", name: "Bank Account" },
  })

describe("AssetTable", () => {
  it("marks an account that is no longer in use, in the table and on its card", () => {
    render(
      <AssetTable
        accounts={[
          account("OLD", "Old Saver", true),
          account("NOW", "Cheque", false),
        ]}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onSetPrice={jest.fn()}
        onSetBalances={jest.fn()}
        onSetBalance={jest.fn()}
      />,
    )
    const row = screen.getByRole("row", { name: /Old Saver/ })
    expect(within(row).getByText("Not in use")).toBeInTheDocument()
    // Once in the desktop row, once on the mobile card; never for Cheque.
    expect(screen.getAllByText("Not in use")).toHaveLength(2)
    expect(
      within(screen.getByRole("row", { name: /Cheque/ })).queryByText(
        "Not in use",
      ),
    ).toBeNull()
  })
})
