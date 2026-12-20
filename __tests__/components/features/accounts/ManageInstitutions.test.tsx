import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import ManageInstitutions from "@components/features/accounts/ManageInstitutions"
import {
  makeAssetWithoutInstitution,
  makeAssetsWithoutInstitutionResponse,
  makeInstitution,
  makeInstitutionResponse,
  makeInstitutionsResponse,
} from "@test-fixtures/institution"
import { makeCountriesResponse } from "@test-fixtures/country"

let admin = false
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ admin, isLoading: false }),
}))

const mine = makeInstitution({ used: true })
const spare = makeInstitution({ id: "i2", name: "Another Bank" })
const catalogue = makeInstitution({
  id: "i5",
  name: "Alpha Shared",
  shared: true,
  editable: false,
})
/** svc-data's order: used first, then by name. */
const institutions = [mine, catalogue, spare]

const savings = makeAssetWithoutInstitution()
const fund = makeAssetWithoutInstitution({
  assetId: "a2",
  code: "FUNDX",
  name: "Example fund",
  category: "MUTUAL FUND",
  currency: "USD",
})

interface Reply {
  status?: number
  body: unknown
}

const LIST = "GET /api/institutions"
const MISSING = "GET /api/assets/institutions/missing"

const fetchMock = jest.fn()
let replies: Record<string, Reply>

beforeEach(() => {
  admin = false
  onDirtyChange.mockReset()
  replies = {
    [LIST]: { body: makeInstitutionsResponse(institutions) },
    [MISSING]: { body: makeAssetsWithoutInstitutionResponse([savings, fund]) },
    "PATCH /api/assets/a1": { body: { data: {} } },
    "PATCH /api/assets/a2": { body: { data: {} } },
    "PATCH /api/institutions/i2": {
      body: makeInstitutionResponse({ id: "i2", name: "Credit Union" }),
    },
    "DELETE /api/institutions/i2": { status: 204, body: {} },
    "POST /api/institutions/i2/merge": { body: makeInstitutionResponse() },
    "GET /api/countries": { body: makeCountriesResponse() },
  }
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    // Each asset's picker reads the list with its country first.
    const reply =
      replies[`${init?.method ?? "GET"} ${url}`] ??
      (url.startsWith("/api/institutions?country=") ? replies[LIST] : undefined)
    if (!reply) return Promise.reject(new Error(`unrouted fetch ${url}`))
    const status = reply.status ?? 200
    return Promise.resolve({
      ok: status < 400,
      status,
      json: () => Promise.resolve(reply.body),
    })
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

const onDirtyChange = jest.fn()

/** The institutions body, as the Custom Assets tab holds it. */
const renderPage = (section?: string): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ManageInstitutions onDirtyChange={onDirtyChange} section={section} />
    </SWRConfig>,
  )
}

const bodiesOf = (method: string, url: string): unknown[] =>
  fetchMock.mock.calls
    .filter(([u, init]) => u === url && (init?.method ?? "GET") === method)
    .map(([, init]) => (init?.body ? JSON.parse(init.body) : undefined))

const callsOf = (method: string, url: string): number =>
  bodiesOf(method, url).length

/** The open tab's panel, named by its tab. */
const section = (name: string): HTMLElement =>
  screen.getByRole("tabpanel", { name: new RegExp(`^${name}`) })

const MISSING_SECTION = "Unassigned"
const OWN_SECTION = "Yours"
const SHARED_SECTION = "Shared"

/** The tabs on show, as a screen reader names them, and which is open. */
const tabNames = (): string[] =>
  screen.getAllByRole("tab").map((t) => t.textContent ?? "")
const selectedTab = (): string =>
  screen.getByRole("tab", { selected: true }).textContent ?? ""
const SAVINGS_PICKER = "Institution for Everyday savings"
const FUND_PICKER = "Institution for Example fund"

