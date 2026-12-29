import React from "react"
import { render, screen } from "@testing-library/react"
import { retirementAgeMissing } from "@test-fixtures/independence"
import { ApiError } from "@utils/api/client/request"
import ProjectionFailure from "../ProjectionFailure"

const ageMissing = new ApiError(
  400,
  retirementAgeMissing.message,
  retirementAgeMissing.code,
)

describe("ProjectionFailure", () => {
  it("leads the owner to where the retirement age is set", () => {
    const { container } = render(<ProjectionFailure error={ageMissing} />)
    expect(container).toHaveTextContent(
      `${retirementAgeMissing.message}. Set it on your profile`,
    )
    expect(
      screen.getByRole("link", { name: "Set it on your profile" }),
    ).toHaveAttribute("href", "/independence?view=profile")
  })

  it("gives only the reason to a reader of someone else's plan", () => {
    const { container } = render(
      <ProjectionFailure error={ageMissing} isSharedPlan />,
    )
    expect(container).toHaveTextContent(retirementAgeMissing.message)
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it.each([
    new Error("svc-retire said no"),
    new ApiError(500, "svc-retire said no", "INTERNAL_ERROR"),
  ])("gives only the reason for any other failure", (error) => {
    const { container } = render(<ProjectionFailure error={error} />)
    expect(container).toHaveTextContent("svc-retire said no")
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })
})
