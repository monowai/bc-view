import React, { useState } from "react"
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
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
/**
 * svc-data's order: the ones the user's assets name first, then the asset's
 * country, then the other countries, then those with no country.
 */
const served = (): ReturnType<typeof makeInstitutionsResponse> =>
  makeInstitutionsResponse([
    makeInstitution({ used: true }),
    makeInstitution({
      id: "i4",
      name: "Zeta Shared",
      shared: true,
      used: true,
      country: "GB",
    }),
    makeInstitution({ id: "i2", name: "Another Bank" }),
    makeInstitution({ id: "i5", name: "Alpha Shared", shared: true }),
    makeInstitution({
      id: "i6",
      name: "Kiwi Shared",
      shared: true,
      country: "NZ",
    }),
    makeInstitution({
      id: "i7",
      name: "Legacy Shared",
      shared: true,
      country: null,
    }),
  ])
let list = served()
let createReply: { status: number; body: unknown }

beforeEach(() => {
  list = served()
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
  assetId,
}: {
  initial: string
  disabled?: boolean
  assetId?: string
}): React.ReactElement {
  const [value, setValue] = useState(initial)
  return (
    <InstitutionSelect
      value={value}
      disabled={disabled}
      assetId={assetId}
      onChange={(id) => {
        onChange(id)
        setValue(id)
      }}
    />
  )
}

const renderSelect = (initial = "", assetId?: string): void => {
  onChange.mockReset()
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <Harness initial={initial} assetId={assetId} />
    </SWRConfig>,
  )
}

