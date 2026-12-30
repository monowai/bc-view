import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import CompositeTab from "../CompositeTab"
import IndependenceSettingsPanel from "../IndependenceSettingsPanel"
import { useIndependenceSettings } from "../useIndependenceSettings"
import {
  makeIndependenceSettings,
  makeJourney,
  makePlan,
} from "@test-fixtures/independence"

jest.mock("next/router", () => ({
  useRouter: () => ({ query: {}, isReady: true, push: jest.fn() }),
}))

const plans = [
  makePlan({ id: "p1", name: "First stage" }),
  makePlan({ id: "p2", name: "Second stage" }),
]

/** The form and the stages, on the settings they share. */
function FormAndStages(): React.ReactElement {
  const { settings } = useIndependenceSettings()
  return (
    <>
      <IndependenceSettingsPanel />
      <CompositeTab
        plans={plans}
        settings={settings}
        activePlanId="j1"
        mode="stages"
      />
    </>
  )
}

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

it("lays the stages out from the new age when the date of birth is saved", async () => {
  let settings = makeIndependenceSettings()
  const composites: { phases: unknown }[] = []
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    let answer: unknown = { data: [] }
    if (url.endsWith("/settings")) {
      if (init?.method === "PATCH") settings = { ...settings, ...body }
      answer = settings
    } else if (url.endsWith("/independence-plans")) {
      answer = { data: [makeJourney({ id: "j1" })] }
    } else if (url.includes("/composite/")) {
      composites.push(body)
      answer = { data: { yearlyProjections: [], scenarios: [] } }
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) })
  }) as unknown as typeof fetch

  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <FormAndStages />
    </SWRConfig>,
  )
  expect(
    await screen.findByText("Add your date of birth to project"),
  ).toBeInTheDocument()

  const age = 50
  fill("Birth year", String(new Date().getFullYear() - age))
  fill("Birth month", "1")
  fill("Independence age", "60")
  fireEvent.click(screen.getByRole("button", { name: "Save" }))

  await waitFor(() =>
    expect(
      screen.queryByText("Add your date of birth to project"),
    ).not.toBeInTheDocument(),
  )
  await waitFor(() => expect(composites).not.toHaveLength(0))
  expect(composites[0].phases).toEqual([
    { planId: "p1", fromAge: 50, toAge: 70 },
    { planId: "p2", fromAge: 70 },
  ])
})
