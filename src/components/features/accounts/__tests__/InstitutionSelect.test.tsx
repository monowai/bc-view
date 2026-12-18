import React, { useState } from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import InstitutionSelect from "@components/features/accounts/InstitutionSelect"
import {
  makeInstitution,
  makeInstitutionResponse,
  makeInstitutionsResponse,
} from "@test-fixtures/institution"

const fetchMock = jest.fn()
let list = makeInstitutionsResponse([
  makeInstitution(),
  makeInstitution({ id: "i2", name: "Another Bank" }),
])
let createReply: { status: number; body: unknown }

beforeEach(() => {
  list = makeInstitutionsResponse([
    makeInstitution(),
    makeInstitution({ id: "i2", name: "Another Bank" }),
  ])
  createReply = {
    status: 200,
    body: makeInstitutionResponse({ id: "i3", name: "Credit Union" }),
  }
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const reply =
      init?.method === "POST" ? createReply : { status: 200, body: list }
    return Promise.resolve({
      ok: reply.status < 400,
      status: reply.status,
      json: () => Promise.resolve(reply.body),
    })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const onChange = jest.fn()

function Harness({
  initial,
  disabled = false,
}: {
  initial: string
  disabled?: boolean
}): React.ReactElement {
  const [value, setValue] = useState(initial)
  return (
    <InstitutionSelect
      value={value}
      disabled={disabled}
      onChange={(id) => {
        onChange(id)
        setValue(id)
      }}
    />
  )
}

const renderSelect = (initial = ""): void => {
  onChange.mockReset()
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <Harness initial={initial} />
    </SWRConfig>,
  )
}

describe("InstitutionSelect", () => {
  it("lists the user's institutions in the order svc-data sent them, after a no-institution option", async () => {
    renderSelect()
    await screen.findByRole("option", { name: "Example Bank" })
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "No institution",
      "Example Bank",
      "Another Bank",
    ])
  })

  it("picks an institution", async () => {
    renderSelect()
    await screen.findByRole("option", { name: "Example Bank" })
    await userEvent.selectOptions(
      screen.getByLabelText("Institution"),
      "Example Bank",
    )
    expect(onChange).toHaveBeenCalledWith("i1")
  })

  it("clears the institution by choosing no institution", async () => {
    renderSelect("i1")
    await screen.findByRole("option", { name: "Example Bank" })
    expect(screen.getByLabelText("Institution")).toHaveValue("i1")
    await userEvent.selectOptions(
      screen.getByLabelText("Institution"),
      "No institution",
    )
    expect(onChange).toHaveBeenCalledWith("")
  })

  it("adds a new institution by name and selects it", async () => {
    renderSelect()
    await screen.findByRole("option", { name: "Example Bank" })
    await userEvent.click(screen.getByRole("button", { name: "Add new" }))
    list = makeInstitutionsResponse([
      ...list.data,
      makeInstitution({ id: "i3", name: "Credit Union" }),
    ])
    await userEvent.type(
      screen.getByLabelText("New institution name"),
      " Credit Union ",
    )
    await userEvent.click(screen.getByRole("button", { name: "Add" }))

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("i3"))
    const post = fetchMock.mock.calls.find(
      ([, init]) => init?.method === "POST",
    )
    expect(JSON.parse(post[1].body)).toEqual({ name: "Credit Union" })
    await waitFor(() =>
      expect(screen.getByLabelText("Institution")).toHaveValue("i3"),
    )
    expect(screen.queryByLabelText("New institution name")).toBeNull()
  })

  it("locks an open add form while the parent form is submitting", async () => {
    onChange.mockReset()
    const tree = (disabled: boolean): React.ReactElement => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <Harness initial="" disabled={disabled} />
      </SWRConfig>
    )
    const { rerender } = render(tree(false))
    await screen.findByRole("option", { name: "Example Bank" })
    await userEvent.click(screen.getByRole("button", { name: "Add new" }))
    await userEvent.type(
      screen.getByLabelText("New institution name"),
      "Credit Union",
    )

    rerender(tree(true))

    expect(screen.getByLabelText("New institution name")).toBeDisabled()
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled()
  })

  it("will not add a blank name", async () => {
    renderSelect()
    await screen.findByRole("option", { name: "Example Bank" })
    await userEvent.click(screen.getByRole("button", { name: "Add new" }))
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled()
  })

  it("shows why a new institution could not be added", async () => {
    createReply = { status: 409, body: { message: "Name already used" } }
    renderSelect()
    await screen.findByRole("option", { name: "Example Bank" })
    await userEvent.click(screen.getByRole("button", { name: "Add new" }))
    await userEvent.type(
      screen.getByLabelText("New institution name"),
      "Example Bank",
    )
    await userEvent.click(screen.getByRole("button", { name: "Add" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Name already used",
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it("says the institutions could not be loaded", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({}),
    })
    renderSelect()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load institutions",
    )
  })
})