describe("InstitutionSelect", () => {
  it("lists svc-data's order under the used ones, then a heading per country, after a no-institution option and before the add option", async () => {
    renderSelect()
    await screen.findByRole("option", { name: "Example Bank" })
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "No institution",
      "Example Bank",
      "Zeta Shared",
      "Another Bank (yours)",
      "Alpha Shared",
      "Kiwi Shared",
      "Legacy Shared",
      "Add institution…",
    ])
    const groups = screen.getAllByRole("group")
    expect(
      groups.map((g) => [
        g.getAttribute("label"),
        within(g)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ]),
    ).toEqual([
      ["Used by you", ["Example Bank", "Zeta Shared"]],
      ["Singapore", ["Another Bank (yours)", "Alpha Shared"]],
      ["New Zealand", ["Kiwi Shared"]],
      ["No country", ["Legacy Shared"]],
    ])
  })

  it("leaves out a heading with nothing under it", async () => {
    list = makeInstitutionsResponse([
      makeInstitution({ id: "i5", name: "Alpha Shared", shared: true }),
    ])
    renderSelect()
    await screen.findByRole("option", { name: "Alpha Shared" })
    expect(
      screen.getAllByRole("group").map((g) => g.getAttribute("label")),
    ).toEqual(["Singapore"])
  })

  it("asks for the list in the order of the asset it edits", async () => {
    renderSelect("", "a/1")
    await screen.findByRole("option", { name: "Example Bank" })
    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls).toContain("/api/institutions?assetId=a%2F1")
    expect(urls).not.toContain("/api/institutions")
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

  describe("adding a new institution", () => {
    const chooseAdd = (): Promise<void> =>
      userEvent.selectOptions(
        screen.getByLabelText("Institution"),
        "Add institution…",
      )
    const modal = (): HTMLElement =>
      screen.getByRole("dialog", { name: "Add institution" })
    const openModal = async (initial = "", assetId?: string): Promise<void> => {
      renderSelect(initial, assetId)
      await screen.findByRole("option", { name: "Example Bank" })
      await chooseAdd()
    }

    it("opens a modal for the name, not a form in the page", async () => {
      renderSelect()
      await screen.findByRole("option", { name: "Example Bank" })
      expect(screen.queryByLabelText("New institution name")).toBeNull()
      expect(screen.queryByRole("button", { name: "Add new" })).toBeNull()
      await chooseAdd()
      // Choosing it opens the modal; it is never the institution chosen.
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByLabelText("Institution")).toHaveValue("")
      expect(
        within(modal()).getByLabelText("New institution name"),
      ).toHaveFocus()
      expect(
        within(modal()).getByRole("button", { name: "Add" }),
      ).toBeDisabled()
      // With no asset to go by, the country is the user's to choose.
      expect(within(modal()).getByLabelText("Country")).toHaveValue("")
    })

    it("needs a country as well as a name before it adds", async () => {
      await openModal()
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "Credit Union",
      )
      const add = within(modal()).getByRole("button", { name: "Add" })
      expect(add).toBeDisabled()
      await userEvent.selectOptions(
        within(modal()).getByLabelText("Country"),
        "Singapore",
      )
      expect(add).toBeEnabled()
    })

    it("adds it with its country, selects it and closes the modal", async () => {
      await openModal()
      list = makeInstitutionsResponse([
        ...list.data,
        makeInstitution({ id: "i3", name: "Credit Union" }),
      ])
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        " Credit Union ",
      )
      await userEvent.selectOptions(
        within(modal()).getByLabelText("Country"),
        "New Zealand",
      )
      await userEvent.click(screen.getByRole("button", { name: "Add" }))

      await waitFor(() => expect(onChange).toHaveBeenCalledWith("i3"))
      const post = fetchMock.mock.calls.find(
        ([, init]) => init?.method === "POST",
      )
      expect(JSON.parse(post[1].body)).toEqual({
        name: "Credit Union",
        country: "NZ",
        shared: false,
      })
      await waitFor(() =>
        expect(screen.getByLabelText("Institution")).toHaveValue("i3"),
      )
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("selects the shared institution svc-data answers with, and shows no error", async () => {
      // The name matched one in the shared catalogue: 200 with that one.
      createReply = {
        status: 200,
        body: makeInstitutionResponse({
          id: "i5",
          name: "Alpha Shared",
          shared: true,
          editable: false,
        }),
      }
      await openModal("", "a1")
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "alpha shared",
      )
      await userEvent.click(screen.getByRole("button", { name: "Add" }))

      await waitFor(() => expect(onChange).toHaveBeenCalledWith("i5"))
      await waitFor(() =>
        expect(screen.getByLabelText("Institution")).toHaveValue("i5"),
      )
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(screen.queryByRole("alert")).toBeNull()
    })

    it("starts on the asset's country: the first svc-data lists after the used ones", async () => {
      await openModal("", "a1")
      expect(within(modal()).getByLabelText("Country")).toHaveValue("SG")
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "Credit Union",
      )
      await userEvent.click(screen.getByRole("button", { name: "Add" }))
      await waitFor(() => expect(onChange).toHaveBeenCalledWith("i3"))
      const post = fetchMock.mock.calls.find(
        ([, init]) => init?.method === "POST",
      )
      expect(JSON.parse(post[1].body)).toMatchObject({ country: "SG" })
    })

    it("adds on Enter, without submitting a form it sits inside", async () => {
      const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault())
      onChange.mockReset()
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <form onSubmit={onSubmit}>
            <Harness initial="" assetId="a1" />
            <button type="submit">{"Submit"}</button>
          </form>
        </SWRConfig>,
      )
      await screen.findByRole("option", { name: "Example Bank" })
      await chooseAdd()
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "Credit Union{Enter}",
      )
      await waitFor(() => expect(onChange).toHaveBeenCalledWith("i3"))
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it("adds once when Enter is pressed again while the add runs", async () => {
      await openModal("", "a1")
      const posts = (): number =>
        fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")
          .length
      fetchMock.mockImplementationOnce(() => new Promise(() => undefined))
      const name = screen.getByLabelText("New institution name")
      await userEvent.type(name, "Credit Union{Enter}")
      await waitFor(() => expect(posts()).toBe(1))
      fireEvent.keyDown(name.parentElement as HTMLElement, { key: "Enter" })
      expect(posts()).toBe(1)
    })

    it("shows why it could not be added, in the modal, and stays open", async () => {
      createReply = { status: 409, body: { message: "Name already used" } }
      await openModal("", "a1")
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "Example Bank",
      )
      await userEvent.click(screen.getByRole("button", { name: "Add" }))
      expect(await within(modal()).findByRole("alert")).toHaveTextContent(
        "Name already used",
      )
      expect(screen.getByLabelText("New institution name")).toHaveValue(
        "Example Bank",
      )
      expect(onChange).not.toHaveBeenCalled()
    })

    it.each([
      [
        "Cancel",
        () => userEvent.click(screen.getByRole("button", { name: "Cancel" })),
      ],
      ["Escape", () => userEvent.keyboard("{Escape}")],
    ])("leaves the selection alone on %s", async (_, dismiss) => {
      await openModal("i2")
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "Credit Union",
      )
      await dismiss()
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(screen.getByLabelText("Institution")).toHaveValue("i2")
      expect(onChange).not.toHaveBeenCalled()
      expect(
        fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
      ).toBe(false)
    })

    it("starts empty again after a cancelled name", async () => {
      await openModal()
      await userEvent.type(
        screen.getByLabelText("New institution name"),
        "Credit Union",
      )
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
      await chooseAdd()
      expect(screen.getByLabelText("New institution name")).toHaveValue("")
    })

    it("is not offered while the parent form is submitting", async () => {
      onChange.mockReset()
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <Harness initial="" disabled />
        </SWRConfig>,
      )
      await screen.findByRole("option", { name: "Example Bank" })
      expect(screen.getByLabelText("Institution")).toBeDisabled()
    })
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
