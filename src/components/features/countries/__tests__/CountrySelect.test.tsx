import React from "react"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import CountrySelect from "@components/features/countries/CountrySelect"
import { makeCountriesResponse } from "@test-fixtures/country"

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

  it("leaves out the countries it is told to, keeping the grouping", async () => {
    renderSelect({ exclude: (code) => code === "SG" || code === "GB" })
    const select = screen.getByLabelText("Country")
    await within(select).findByRole("option", { name: "Japan" })
    expect(groupsOf(select).map(([label]) => label)).toEqual([
      "Asia",
      "North America",
      "Oceania",
    ])
  })

  it("names each country with its code, where a page lists them that way", async () => {
    renderSelect({ format: "codeAndName" })
    const select = screen.getByLabelText("Country")
    expect(
      await within(select).findByRole("option", { name: "JP - Japan" }),
    ).toBeInTheDocument()
  })
})
