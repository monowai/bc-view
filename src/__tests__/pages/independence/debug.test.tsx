import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"
import { makePlan } from "@test-fixtures/independence"
import {
  independenceSettingsKey,
  plansKey,
  projectionKey,
} from "@utils/api/client/independence"
import IndependenceDebug from "@pages/independence/debug"

jest.mock("@auth0/nextjs-auth0/client", () => ({
  withPageAuthRequired: (page: unknown) => page,
}))

const mockAssets = {
  liquidAssets: 100000,
  nonSpendableAssets: 0,
  totalAssets: 100000,
  hasAssets: true,
  isLoaded: true,
}
jest.mock("@components/features/independence", () => ({
  useAssetBreakdown: () => mockAssets,
}))

const REASON = "Set the age you plan to retire at"

/** Opens the page for an owner with [settings]; the projection is refused. */
function openPage(settings: Record<string, unknown>): void {
  const answers: Record<string, unknown> = {
    [plansKey]: { data: [makePlan()] },
    [independenceSettingsKey]: settings,
  }
  global.fetch = jest.fn((url: string) =>
    Promise.resolve(
      url === projectionKey("plan-1")
        ? {
            ok: false,
            status: 400,
            json: () => Promise.resolve({ message: REASON }),
          }
        : { ok: true, json: () => Promise.resolve(answers[url] ?? {}) },
    ),
  ) as unknown as typeof fetch
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <IndependenceDebug />
    </SWRConfig>,
  )
}

const sentBody = async (): Promise<Record<string, unknown>> => {
  const sent = (): [string, RequestInit] | undefined =>
    (global.fetch as jest.Mock).mock.calls.find(
      ([url]) => url === projectionKey("plan-1"),
    )
  await waitFor(() => expect(sent()).toBeDefined())
  return JSON.parse(sent()![1].body as string)
}

describe("independence debug page", () => {
  it("guesses no age the owner has not set", async () => {
    openPage({ lifeExpectancy: 90 })
    const body = await sentBody()
    expect(body).not.toHaveProperty("retirementAge")
    expect(body).not.toHaveProperty("currentAge")
    expect(screen.getAllByText("Not set")).toHaveLength(2)
  })

  it("sends the retirement age the owner set", async () => {
    openPage({
      yearOfBirth: 1980,
      targetIndependenceAge: 60,
      lifeExpectancy: 90,
    })
    expect((await sentBody()).retirementAge).toBe(60)
  })

  it("says why a projection was refused", async () => {
    openPage({ lifeExpectancy: 90 })
    expect(await screen.findByText(REASON)).toBeInTheDocument()
  })
})
