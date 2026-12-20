import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import type { CountryOption } from "types/beancounter"
import {
  UserPreferencesProvider,
  useUserPreferences,
} from "@contexts/UserPreferencesContext"
import CountrySelect from "@components/features/countries/CountrySelect"
import { getMe } from "@utils/api/client/account"
import {
  makeCountries,
  makeCountriesResponse,
  makeCountry,
} from "@test-fixtures/country"

// One user object, as Auth0 keeps it between renders.
const mockUser = { user: { sub: "u1" }, isLoading: false }
jest.mock("@auth0/nextjs-auth0/client", () => ({
  useUser: () => mockUser,
}))
jest.mock("@contexts/RegistrationContext", () => ({
  useRegistration: () => ({ isRegistered: true, isChecking: false }),
}))
jest.mock("@utils/api/client/account", () => ({ getMe: jest.fn() }))

let preferences: Record<string, unknown>
let countries: CountryOption[]
const fetchMock = jest.fn()

beforeEach(() => {
  preferences = { id: "u1", baseCurrencyCode: "SGD", countryCode: null }
  countries = makeCountries()
  ;(getMe as jest.Mock).mockReset().mockImplementation(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ preferences: { ...preferences } }),
    }),
  )
  fetchMock.mockReset()
  fetchMock.mockImplementation(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(makeCountriesResponse(countries)),
    }),
  )
  global.fetch = fetchMock as unknown as typeof fetch
})

function Reload(): React.ReactElement {
  const { refetch } = useUserPreferences()
  return <button onClick={() => void refetch()}>{"Reload"}</button>
}

const renderPicker = async (): Promise<HTMLElement> => {
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <UserPreferencesProvider>
        <CountrySelect value="" onChange={jest.fn()} label="Country" />
        <Reload />
      </UserPreferencesProvider>
    </SWRConfig>,
  )
  const select = screen.getByLabelText("Country")
  await within(select).findByRole("option", { name: "Japan" })
  await waitFor(() => expect(getMe).toHaveBeenCalledTimes(1))
  return select
}

const yourCountry = (select: HTMLElement): string[] =>
  within(within(select).getAllByRole("group")[0])
    .getAllByRole("option")
    .map((o) => o.textContent ?? "")

const countryReads = (): number => fetchMock.mock.calls.length

describe("UserPreferencesProvider and the country list", () => {
  it("lists the user's new country first once a reload shows it changed", async () => {
    const select = await renderPicker()
    expect(yourCountry(select)).toEqual(["Singapore"])
    preferences.countryCode = "NZ"
    countries = [
      makeCountry({ code: "NZ", name: "New Zealand", own: true }),
      ...makeCountries()
        .filter((c) => c.code !== "NZ")
        .map((c) => ({ ...c, own: false })),
    ]
    await userEvent.click(screen.getByRole("button", { name: "Reload" }))
    await waitFor(() => expect(yourCountry(select)).toEqual(["New Zealand"]))
  })

  it("reads the list again when the base currency changes", async () => {
    await renderPicker()
    const reads = countryReads()
    preferences.baseCurrencyCode = "NZD"
    await userEvent.click(screen.getByRole("button", { name: "Reload" }))
    await waitFor(() => expect(countryReads()).toBe(reads + 1))
  })

  it("leaves the list alone when neither changed", async () => {
    await renderPicker()
    const reads = countryReads()
    preferences.preferredName = "Someone"
    await userEvent.click(screen.getByRole("button", { name: "Reload" }))
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(countryReads()).toBe(reads)
  })
})
