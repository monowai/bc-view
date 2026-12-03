import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import NoPlanInvitation from "../NoPlanInvitation"

jest.mock("@components/features/wealth/SpendLogDialog", () => ({
  __esModule: true,
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Monthly Spend">
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}))

describe("NoPlanInvitation", () => {
  it("invites the user to plan their independence", () => {
    render(<NoPlanInvitation />)
    expect(screen.getByText("No independence plan yet")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Plan your independence" }),
    ).toHaveAttribute("href", "/independence")
  })

  it("logs spend without a plan, and closes the log again", () => {
    render(<NoPlanInvitation />)
    expect(
      screen.queryByRole("dialog", { name: "Monthly Spend" }),
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Log spend" }))
    expect(
      screen.getByRole("dialog", { name: "Monthly Spend" }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    expect(
      screen.queryByRole("dialog", { name: "Monthly Spend" }),
    ).not.toBeInTheDocument()
  })
})
