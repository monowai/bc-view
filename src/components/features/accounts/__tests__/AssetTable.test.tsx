import React from "react"
import { render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import AssetTable from "@components/features/accounts/AssetTable"
import { makeAsset } from "@test-fixtures/asset"

const account = (
  id: string,
  name: string,
  status: "Active" | "Inactive",
): ReturnType<typeof makeAsset> =>
  makeAsset({
    id,
    code: id,
    displayCode: id,
    name,
    status,
    assetCategory: { id: "ACCOUNT", name: "Bank Account" },
  })

describe("AssetTable", () => {
  it("marks an inactive account, in the table and on its card", () => {
    render(
      <AssetTable
        accounts={[
          account("OLD", "Old Saver", "Inactive"),
          account("NOW", "Cheque", "Active"),
        ]}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onSetPrice={jest.fn()}
        onSetBalances={jest.fn()}
        onSetBalance={jest.fn()}
      />,
    )
    const row = screen.getByRole("row", { name: /Old Saver/ })
    expect(within(row).getByText("Inactive")).toBeInTheDocument()
    // Once in the desktop row, once on the mobile card; never for Cheque.
    expect(screen.getAllByText("Inactive")).toHaveLength(2)
    expect(
      within(screen.getByRole("row", { name: /Cheque/ })).queryByText(
        "Inactive",
      ),
    ).toBeNull()
  })
})
