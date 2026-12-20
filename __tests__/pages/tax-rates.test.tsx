import React from "react"
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import TaxRatesPageDefault from "@pages/tax-rates"
import SettingsPageDefault from "@pages/settings"
import { SWRConfig } from "swr"
import {
  deleteTaxRate,
  getMe,
  getTaxRates,
  saveTaxRate,
} from "@utils/api/client/account"
import { makeCountries, makeCountriesResponse } from "@test-fixtures/country"
import type { CountryOption } from "types/beancounter"

let countries: CountryOption[]

jest.mock("@utils/api/client/account", () => ({
  deleteTaxRate: jest.fn(),
  getMe: jest.fn(),
  getTaxRates: jest.fn(),
  saveTaxRate: jest.fn(),
  updateMe: jest.fn(),
}))

jest.mock("@utils/api/client/independence", () => ({
  updateIndependenceSettings: jest.fn(),
}))

jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ admin: false, isLoading: false }),
}))

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({ refetch: jest.fn() }),
}))

jest.mock("@components/features/settings/ApiKeysTab", () => ({
  __esModule: true,
  default: () => null,
}))

const reply = (status: number, data?: unknown): Response =>
  ({
    ok: status < 300,
    status,
    json: () => Promise.resolve({ data, message: data }),
  }) as unknown as Response

const TaxRatesPage = TaxRatesPageDefault as React.ComponentType
const SettingsPage = SettingsPageDefault as React.ComponentType

const fresh = (page: React.ReactElement): React.ReactElement => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {page}
  </SWRConfig>
)

async function openTaxRates(): Promise<void> {
  render(fresh(<TaxRatesPage />))
  await screen.findByText("Income Tax Rates")
  await screen.findByRole("option", { name: "JP - Japan" })
}

async function openSettingsTax(): Promise<void> {
  render(fresh(<SettingsPage />))
  fireEvent.click(await screen.findByRole("tab", { name: "Tax" }))
  await screen.findByRole("option", { name: "JP - Japan" })
}

const pages: [string, () => Promise<void>][] = [
  ["tax-rates page", openTaxRates],
  ["settings tax tab", openSettingsTax],
]

const optionsFor = (code: string): HTMLOptionElement[] =>
  (screen.getAllByRole("option") as HTMLOptionElement[]).filter(
    (o) => o.value === code,
  )

function addRate(country: string, rate: string): void {
  fireEvent.change(screen.getAllByRole("combobox").at(-1) as HTMLElement, {
    target: { value: country },
  })
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: rate } })
  fireEvent.click(screen.getByRole("button", { name: /Add/ }))
}

describe.each(pages)("%s tax rate editing", (_name, open) => {
  beforeEach(() => {
    countries = makeCountries()
    jest.clearAllMocks()
    ;(getMe as jest.Mock).mockResolvedValue(reply(200, {}))
    ;(getTaxRates as jest.Mock).mockResolvedValue(
      reply(200, [{ countryCode: "AU", rate: 0.3 }]),
    )
    global.fetch = jest.fn().mockImplementation((url: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve(
            url === "/api/countries"
              ? makeCountriesResponse(countries)
              : { data: [] },
          ),
      }),
    ) as unknown as typeof fetch
  })

  const groupsOf = (): [string | null, string[]][] =>
    within(screen.getAllByRole("combobox").at(-1) as HTMLElement)
      .getAllByRole("group")
      .map((g) => [
        g.getAttribute("label"),
        within(g)
          .getAllByRole("option")
          .map((o) => o.textContent ?? ""),
      ])

  it("should offer the user's own country first, then the rest by continent", async () => {
    await open()
    expect(groupsOf()).toEqual([
      ["Your country", ["SG - Singapore"]],
      ["Asia", ["JP - Japan", "MY - Malaysia"]],
      ["Europe", ["GB - United Kingdom"]],
      ["North America", ["US - United States"]],
      ["Oceania", ["NZ - New Zealand"]],
      ["Update existing", ["AU - Australia"]],
    ])
  })

  it("should name an existing rate's country as svc-data names it", async () => {
    countries = makeCountries().map((c) =>
      c.code === "AU" ? { ...c, name: "Commonwealth of Australia" } : c,
    )
    await open()
    expect(groupsOf().at(-1)).toEqual([
      "Update existing",
      ["AU - Commonwealth of Australia"],
    ])
  })

  it("should hide countries that have a rate, the user's own included, keeping the grouping", async () => {
    ;(getTaxRates as jest.Mock).mockResolvedValue(
      reply(200, [
        { countryCode: "SG", rate: 0.17 },
        { countryCode: "GB", rate: 0.2 },
        { countryCode: "MY", rate: 0.24 },
      ]),
    )
    await open()
    await waitFor(() => expect(optionsFor("MY")).toHaveLength(1))
    expect(groupsOf().map(([label]) => label)).toEqual([
      "Asia",
      "North America",
      "Oceania",
      "Update existing",
    ])
    expect(optionsFor("SG")).toHaveLength(1)
    expect(optionsFor("MY")[0].textContent).toMatch(/MY - Malaysia/)
  })

  it("should convert a percent to a rate and add it", async () => {
    ;(saveTaxRate as jest.Mock).mockResolvedValue(
      reply(200, { countryCode: "NZ", rate: 0.2 }),
    )
    await open()
    addRate("NZ", "20")

    await screen.findByText("Tax rate saved")
    expect(saveTaxRate).toHaveBeenCalledWith({ countryCode: "NZ", rate: 0.2 })
    expect(screen.getAllByTitle("Delete")).toHaveLength(2)
  })

  it("should reject a rate over 100% without saving", async () => {
    await open()
    addRate("NZ", "101")

    expect(
      await screen.findByText("Rate must be between 0 and 100%"),
    ).toBeInTheDocument()
    expect(saveTaxRate).not.toHaveBeenCalled()
  })

  it("should report the server message when a save is refused", async () => {
    ;(saveTaxRate as jest.Mock).mockResolvedValue(reply(400, "Bad rate"))
    await open()
    addRate("NZ", "20")

    expect(await screen.findByText("Bad rate")).toBeInTheDocument()
  })

  it("should remove a rate on a 204 delete", async () => {
    ;(deleteTaxRate as jest.Mock).mockResolvedValue(reply(204))
    await open()
    fireEvent.click(screen.getByTitle("Delete"))

    await screen.findByText("Tax rate deleted")
    await waitFor(() => expect(deleteTaxRate).toHaveBeenCalledWith("AU"))
    expect(screen.queryByTitle("Delete")).toBeNull()
  })

  it("should report a failed delete and keep the rate", async () => {
    ;(deleteTaxRate as jest.Mock).mockResolvedValue(reply(500))
    await open()
    fireEvent.click(screen.getByTitle("Delete"))

    expect(
      await screen.findByText("Failed to delete tax rate"),
    ).toBeInTheDocument()
    expect(screen.getByTitle("Delete")).toBeInTheDocument()
  })
})

describe("tax-rates page when the countries cannot be read", () => {
  it("should say so, and still offer the countries with a rate", async () => {
    jest.clearAllMocks()
    ;(getTaxRates as jest.Mock).mockResolvedValue(
      reply(200, [{ countryCode: "AU", rate: 0.3 }]),
    )
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: () => Promise.resolve({ message: "down" }),
    }) as unknown as typeof fetch
    render(fresh(<TaxRatesPage />))
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The countries could not be loaded",
    )
    expect(optionsFor("AU")).toHaveLength(1)
  })
})
