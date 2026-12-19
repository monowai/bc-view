import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import InstitutionsDialog from "@components/features/accounts/InstitutionsDialog"
import {
  makeInstitution,
  makeInstitutionResponse,
  makeInstitutionsResponse,
} from "@test-fixtures/institution"

const fetchMock = jest.fn()
let institutions = [makeInstitution()]
let failWrites: { status: number; body: unknown } | null

beforeEach(() => {
  institutions = [
    makeInstitution(),
    makeInstitution({ id: "i2", name: "Another Bank" }),
  ]
  failWrites = null
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET"
    let status = 200
    let body: unknown = makeInstitutionsResponse(institutions)
    if (method !== "GET" && failWrites) {
      ;({ status, body } = failWrites)
    } else if (method === "PATCH") {
      const id = url.split("/").pop()
      const { name } = JSON.parse(String(init?.body))
      institutions = institutions.map((i) => (i.id === id ? { ...i, name } : i))
      body = makeInstitutionResponse({ id, name })
    } else if (method === "DELETE") {
      const id = url.split("/").pop()
      institutions = institutions.filter((i) => i.id !== id)
      body = {}
    } else if (method === "POST") {
      const { name } = JSON.parse(String(init?.body))
      institutions = [...institutions, makeInstitution({ id: "i3", name })]
      body = makeInstitutionResponse({ id: "i3", name })
    }
    return Promise.resolve({
      ok: status < 400,
      status,
      json: () => Promise.resolve(body),
    })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const renderDialog = (onClose = jest.fn()): jest.Mock => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <InstitutionsDialog onClose={onClose} />
    </SWRConfig>,
  )
  return onClose
}

const calls = (method: string): [string, RequestInit][] =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === method)

describe("InstitutionsDialog", () => {
  it("lists the institutions in the order svc-data sent them", async () => {
    renderDialog()
    await screen.findByDisplayValue("Example Bank")
    expect(
      screen
        .getAllByRole("textbox", { name: /^Name of/ })
        .map((i) => (i as HTMLInputElement).value),
    ).toEqual(["Example Bank", "Another Bank"])
  })

  it("renames an institution", async () => {
    renderDialog()
    const input = await screen.findByLabelText("Name of Example Bank")
    await userEvent.clear(input)
    await userEvent.type(input, "Renamed Bank")
    await userEvent.click(
      screen.getByRole("button", { name: "Rename Example Bank" }),
    )
    await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
    const [url, init] = calls("PATCH")[0]
    expect(url).toBe("/api/institutions/i1")
    expect(JSON.parse(String(init.body))).toEqual({ name: "Renamed Bank" })
    expect(
      await screen.findByLabelText("Name of Renamed Bank"),
    ).toBeInTheDocument()
  })

  it("offers no rename until the name has changed", async () => {
    renderDialog()
    await screen.findByLabelText("Name of Example Bank")
    expect(
      screen.getByRole("button", { name: "Rename Example Bank" }),
    ).toBeDisabled()
  })

  it("deletes an institution once confirmed, saying what happens to its assets", async () => {
    renderDialog()
    await screen.findByLabelText("Name of Example Bank")
    await userEvent.click(
      screen.getByRole("button", { name: "Delete Example Bank" }),
    )
    expect(calls("DELETE")).toHaveLength(0)
    expect(
      screen.getByText(/Its accounts and funds stay, with no institution/),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(calls("DELETE")).toHaveLength(1))
    expect(calls("DELETE")[0][0]).toBe("/api/institutions/i1")
    await waitFor(() =>
      expect(screen.queryByLabelText("Name of Example Bank")).toBeNull(),
    )
  })

  it("adds an institution by name", async () => {
    renderDialog()
    await screen.findByLabelText("Name of Example Bank")
    await userEvent.type(
      screen.getByLabelText("New institution name"),
      "Credit Union",
    )
    await userEvent.click(screen.getByRole("button", { name: "Add" }))
    expect(
      await screen.findByLabelText("Name of Credit Union"),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("New institution name")).toHaveValue("")
  })

  it("shows why a change failed and keeps the list as it was", async () => {
    failWrites = { status: 409, body: { message: "Name already used" } }
    renderDialog()
    const input = await screen.findByLabelText("Name of Example Bank")
    await userEvent.clear(input)
    await userEvent.type(input, "Another Bank")
    await userEvent.click(
      screen.getByRole("button", { name: "Rename Example Bank" }),
    )
    const dialog = screen.getByRole("dialog")
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Name already used",
    )
    // Rows are labelled by their saved names: both are as they were.
    expect(screen.getByLabelText("Name of Example Bank")).toBeInTheDocument()
    expect(screen.getAllByLabelText(/^Name of /)).toHaveLength(2)
    expect(screen.getAllByLabelText("Name of Another Bank")).toHaveLength(1)
    expect(
      screen.getByRole("button", { name: "Rename Example Bank" }),
    ).toBeInTheDocument()
  })

  it("teaches what institutions are for when there are none", async () => {
    institutions = []
    renderDialog()
    expect(await screen.findByText(/No institutions yet/)).toBeInTheDocument()
  })

  it("says the list could not be loaded, not that it is empty", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({}),
    })
    renderDialog()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load institutions",
    )
    expect(screen.queryByText(/No institutions yet/)).toBeNull()
  })
})
