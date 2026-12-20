import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import SettingsPage from "@pages/settings"
import {
  makeCountries,
  makeCountriesResponse,
  makeCountry,
} from "@test-fixtures/country"
import type { CountryOption } from "types/beancounter"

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
let countries: CountryOption[]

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
  countries = makeCountries()
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string) => {
    const body =
      url === "/api/me"
        ? { data: { id: "u1" }, preferences }
        : url === "/api/countries"
          ? makeCountriesResponse(countries)
          : { data: [] }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(body),
    })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const renderSettings = (): void => {
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SettingsPage />
    </SWRConfig>,
  )
}

const openWealth = async (): Promise<HTMLElement> => {
  renderSettings()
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

describe("/settings: the user's country", () => {
  const openCountry = async (): Promise<HTMLElement> => {
    await openWealth()
    const select = screen.getByLabelText("Country")
    await within(select).findByRole("option", { name: "Japan" })
    return select
  }

  const yourCountry = (select: HTMLElement): string[] =>
    within(within(select).getAllByRole("group")[0])
      .getAllByRole("option")
      .map((o) => o.textContent ?? "")

  it("starts on From base currency when the user never set one, and sends that", async () => {
    const select = await openCountry()
    expect(select).toHaveValue("")
    expect(within(select).getAllByRole("option")[0]).toHaveTextContent(
      "From base currency",
    )
    await save()
    await waitFor(() => expect(savedPreferences()).toHaveLength(1))
    expect(savedPreferences()[0]).toMatchObject({ countryCode: "" })
  })

  it("saves the country picked, and then lists it first", async () => {
    const select = await openCountry()
    expect(yourCountry(select)).toEqual(["Singapore"])
    await userEvent.selectOptions(select, "New Zealand")
    // svc-data now lists New Zealand as the user's own.
    countries = [
      makeCountry({ code: "NZ", name: "New Zealand", own: true }),
      ...makeCountries()
        .filter((c) => c.code !== "NZ")
        .map((c) => ({ ...c, own: false })),
    ]
    await save()
    await waitFor(() => expect(savedPreferences()).toHaveLength(1))
    expect(savedPreferences()[0]).toMatchObject({
      countryCode: "NZ",
      baseCurrencyCode: "USD",
    })
    await waitFor(() =>
      expect(yourCountry(screen.getByLabelText("Country"))).toEqual([
        "New Zealand",
      ]),
    )
  })

  it("clears a country the user set, back to the base currency's", async () => {
    preferences.countryCode = "SG"
    const select = await openCountry()
    expect(select).toHaveValue("SG")
    await userEvent.selectOptions(select, "From base currency")
    await save()
    await waitFor(() => expect(savedPreferences()).toHaveLength(1))
    expect(savedPreferences()[0]).toMatchObject({ countryCode: "" })
  })
})
