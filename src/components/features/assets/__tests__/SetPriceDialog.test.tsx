import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import SetPriceDialog from "../SetPriceDialog"
import { makeAsset } from "@test-fixtures/asset"

const asset = makeAsset({ id: "home", name: "Family Home" })

const renderDialog = (): jest.Mock => {
  const onSave = jest.fn().mockResolvedValue(undefined)
  render(<SetPriceDialog asset={asset} onClose={jest.fn()} onSave={onSave} />)
  return onSave
}

const priceInput = (): HTMLElement =>
  screen.getByPlaceholderText("Current market value or valuation")

describe("SetPriceDialog", () => {
  it("saves the entered price", async () => {
    const onSave = renderDialog()
    await userEvent.type(priceInput(), "1250")
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(onSave).toHaveBeenCalledWith("home", expect.any(String), "1250")
  })

  it("treats a cleared price as no price, never as its last digit", async () => {
    const onSave = renderDialog()
    await userEvent.type(priceInput(), "1250")
    await userEvent.clear(priceInput())
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(
      screen.getByText("Please enter a valid price greater than 0"),
    ).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })
})