/** Opens the row's menu of actions for [name] and chooses [action]. */
const chooseAction = async (name: string, action: string): Promise<void> => {
  await userEvent.click(
    screen.getByRole("button", { name: `Actions for ${name}` }),
  )
  await userEvent.click(screen.getByRole("menuitem", { name: action }))
}

const saveButton = (): HTMLElement =>
  within(section(MISSING_SECTION)).getByRole("button", { name: "Save" })

/** The page has loaded both of its lists, and each asset's picker its own. */
const loaded = (): Promise<void> =>
  waitFor(() => {
    expect(screen.getByRole("tabpanel")).toBeInTheDocument()
    expect(screen.queryByText("Loading…")).toBeNull()
    within(screen.getByRole("tabpanel"))
      .queryAllByRole("combobox")
      .forEach((picker) => expect(picker).toBeEnabled())
  })

describe("ManageInstitutions", () => {
  describe("assets without an institution", () => {
    it("lists each asset svc-data sent, in its order, with a picker", async () => {
      renderPage()
      await loaded()
      const rows = within(section(MISSING_SECTION)).getAllByRole("rowheader")
      expect(rows.map((r) => r.firstElementChild?.textContent)).toEqual([
        "Everyday savings",
        "Example fund",
      ])
      expect(screen.getByLabelText(SAVINGS_PICKER)).toHaveValue("")
      expect(screen.getByLabelText(FUND_PICKER)).toHaveValue("")
      expect(
        within(section(MISSING_SECTION)).getAllByRole("button", {
          name: "Save",
        }),
      ).toHaveLength(1)
    })

    it("reads one list for every asset in a country, with that country first", async () => {
      renderPage()
      await loaded()
      expect(callsOf("GET", "/api/institutions?country=SG")).toBe(1)
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url).includes("assetId")),
      ).toEqual([])
    })

    it("starts a new institution on the asset's country", async () => {
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Add institution…",
      )
      const modal = screen.getByRole("dialog", { name: "Add institution" })
      expect(within(modal).getByLabelText("Country")).toHaveValue("SG")
    })

    it("leaves the country to choose when svc-data cannot tell the asset's", async () => {
      replies[MISSING] = {
        body: makeAssetsWithoutInstitutionResponse([
          savings,
          { ...fund, country: null },
        ]),
      }
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(FUND_PICKER),
        "Add institution…",
      )
      const modal = screen.getByRole("dialog", { name: "Add institution" })
      expect(within(modal).getByLabelText("Country")).toHaveValue("")
    })

    it("offers Save only once an institution is picked", async () => {
      renderPage()
      await loaded()
      expect(saveButton()).toBeDisabled()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Example Bank · Singapore",
      )
      expect(saveButton()).toBeEnabled()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "No institution",
      )
      expect(saveButton()).toBeDisabled()
    })

    it("assigns each pick through the asset update, then reads the list and the institutions again", async () => {
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Example Bank · Singapore",
      )
      replies[MISSING] = { body: makeAssetsWithoutInstitutionResponse([fund]) }
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(screen.queryByLabelText(SAVINGS_PICKER)).toBeNull(),
      )
      expect(bodiesOf("PATCH", "/api/assets/a1")).toEqual([
        {
          market: "PRIVATE",
          code: "SAVINGS",
          name: "Everyday savings",
          currency: "SGD",
          category: "ACCOUNT",
          institutionId: "i1",
        },
      ])
      expect(callsOf("PATCH", "/api/assets/a2")).toBe(0)
      expect(callsOf("GET", "/api/assets/institutions/missing")).toBe(2)
      expect(callsOf("GET", "/api/institutions")).toBe(2)
      expect(screen.getByLabelText(FUND_PICKER)).toBeInTheDocument()
      expect(screen.getByRole("status")).toHaveTextContent(
        "Saved. 1 asset given an institution.",
      )
      expect(saveButton()).toBeDisabled()
    })

    it("says which asset failed, keeps its pick and saves the rest", async () => {
      replies["PATCH /api/assets/a1"] = {
        status: 400,
        body: { message: "Not yours" },
      }
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Example Bank · Singapore",
      )
      await userEvent.selectOptions(
        screen.getByLabelText(FUND_PICKER),
        "Alpha Shared",
      )
      replies[MISSING] = {
        body: makeAssetsWithoutInstitutionResponse([savings]),
      }
      await userEvent.click(saveButton())

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Everyday savings: Not yours",
      )
      expect(callsOf("PATCH", "/api/assets/a2")).toBe(1)
      expect(screen.getByLabelText(SAVINGS_PICKER)).toHaveValue("i1")
      expect(saveButton()).toBeEnabled()
    })

    it("clears the last outcome while a new Save runs", async () => {
      replies["PATCH /api/assets/a1"] = {
        status: 400,
        body: { message: "Not yours" },
      }
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Example Bank · Singapore",
      )
      await userEvent.click(saveButton())
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Everyday savings: Not yours",
      )
      fetchMock.mockImplementationOnce(() => new Promise(() => undefined))
      await userEvent.click(saveButton())

      await waitFor(() => expect(callsOf("PATCH", "/api/assets/a1")).toBe(2))
      expect(screen.queryByRole("alert")).toBeNull()
    })

    it("hides its tab and opens Yours once a Save gives the last asset one", async () => {
      replies[MISSING] = { body: makeAssetsWithoutInstitutionResponse([fund]) }
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(FUND_PICKER),
        "Example Bank · Singapore",
      )
      replies[MISSING] = { body: makeAssetsWithoutInstitutionResponse([]) }
      await userEvent.click(saveButton())
      await waitFor(() => expect(selectedTab()).toBe("Yours2"))
      expect(tabNames()).toEqual(["Yours2", "Shared1"])
      expect(bodiesOf("PATCH", "/api/assets/a2")).toHaveLength(1)
    })

    it("keeps its tab, with no count, when the list could not be read", async () => {
      replies[MISSING] = { status: 500, body: {} }
      renderPage()
      await screen.findByRole("tabpanel", { name: /^Unassigned/ })
      expect(tabNames()).toEqual(["Unassigned", "Yours2", "Shared1"])
    })

    it("says the list could not be loaded, not that nothing is missing", async () => {
      replies[MISSING] = { status: 500, body: {} }
      renderPage()
      const panel = await screen.findByRole("tabpanel", {
        name: /^Unassigned/,
      })
      expect(await within(panel).findByRole("alert")).toHaveTextContent(
        "Failed to load the assets without an institution",
      )
      expect(
        screen.queryByText("Every account and fund has an institution."),
      ).toBeNull()
    })
  })

  describe("sections as tabs", () => {
    it("shows a tab per section, each with its count", async () => {
      renderPage()
      await loaded()
      expect(tabNames()).toEqual(["Unassigned2", "Yours2", "Shared1"])
    })

    it("opens on the assets that need an institution while there are some", async () => {
      renderPage()
      await loaded()
      expect(selectedTab()).toBe("Unassigned2")
      expect(section(MISSING_SECTION)).toHaveTextContent("Everyday savings")
    })

    it("hides that tab and opens on Yours when every asset has one", async () => {
      replies[MISSING] = { body: makeAssetsWithoutInstitutionResponse([]) }
      renderPage()
      await loaded()
      expect(tabNames()).toEqual(["Yours2", "Shared1"])
      expect(selectedTab()).toBe("Yours2")
    })

    it.each([
      ["shared", "Shared1"],
      ["yours", "Yours2"],
      ["missing", "Unassigned2"],
    ])("opens on the section the link names: %s", async (link, tab) => {
      renderPage(link)
      await loaded()
      expect(selectedTab()).toBe(tab)
    })

    it.each([["nonsense"], [""]])(
      "falls back to the default for a section it does not know: '%s'",
      async (link) => {
        renderPage(link)
        await loaded()
        expect(selectedTab()).toBe("Unassigned2")
      },
    )

    it("falls back to Yours for a linked missing tab with nothing in it", async () => {
      replies[MISSING] = { body: makeAssetsWithoutInstitutionResponse([]) }
      renderPage("missing")
      await loaded()
      expect(selectedTab()).toBe("Yours2")
    })

    it("shows each section's body, with its intro and no heading of its own", async () => {
      renderPage()
      await loaded()
      await userEvent.click(screen.getByRole("tab", { name: /^Yours/ }))
      const own = section(OWN_SECTION)
      expect(own).toHaveTextContent("Only you see these.")
      expect(
        within(own)
          .getAllByRole("rowheader")
          .map((r) => r.textContent),
      ).toEqual(["Example Bank", "Another Bank"])
      expect(within(own).queryByRole("heading")).toBeNull()

      await userEvent.click(screen.getByRole("tab", { name: /^Shared/ }))
      const shared = section(SHARED_SECTION)
      expect(shared).toHaveTextContent("The catalogue every user picks from.")
      expect(within(shared).getByRole("rowheader")).toHaveTextContent(
        "Alpha Shared",
      )
      expect(screen.queryByLabelText(SAVINGS_PICKER)).toBeNull()
    })

    it("keeps a pick across a switch of section, still unsaved", async () => {
      renderPage()
      await loaded()
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Example Bank · Singapore",
      )
      await userEvent.click(screen.getByRole("tab", { name: /^Shared/ }))
      expect(onDirtyChange).toHaveBeenLastCalledWith(1)
      await userEvent.click(screen.getByRole("tab", { name: /^Unassigned/ }))
      await loaded()
      expect(screen.getByLabelText(SAVINGS_PICKER)).toHaveValue("i1")
    })

    it("offers the add on Yours to everyone, and on Shared only to an admin", async () => {
      renderPage("yours")
      await loaded()
      expect(screen.getByLabelText("New institution name")).toBeInTheDocument()
      expect(screen.queryByLabelText("New shared institution name")).toBeNull()
      await userEvent.click(screen.getByRole("tab", { name: /^Shared/ }))
      expect(screen.queryByLabelText("New shared institution name")).toBeNull()
      expect(screen.queryByLabelText("New institution name")).toBeNull()
    })
  })

  describe("on the Custom Assets tab", () => {
    it("says what institutions are for, with no way back or heading of its own", async () => {
      renderPage()
      await loaded()
      expect(
        screen.getByText(/The banks and fund houses your accounts and funds/),
      ).toBeInTheDocument()
      expect(screen.queryByRole("link", { name: /Custom Assets/ })).toBeNull()
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
    })

    it("reports each unsaved pick, so leaving the tab asks first", async () => {
      renderPage()
      await loaded()
      expect(onDirtyChange).toHaveBeenLastCalledWith(0)
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "Example Bank · Singapore",
      )
      expect(onDirtyChange).toHaveBeenLastCalledWith(1)
      await userEvent.selectOptions(
        screen.getByLabelText(SAVINGS_PICKER),
        "No institution",
      )
      expect(onDirtyChange).toHaveBeenLastCalledWith(0)
    })
  })

  describe("your institutions", () => {
    const own = (): ReturnType<typeof within> => within(section(OWN_SECTION))

    it("keeps Edit on the row and puts merge and delete in a menu", async () => {
      renderPage("yours")
      await loaded()
      const row = own().getByRole("row", { name: /Another Bank/ })
      expect(
        within(row)
          .getAllByRole("button")
          .map((b) => b.getAttribute("aria-label")),
      ).toEqual(["Edit Another Bank", "Actions for Another Bank"])
      await userEvent.click(
        within(row).getByRole("button", { name: "Actions for Another Bank" }),
      )
      expect(
        within(row)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(["Merge into…", "Delete"])
    })

    it("adds in the table's own columns: the name under names, the country under countries", async () => {
      renderPage("yours")
      await loaded()
      const name = own().getByLabelText("New institution name")
      const country = own().getByLabelText("Country of new institution")
      const cellIndex = (el: HTMLElement): number =>
        (el.closest("td, th") as HTMLTableCellElement).cellIndex
      expect(cellIndex(name)).toBe(0)
      expect(cellIndex(country)).toBe(1)
      expect(name.closest("table")).toBe(
        own().getAllByRole("rowheader")[0].closest("table"),
      )
    })

    it("lists only the user's own, in svc-data's order", async () => {
      renderPage("yours")
      await loaded()
      expect(
        own()
          .getAllByRole("rowheader")
          .map((r: HTMLElement) => r.textContent),
      ).toEqual(["Example Bank", "Another Bank"])
    })

    it("shows each one's country", async () => {
      renderPage("yours")
      await loaded()
      const row = own().getByRole("row", { name: /Another Bank/ })
      expect(within(row).getByText("Singapore")).toBeInTheDocument()
    })

    it("edits the name inline, sends only what changed and reads the list again", async () => {
      renderPage("yours")
      await loaded()
      await userEvent.click(
        own().getByRole("button", { name: "Edit Another Bank" }),
      )
      const input = own().getByLabelText("Name of Another Bank")
      expect(input).toHaveValue("Another Bank")
      expect(own().getByLabelText("Country of Another Bank")).toHaveValue("SG")
      await userEvent.clear(input)
      await userEvent.type(input, " Credit Union ")
      replies[LIST] = {
        body: makeInstitutionsResponse([
          mine,
          catalogue,
          { ...spare, name: "Credit Union" },
        ]),
      }
      await userEvent.click(own().getByRole("button", { name: "Save changes" }))

      expect(await own().findByText("Credit Union")).toBeInTheDocument()
      expect(bodiesOf("PATCH", "/api/institutions/i2")).toEqual([
        { name: "Credit Union" },
      ])
      expect(own().queryByLabelText(/^Name of/)).toBeNull()
    })

    it("edits the country", async () => {
      replies["PATCH /api/institutions/i2"] = {
        body: makeInstitutionResponse({ ...spare, country: "GB" }),
      }
      renderPage("yours")
      await loaded()
      await userEvent.click(
        own().getByRole("button", { name: "Edit Another Bank" }),
      )
      await userEvent.selectOptions(
        own().getByLabelText("Country of Another Bank"),
        "United Kingdom",
      )
      replies[LIST] = {
        body: makeInstitutionsResponse([
          mine,
          catalogue,
          { ...spare, country: "GB" },
        ]),
      }
      await userEvent.click(own().getByRole("button", { name: "Save changes" }))

      await waitFor(() => expect(own().queryByLabelText(/^Name of/)).toBeNull())
      expect(bodiesOf("PATCH", "/api/institutions/i2")).toEqual([
        { country: "GB" },
      ])
      const row = own().getByRole("row", { name: /Another Bank/ })
      expect(within(row).getByText("United Kingdom")).toBeInTheDocument()
    })

    it("does not offer to save a blank or unchanged edit, and cancels back", async () => {
      renderPage("yours")
      await loaded()
      await userEvent.click(
        own().getByRole("button", { name: "Edit Another Bank" }),
      )
      const save = own().getByRole("button", { name: "Save changes" })
      expect(save).toBeDisabled()
      await userEvent.clear(own().getByLabelText("Name of Another Bank"))
      expect(save).toBeDisabled()
      await userEvent.click(own().getByRole("button", { name: "Cancel" }))
      expect(own().queryByLabelText(/^Name of/)).toBeNull()
      expect(callsOf("PATCH", "/api/institutions/i2")).toBe(0)
    })

    it("shows a clash with another of the same name and country in the row, and stays on the edit", async () => {
      replies["PATCH /api/institutions/i2"] = {
        status: 400,
        body: { message: "Example Bank already exists in Singapore" },
      }
      renderPage("yours")
      await loaded()
      await userEvent.click(
        own().getByRole("button", { name: "Edit Another Bank" }),
      )
      const input = own().getByLabelText("Name of Another Bank")
      await userEvent.clear(input)
      await userEvent.type(input, "Example Bank")
      await userEvent.click(own().getByRole("button", { name: "Save changes" }))
      const row = input.closest("tr") as HTMLElement
      expect(await within(row).findByRole("alert")).toHaveTextContent(
        "Example Bank already exists in Singapore",
      )
      expect(screen.getAllByRole("alert")).toHaveLength(1)
      expect(input).toHaveValue("Example Bank")
    })

    it("marks those with no country and counts them, and a country must be chosen to save", async () => {
      replies[LIST] = {
        body: makeInstitutionsResponse([
          mine,
          catalogue,
          { ...spare, country: null },
        ]),
      }
      replies["PATCH /api/institutions/i2"] = {
        body: makeInstitutionResponse({ ...spare, country: "NZ" }),
      }
      renderPage("yours")
      await loaded()
      expect(
        own().getByText("1 institution needs a country."),
      ).toBeInTheDocument()
      const row = own().getByRole("row", { name: /Another Bank/ })
      expect(within(row).getByText("Needs a country")).toBeInTheDocument()
      expect(
        within(own().getByRole("row", { name: /Example Bank/ })).queryByText(
          "Needs a country",
        ),
      ).toBeNull()

      await userEvent.click(
        own().getByRole("button", { name: "Edit Another Bank" }),
      )
      const country = own().getByLabelText("Country of Another Bank")
      expect(country).toHaveValue("")
      await userEvent.type(own().getByLabelText("Name of Another Bank"), "s")
      expect(own().getByRole("button", { name: "Save changes" })).toBeDisabled()
      await userEvent.selectOptions(country, "New Zealand")
      await userEvent.click(own().getByRole("button", { name: "Save changes" }))
      await waitFor(() =>
        expect(bodiesOf("PATCH", "/api/institutions/i2")).toEqual([
          { name: "Another Banks", country: "NZ" },
        ]),
      )
    })

    it("says nothing about countries when every one has one", async () => {
      renderPage("yours")
      await loaded()
      expect(own().queryByText(/needs? a country/)).toBeNull()
    })

    it("adds one of the user's own, starting on the user's own country", async () => {
      replies["POST /api/institutions"] = {
        body: makeInstitutionResponse({ id: "i8", name: "Credit Union" }),
      }
      renderPage("yours")
      await loaded()
      await userEvent.type(
        own().getByLabelText("New institution name"),
        "Credit Union",
      )
      // No asset to go by, so it starts on the user's own country.
      await waitFor(() =>
        expect(own().getByLabelText("Country of new institution")).toHaveValue(
          "SG",
        ),
      )
      await userEvent.click(own().getByRole("button", { name: "Add" }))
      await waitFor(() =>
        expect(bodiesOf("POST", "/api/institutions")).toEqual([
          { name: "Credit Union", country: "SG", shared: false },
        ]),
      )
    })

    it("merges one into another the user picks, after a confirm", async () => {
      renderPage("yours")
      await loaded()
      await chooseAction("Another Bank", "Merge into…")
      const target = own().getByLabelText("Merge Another Bank into")
      // Every other institution, in svc-data's order, with its country; never itself.
      expect(
        within(target)
          .getAllByRole("option")
          .map((o: HTMLElement) => o.textContent),
      ).toEqual([
        "Choose…",
        "Example Bank · Singapore",
        "Alpha Shared · Singapore",
      ])
      expect(own().getByRole("button", { name: "Merge" })).toBeDisabled()
      await userEvent.selectOptions(target, "Example Bank · Singapore")
      await userEvent.click(own().getByRole("button", { name: "Merge" }))

      const confirm = screen.getByRole("dialog", {
        name: "Merge Another Bank into Example Bank?",
      })
      expect(confirm).toHaveTextContent(
        "Your assets held with Another Bank move to Example Bank, and Another Bank is deleted.",
      )
      expect(callsOf("POST", "/api/institutions/i2/merge")).toBe(0)
      replies[LIST] = { body: makeInstitutionsResponse([mine, catalogue]) }
      await userEvent.click(
        within(confirm).getByRole("button", { name: "Merge" }),
      )

      await waitFor(() => expect(own().queryByText("Another Bank")).toBeNull())
      expect(bodiesOf("POST", "/api/institutions/i2/merge")).toEqual([
        { into: "i1" },
      ])
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("merges nothing when the confirm is cancelled", async () => {
      renderPage("yours")
      await loaded()
      await chooseAction("Another Bank", "Merge into…")
      await userEvent.selectOptions(
        own().getByLabelText("Merge Another Bank into"),
        "Alpha Shared · Singapore",
      )
      await userEvent.click(own().getByRole("button", { name: "Merge" }))
      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Cancel",
        }),
      )
      expect(callsOf("POST", "/api/institutions/i2/merge")).toBe(0)
      expect(own().getByText("Another Bank")).toBeInTheDocument()
    })

    it("deletes one after a confirm that says its assets lose it", async () => {
      renderPage("yours")
      await loaded()
      await chooseAction("Another Bank", "Delete")
      const confirm = screen.getByRole("dialog", {
        name: "Delete Another Bank?",
      })
      expect(confirm).toHaveTextContent(
        "Its accounts and funds stay, with no institution.",
      )
      expect(callsOf("DELETE", "/api/institutions/i2")).toBe(0)
      replies[LIST] = { body: makeInstitutionsResponse([mine, catalogue]) }
      await userEvent.click(
        within(confirm).getByRole("button", { name: "Delete" }),
      )

      await waitFor(() => expect(own().queryByText("Another Bank")).toBeNull())
      expect(callsOf("DELETE", "/api/institutions/i2")).toBe(1)
      // Its assets now have none, so the list of those is read again.
      await waitFor(() =>
        expect(callsOf("GET", "/api/assets/institutions/missing")).toBe(2),
      )
    })

    it("keeps the confirm open with why a delete failed", async () => {
      replies["DELETE /api/institutions/i2"] = {
        status: 409,
        body: { message: "Still in use" },
      }
      renderPage("yours")
      await loaded()
      await chooseAction("Another Bank", "Delete")
      const confirm = screen.getByRole("dialog", {
        name: "Delete Another Bank?",
      })
      await userEvent.click(
        within(confirm).getByRole("button", { name: "Delete" }),
      )

      expect(await within(confirm).findByRole("alert")).toHaveTextContent(
        "Still in use",
      )
      expect(
        screen.getByRole("dialog", { name: "Delete Another Bank?" }),
      ).toBeInTheDocument()
      expect(screen.getAllByRole("alert")).toHaveLength(1)
    })

    it("says so when the user has none of their own", async () => {
      replies[LIST] = { body: makeInstitutionsResponse([catalogue]) }
      renderPage("yours")
      await loaded()
      expect(
        own().getByText("You have not added an institution of your own."),
      ).toBeInTheDocument()
    })
  })

  describe("shared institutions", () => {
    const shared = (): ReturnType<typeof within> =>
      within(section(SHARED_SECTION))

    it("lists them read-only for a user who cannot change them", async () => {
      renderPage("shared")
      await loaded()
      expect(shared().getByRole("rowheader")).toHaveTextContent("Alpha Shared")
      expect(shared().queryByRole("button")).toBeNull()
      expect(shared().queryByRole("textbox")).toBeNull()
    })

    it("marks a shared one with no country, which only those who may change it can edit", async () => {
      replies[LIST] = {
        body: makeInstitutionsResponse([
          mine,
          { ...catalogue, country: null },
          spare,
        ]),
      }
      renderPage("shared")
      await loaded()
      expect(shared().getByText("Needs a country")).toBeInTheDocument()
      expect(shared().queryByRole("button")).toBeNull()
    })

    it("offers edit and delete, never merge, on one svc-data marks editable", async () => {
      replies[LIST] = {
        body: makeInstitutionsResponse([
          mine,
          { ...catalogue, editable: true },
          spare,
        ]),
      }
      replies["PATCH /api/institutions/i5"] = {
        body: makeInstitutionResponse({ ...catalogue, name: "Alpha Group" }),
      }
      renderPage("shared")
      await loaded()
      await userEvent.click(
        shared().getByRole("button", { name: "Actions for Alpha Shared" }),
      )
      expect(
        screen.getAllByRole("menuitem").map((item) => item.textContent),
      ).toEqual(["Delete"])
      await userEvent.keyboard("{Escape}")
      await userEvent.click(
        shared().getByRole("button", { name: "Edit Alpha Shared" }),
      )
      const input = shared().getByLabelText("Name of Alpha Shared")
      await userEvent.clear(input)
      await userEvent.type(input, "Alpha Group")
      await userEvent.click(
        shared().getByRole("button", { name: "Save changes" }),
      )
      await waitFor(() =>
        expect(bodiesOf("PATCH", "/api/institutions/i5")).toEqual([
          { name: "Alpha Group" },
        ]),
      )
    })

    it("lets an admin add a shared one", async () => {
      admin = true
      replies["POST /api/institutions"] = {
        status: 201,
        body: makeInstitutionResponse({
          id: "i6",
          name: "Beta Shared",
          shared: true,
        }),
      }
      renderPage("shared")
      await loaded()
      await userEvent.type(
        shared().getByLabelText("New shared institution name"),
        " Beta Shared ",
      )
      const add = shared().getByRole("button", { name: "Add" })
      await userEvent.selectOptions(
        shared().getByLabelText("Country of new shared institution"),
        "United Kingdom",
      )
      await userEvent.click(add)
      await waitFor(() =>
        expect(bodiesOf("POST", "/api/institutions")).toEqual([
          { name: "Beta Shared", country: "GB", shared: true },
        ]),
      )
      await waitFor(() => expect(callsOf("GET", "/api/institutions")).toBe(2))
    })

    it("offers an admin the add while the catalogue is empty", async () => {
      admin = true
      replies[LIST] = { body: makeInstitutionsResponse([mine, spare]) }
      renderPage("shared")
      await loaded()
      expect(
        shared().getByLabelText("New shared institution name"),
      ).toBeInTheDocument()
    })

    it("offers no add to a user who is not an admin", async () => {
      renderPage("shared")
      await loaded()
      expect(screen.queryByLabelText("New shared institution name")).toBeNull()
    })

    it("says so when the catalogue is empty", async () => {
      replies[LIST] = { body: makeInstitutionsResponse([mine, spare]) }
      renderPage("shared")
      await loaded()
      expect(
        shared().getByText("No shared institutions yet."),
      ).toBeInTheDocument()
    })
  })

  it("says the institutions could not be loaded, in place of either list", async () => {
    replies[LIST] = { status: 500, body: {} }
    renderPage("yours")
    expect(await screen.findAllByRole("alert")).not.toHaveLength(0)
    expect(screen.getByText("Failed to load institutions")).toBeInTheDocument()
    expect(
      screen.queryByText("You have not added an institution of your own."),
    ).toBeNull()
    expect(screen.queryByText("No shared institutions yet.")).toBeNull()
  })
})
