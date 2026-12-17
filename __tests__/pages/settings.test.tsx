import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import SettingsPage from "@pages/settings"

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    refetch: jest.fn().mockResolvedValue(undefined),
  }),
}))
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ admin: false }),
}))
jest.mock("@components/features/settings/ApiKeysTab", () => ({
  __esModule: true,
  default: () => <div />,
}))

const fetchMock = jest.fn()
let preferences: Record<string, unknown>

beforeEach(() => {
  preferences = {
    id: "u1",
    defaultHoldingsView: "SUMMARY",
    defaultValueIn: "PORTFOLIO",
    defaultGroupBy: "ASSET_CLASS",
    baseCurrencyCode: "USD",
    reportingCurrencyCode: "USD",
    showWeightedIrr: false,
    enableTwr: false,
  }
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string) => {
    const body =
      url === "/api/me" ? { data: { id: "u1" }, preferences } : { data: [] }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(body),
    })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const openWealth = async (): Promise<HTMLElement> => {
  render(<SettingsPage />)
  await userEvent.click(await screen.findByRole("tab", { name: /Wealth/ }))
  return screen.getByLabelText("Revalue assets every N days")
}

const savedPreferences = (): Record<string, unknown>[] =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/me" && init?.method === "PATCH")
    .map(([, init]) => JSON.parse(init.body))

const save = (): Promise<void> =>
  userEvent.click(screen.getByRole("button", { name: "Save Settings" }))

describe("/settings: revalue assets every N days", () => {
  it("is blank, showing the default of 30, when the user never set it", async () => {
    const input = await openWealth()
    expect(input).toHaveValue(null)
    expect(input).toHaveAttribute("placeholder", "30")
    await save()
    await waitFor(() => expect(savedPreferences()).toHaveLength(1))
    expect(savedPreferences()[0]).not.toHaveProperty("valuationStaleDays")
  })

  it("shows the user's window and saves a new one with the other preferences", async () => {
    preferences.valuationStaleDays = 45
    const input = await openWealth()
    expect(input).toHaveValue(45)
    await userEvent.clear(input)
    await userEvent.type(input, "60")
    await save()
    await waitFor(() => expect(savedPreferences()).toHaveLength(1))
    expect(savedPreferences()[0]).toMatchObject({
      valuationStaleDays: 60,
      baseCurrencyCode: "USD",
    })
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Settings saved successfully",
    )
  })

  it("refuses a window outside 1 to 365 days and saves nothing", async () => {
    const input = await openWealth()
    await userEvent.type(input, "400")
    await save()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Revalue assets every 1 to 365 days",
    )
    expect(savedPreferences()).toEqual([])
  })
})
