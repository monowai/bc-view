import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import NoPlanInvitation from "../NoPlanInvitation"

describe("NoPlanInvitation", () => {
  it("invites the user to plan their independence", () => {
    render(<NoPlanInvitation onLogSpend={jest.fn()} />)
    expect(screen.getByText("No independence plan yet")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Plan your independence" }),
    ).toHaveAttribute("href", "/independence")
  })

  it("logs spend without a plan", () => {
    const onLogSpend = jest.fn()
    render(<NoPlanInvitation onLogSpend={onLogSpend} />)
    fireEvent.click(screen.getByRole("button", { name: "Log spend" }))
    expect(onLogSpend).toHaveBeenCalledTimes(1)
  })
})
