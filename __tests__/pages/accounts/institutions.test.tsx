import React from "react"
import { render, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import InstitutionsRedirect from "@pages/accounts/institutions"

const replace = jest.fn()
jest.mock("next/router", () => ({
  useRouter: () => ({ replace }),
}))

describe("/accounts/institutions", () => {
  it("sends an old bookmark on to the Institutions tab of Custom Assets", async () => {
    render(<InstitutionsRedirect />)
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/accounts?tab=institutions"),
    )
  })
})
