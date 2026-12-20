import React from "react"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import CountrySelect, {
  CountryOptions,
} from "@components/features/countries/CountrySelect"
import { makeCountries, makeCountriesResponse } from "@test-fixtures/country"

const fetchMock = jest.fn()

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve(makeCountriesResponse()),
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const renderSelect = (
  props: Partial<React.ComponentProps<typeof CountrySelect>> = {},
): jest.Mock => {
  const onChange = jest.fn()
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <CountrySelect value="" onChange={onChange} label="Country" {...props} />
      <CountrySelect value="" onChange={jest.fn()} label="Another" />
    </SWRConfig>,
  )
  return onChange
}

const groupsOf = (select: HTMLElement): [string | null, string[]][] =>
  within(select)
    .getAllByRole("group")
    .map((g) => [
      g.getAttribute("label"),
      within(g)
        .getAllByRole("option")
        .map((o) => o.textContent ?? ""),
    ])

describe("CountrySelect", () => {
  it("offers the user's own country first, then every other by continent, in svc-data's order", async () => {
    renderSelect()
    const select = screen.getByLabelText("Country")
    await within(select).findByRole("option", { name: "Japan" })
    expect(groupsOf(select)).toEqual([
      ["Your country", ["Singapore"]],
      ["Asia", ["Japan", "Malaysia"]],
      ["Europe", ["United Kingdom"]],
      ["North America", ["United States"]],
      ["Oceania", ["Australia", "New Zealand"]],
    ])
    // The own country is listed once.
    expect(
      within(select).getAllByRole("option", { name: "Singapore" }),
    ).toHaveLength(1)
  })

  it("reads the list once for every picker on the page", async () => {
    renderSelect()
    await screen.findAllByRole("option", { name: "Japan" })
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/countries"),
    ).toHaveLength(1)
  })

  it("starts on its empty choice and sends the code picked", async () => {
    const onChange = renderSelect({ placeholder: "From base currency" })
    const select = screen.getByLabelText("Country")
    await within(select).findByRole("option", { name: "Japan" })
    expect(within(select).getAllByRole("option")[0]).toHaveTextContent(
      "From base currency",
    )
    await userEvent.selectOptions(select, "Malaysia")
    expect(onChange).toHaveBeenCalledWith("MY")
  })

  it("names each country with its code when asked, and can offer no empty choice", async () => {
    renderSelect({ withCode: true, placeholder: null })
    const select = screen.getByLabelText("Country")
    await within(select).findByRole("option", { name: "JP - Japan" })
    expect(within(select).getAllByRole("option")[0]).toHaveTextContent(
      "SG - Singapore",
    )
  })
  it("says so when the list cannot be read, and keeps the chosen country", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: () => Promise.resolve({ message: "down" }),
    })
    renderSelect({ value: "NZ" })
    const alerts = await screen.findAllByRole("alert")
    expect(alerts[0]).toHaveTextContent("The countries could not be loaded")
    const select = screen.getByLabelText("Country")
    expect(select).toHaveValue("NZ")
    expect(select).toHaveDisplayValue("New Zealand")
  })

  it("keeps a chosen country that svc-data does not list", async () => {
    renderSelect({ value: "AQ", withCode: true, placeholder: null })
    const select = screen.getByLabelText("Country")
    await within(select).findByRole("option", { name: "JP - Japan" })
    expect(select).toHaveValue("AQ")
    expect(select).toHaveDisplayValue("AQ - Antarctica")
  })
})

describe("CountryOptions", () => {
  it("leaves out the countries it is told to, keeping the grouping", () => {
    render(
      <select aria-label="Country">
        <CountryOptions
          countries={makeCountries()}
          exclude={(code) => code === "SG" || code === "GB"}
        />
      </select>,
    )
    expect(groupsOf(screen.getByLabelText("Country")).map(([l]) => l)).toEqual([
      "Asia",
      "North America",
      "Oceania",
    ])
  })
})
