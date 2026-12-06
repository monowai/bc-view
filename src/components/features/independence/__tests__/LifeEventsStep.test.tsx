import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { useForm } from "react-hook-form"
import LifeEventsStep from "../steps/LifeEventsStep"
import { defaultWizardValues } from "@lib/independence/schema"
import { LifeEvent, WizardFormData } from "types/independence"

jest.mock("../steps/QuickScenarios", () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock("../steps/AssetDisposalsList", () => ({
  __esModule: true,
  default: () => null,
}))

const inheritance: LifeEvent = {
  id: "1",
  age: 65,
  amount: 100000,
  description: "Inheritance",
  eventType: "income",
  assetType: "liquid",
}

function Wrapper({
  lifeEvents = [],
}: {
  lifeEvents?: LifeEvent[]
}): React.ReactElement {
  const methods = useForm<WizardFormData>({
    defaultValues: { ...defaultWizardValues, lifeEvents },
  })
  return (
    <LifeEventsStep control={methods.control} setValue={methods.setValue} />
  )
}

const ageInput = (): HTMLElement =>
  screen.getByText("Age").parentElement!.querySelector("input")!

describe("LifeEventsStep age", () => {
  it("a new event with a cleared age says so and cannot be added", () => {
    render(<Wrapper />)
    fireEvent.change(ageInput(), { target: { value: "" } })
    fireEvent.change(screen.getByPlaceholderText("e.g. 100k or 1.5m"), {
      target: { value: "5000" },
    })
    fireEvent.change(
      screen.getByPlaceholderText(
        "e.g., Inheritance, Property sale, Car purchase",
      ),
      { target: { value: "Car" } },
    )

    expect(screen.getByText("Age is required")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Add Event" })).toBeDisabled()
  })

  it("an existing event with a cleared age says so, then keeps its age", () => {
    render(<Wrapper lifeEvents={[inheritance]} />)
    fireEvent.click(screen.getByTitle("Edit"))
    const rowAge = screen
      .getAllByText("Age")[1]
      .parentElement!.querySelector("input")!
    fireEvent.change(rowAge, { target: { value: "" } })

    expect(screen.getByText("Age is required")).toBeInTheDocument()

    fireEvent.blur(rowAge)
    expect(rowAge).toHaveValue("65")
    expect(screen.queryByText("Age is required")).not.toBeInTheDocument()
  })
})
