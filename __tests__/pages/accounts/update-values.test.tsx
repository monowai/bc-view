import React from "react"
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
import UpdateValuesPage from "@pages/accounts/update-values"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { formatDate, todayIso } from "@lib/formatters"
import type { Asset, AssetEdits } from "types/beancounter"
import { USD, makeAsset, makeAssetEdits } from "@test-fixtures/asset"
import {
  makeAssetPosition,
  makeAssetPositionsResponse,
  makePosition,
} from "@test-fixtures/holdings"
import {
  makePriceHistoryResponse,
  makePricePoint,
} from "@test-fixtures/marketData"
import { priceHistoryRange } from "@lib/assets/priceHistory"
import {
  makeAssetValuation,
  makeAssetValuationsResponse,
  makeInstitution,
  makeInstitutionsResponse,
  makeUnplacedValuation,
} from "@test-fixtures/institution"
import { makePortfolio } from "@test-fixtures/portfolio"

jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ admin: false, isLoading: false }),
}))
jest.mock("@components/features/accounts/EditAccountDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    onSave: (assetId: string, edits: AssetEdits) => Promise<void>
  }) => (
    <div role="dialog">
      <span>{`editing ${p.asset.name}`}</span>
      <button
        onClick={() =>
          void p.onSave(
            p.asset.id,
            makeAssetEdits({ category: "MUTUAL FUND", institutionId: "i1" }),
          )
        }
      >
        {"save-institution"}
      </button>
    </div>
  ),
}))

jest.mock("@components/features/holdings/SetBalanceDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    onClose: () => void
    onComplete: () => Promise<void>
  }) => (
    <div role="dialog">
      <span>{`setting ${p.asset.name}`}</span>
      <button onClick={() => void p.onComplete()}>{"set-buckets"}</button>
      <button onClick={p.onClose}>{"cancel-buckets"}</button>
    </div>
  ),
}))

const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })
const kids = makePortfolio({ id: "pf-kids", code: "KIDS", name: "Kids" })
const spare = makePortfolio({ id: "pf-spare", code: "SPARE", name: "Spare" })

// Portfolios shared with the user: svc-data never lists them for an asset.
const managed = makePortfolio({
  id: "pf-managed",
  code: "MANAGED",
  name: "Managed",
})
/** The user's own portfolios, as svc-data lists them on each asset. */
const own = [core.id, kids.id, spare.id]

const savings = makeAssetValuation({ portfolioIds: own })
const cheque = makeAssetValuation({
  portfolioIds: own,
  assetId: "a3",
  code: "CHEQUE",
  name: "Cheque",
  valuedAt: "2026-12-10",
  due: false,
})
const fund = makeUnplacedValuation({ portfolioIds: own })

/** svc-data's order: one institution's accounts either side of an unplaced fund. */
const listed = [savings, fund, cheque]

/** What svc-data sends once everything has been confirmed, in its new order. */
const allChecked = makeAssetValuationsResponse({
  dueCount: 0,
  assets: [cheque, fund, savings].map((a) => ({
    ...a,
    valuedAt: "2026-12-17",
    due: false,
  })),
})

/** svc-data's order of the institutions the user sees, used ones first. */
const institutions = [
  makeInstitution({ id: "i2", name: "Other Bank", used: true }),
  makeInstitution({ id: "i1", name: "Example Bank", used: true }),
  makeInstitution({ id: "i3", name: "Third Bank", shared: true }),
]

interface Reply {
  status?: number
  body: unknown
}

const fetchMock = jest.fn()
let replies: Record<string, Reply>

const positionsOf = (balance: number): Reply => ({
  body: makeAssetPositionsResponse([
    makeAssetPosition({ portfolio: core, balance }),
  ]),
})

/** A fund holding: units, and the value svc-position worked out for them. */
const fundHolding = (
  portfolio: typeof core,
  units: number,
  marketValue: number,
): ReturnType<typeof makeAssetPosition> =>
  makeAssetPosition({
    portfolio,
    balance: units,
    position: makePosition({
      buckets: [ValueIn.TRADE],
      moneyValues: { marketValue, currency: USD },
      quantityValues: { total: units },
    }),
  })

beforeEach(() => {
  replies = {
    "GET /api/assets/valuations": {
      body: makeAssetValuationsResponse({ assets: listed }),
    },
    "GET /api/assets/a1/positions?date=today": positionsOf(100),
    "GET /api/assets/a3/positions?date=today": positionsOf(40),
    // 800 units at the stored 1.5 would be 1,200: the value shown is the server's.
    "GET /api/assets/a2/positions?date=today": {
      body: makeAssetPositionsResponse([fundHolding(core, 800, 1234.5)]),
    },
    "POST /api/prices/bulk": {
      body: {
        data: {
          today: [{ asset: { id: "a2" }, priceDate: "2026-11-20", close: 1.5 }],
        },
      },
    },
    "POST /api/trns": { body: { data: [] } },
    "POST /api/prices/write": { body: { data: {} } },
    "POST /api/assets/valuations/confirm": { body: allChecked },
    "GET /api/institutions": { body: makeInstitutionsResponse(institutions) },
  }
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    // A move menu reads the list with its asset's country first.
    const reply =
      replies[`${init?.method ?? "GET"} ${url}`] ??
      (url.startsWith("/api/institutions?country=")
        ? replies["GET /api/institutions"]
        : undefined)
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

const renderPage = (): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <UpdateValuesPage />
    </SWRConfig>,
  )
}

const bodiesOf = (method: string, url: string): unknown[] =>
  fetchMock.mock.calls
    .filter(([u, init]) => u === url && (init?.method ?? "GET") === method)
    .map(([, init]) => JSON.parse(init.body))

const callsOf = (method: string, url: string): number =>
  fetchMock.mock.calls.filter(
    ([u, init]) => u === url && (init?.method ?? "GET") === method,
  ).length

const CONFIRM = "/api/assets/valuations/confirm"
const SAVINGS_BALANCE = "New balance for Everyday savings in Core"
const HELD_FAILED = "Could not load where it is held"
const FUND_PRICE = "New price for Example fund"

/** The fund's stored price has arrived: it shows as the input's placeholder. */
const priceLoaded = (): Promise<void> =>
  waitFor(() =>
    expect(screen.getByLabelText(FUND_PRICE)).toHaveAttribute(
      "placeholder",
      "1.5",
    ),
  )

const saveButton = (): HTMLElement =>
  screen.getByRole("button", { name: "Save" })

/** The asset named at the head of each row, top to bottom. */
const rowOrder = (): string[] =>
  screen
    .getAllByRole("rowheader")
    .map((cell) => cell.querySelector(".font-medium")?.textContent ?? "")

const retype = async (input: HTMLElement, text: string): Promise<void> => {
  await userEvent.clear(input)
  await userEvent.type(input, text)
}

describe("/accounts/update-values", () => {
  describe("groups by institution", () => {
    // A third institution, up to date: its group starts closed.
    const term = makeAssetValuation({
      portfolioIds: own,
      assetId: "a4",
      code: "TERM",
      name: "Term deposit",
      institutionId: "i2",
      institutionName: "Other Bank",
      valuedAt: "2026-12-12",
      due: false,
    })
    const TERM_BALANCE = "New balance for Term deposit in Core"
    const withTerm = (assets = [...listed, term]): void => {
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({ assets }),
      }
      replies["GET /api/assets/a4/positions?date=today"] = positionsOf(70)
    }
    const group = (name: string): HTMLElement =>
      screen.getByRole("button", { name: new RegExp(`^${name}`) })
    /** The institution at the head of each group, top to bottom. */
    const groupOrder = (): string[] =>
      screen
        .getAllByRole("button", { name: / assets?/ })
        .map(
          (button) => button.firstElementChild?.nextSibling?.textContent ?? "",
        )

    it("places each group by its first asset in svc-data's order, rows in the order sent", async () => {
      withTerm()
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(groupOrder()).toEqual([
        "Example Bank",
        "No institution",
        "Other Bank",
      ])
      expect(rowOrder()).toEqual(["Everyday savings", "Cheque", "Example fund"])
      expect(screen.getAllByRole("button", { name: /^Sav/ })).toHaveLength(1)
    })

    it("names each institution's country quietly beside it, as svc-data sent it", async () => {
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(group("Example Bank")).toHaveTextContent(
        /^Example Bank· Singapore/,
      )
      expect(group("No institution")).not.toHaveTextContent("·")
    })

    it("follows svc-data when it sends another order", async () => {
      withTerm([term, fund, cheque, savings])
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(groupOrder()).toEqual([
        "Other Bank",
        "No institution",
        "Example Bank",
      ])
      expect(rowOrder()).toEqual(["Example fund", "Cheque", "Everyday savings"])
    })

    it("heads a group with its institution, how many assets it has and how many are due", async () => {
      withTerm()
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(group("Example Bank")).toHaveTextContent("2 assets")
      expect(within(group("Example Bank")).getByText("1 due")).toHaveClass(
        "bg-yellow-50",
      )
      expect(group("No institution")).toHaveTextContent("1 asset")
      expect(group("Other Bank")).toHaveTextContent("1 asset")
      expect(within(group("Other Bank")).queryByText(/due/)).toBeNull()
      expect(
        screen.queryByRole("columnheader", { name: "Institution" }),
      ).toBeNull()
    })

    it("starts a group with a due asset open and the rest closed", async () => {
      withTerm()
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(group("Example Bank")).toHaveAttribute("aria-expanded", "true")
      expect(group("No institution")).toHaveAttribute("aria-expanded", "true")
      expect(group("Other Bank")).toHaveAttribute("aria-expanded", "false")
      expect(screen.queryByLabelText(TERM_BALANCE)).toBeNull()
    })

    it("names what each header opens and closes", async () => {
      withTerm()
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      for (const name of ["Example Bank", "Other Bank"]) {
        const controls = group(name).getAttribute("aria-controls")
        expect(controls).toBeTruthy()
        expect(document.getElementById(controls ?? "")).toContainElement(
          group(name),
        )
      }
      expect(group("Example Bank").getAttribute("aria-controls")).not.toBe(
        group("Other Bank").getAttribute("aria-controls"),
      )
    })

    it("opens and closes a group from its header", async () => {
      withTerm()
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      await userEvent.click(group("Other Bank"))
      expect(group("Other Bank")).toHaveAttribute("aria-expanded", "true")
      expect(await screen.findByLabelText(TERM_BALANCE)).toBeVisible()

      await userEvent.click(group("Example Bank"))
      expect(group("Example Bank")).toHaveAttribute("aria-expanded", "false")
      expect(screen.queryByLabelText(SAVINGS_BALANCE)).toBeNull()
      expect(rowOrder()).toEqual(["Example fund", "Term deposit"])
    })

    it("opens and closes every group at once", async () => {
      withTerm()
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      await userEvent.click(screen.getByRole("button", { name: "Expand all" }))
      expect(rowOrder()).toEqual([
        "Everyday savings",
        "Cheque",
        "Example fund",
        "Term deposit",
      ])
      await userEvent.click(
        screen.getByRole("button", { name: "Collapse all" }),
      )
      expect(screen.queryByRole("rowheader")).toBeNull()
      expect(groupOrder()).toHaveLength(3)
      expect(
        screen.getByRole("button", { name: "Expand all" }),
      ).toBeInTheDocument()
    })

    it("keeps a value typed into a group since closed, and saves it", async () => {
      renderPage()
      await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
      await priceLoaded()
      await retype(screen.getByLabelText(FUND_PRICE), "2")
      await userEvent.click(group("Example Bank"))
      await userEvent.click(group("No institution"))
      expect(screen.queryByRole("rowheader")).toBeNull()
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1", "a2"] }]),
      )
      expect(callsOf("POST", "/api/trns")).toBe(1)
      expect(callsOf("POST", "/api/prices/write")).toBe(1)
    })

    it("shows a typed value again when its group is reopened", async () => {
      renderPage()
      await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
      await userEvent.click(group("Example Bank"))
      await userEvent.click(group("Example Bank"))
      expect(screen.getByLabelText(SAVINGS_BALANCE)).toHaveValue("150")
    })

    it("leaves every group as it was when a save reads the list again", async () => {
      withTerm()
      renderPage()
      await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
      await userEvent.click(group("Other Bank"))
      await userEvent.click(group("No institution"))
      // Nothing is due any longer, in a new order.
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({
          dueCount: 0,
          assets: [term, cheque, fund, savings].map((a) => ({
            ...a,
            due: false,
          })),
        }),
      }
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(groupOrder()).toEqual([
          "Other Bank",
          "Example Bank",
          "No institution",
        ]),
      )
      expect(group("Other Bank")).toHaveAttribute("aria-expanded", "true")
      expect(group("Example Bank")).toHaveAttribute("aria-expanded", "true")
      expect(group("No institution")).toHaveAttribute("aria-expanded", "false")
      expect(rowOrder()).toEqual(["Term deposit", "Cheque", "Everyday savings"])
    })

    it("drops a group whose every row is hidden, and still counts the row", async () => {
      withTerm()
      replies["GET /api/assets/a4/positions?date=today"] = positionsOf(0)
      renderPage()
      expect(
        await screen.findByText("1 zero balance is hidden"),
      ).toBeInTheDocument()
      expect(groupOrder()).toEqual(["Example Bank", "No institution"])
      await userEvent.click(
        screen.getByRole("checkbox", { name: "Hide zero balances" }),
      )
      expect(groupOrder()).toEqual([
        "Example Bank",
        "No institution",
        "Other Bank",
      ])
    })

    it("leaves managing institutions to the Institutions tab", async () => {
      renderPage()
      await screen.findByText("Example Bank")
      expect(
        screen.queryByRole("link", { name: "Manage institutions" }),
      ).not.toBeInTheDocument()
    })

    it("counts in a group only the assets on show", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText("1 zero balance is hidden")
      expect(group("Example Bank")).toHaveTextContent("1 asset")
      expect(group("Example Bank")).not.toHaveTextContent("1 assets")
    })
  })

  it("draws the list once, after the balances, so a hidden zero balance never shows first", async () => {
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const answer = fetchMock.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<unknown>
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url.includes("/positions")
        ? held.then(() => answer(url, init))
        : answer(url, init),
    )
    renderPage()
    await waitFor(() =>
      expect(callsOf("GET", "/api/assets/valuations")).toBe(1),
    )
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).includes("/positions"),
        ),
      ).toBe(true),
    )
    expect(screen.queryAllByRole("rowheader")).toEqual([])
    expect(screen.getByRole("status")).toHaveTextContent("Loading…")

    release()
    expect(await screen.findByLabelText(SAVINGS_BALANCE)).toBeInTheDocument()
  })

  it("keeps an asset's code and currency out of the row, in a tooltip on its name", async () => {
    renderPage()
    await screen.findByLabelText(SAVINGS_BALANCE)
    const code = `${savings.code} · ${savings.currency}`
    const header = screen.getByRole("rowheader", {
      name: new RegExp(savings.name),
    })
    const visible = within(header).getByText(code)
    expect(visible).toHaveClass("sr-only")
    expect(within(header).getAllByText(code)).toHaveLength(1)
    await userEvent.hover(within(header).getByText(savings.name))
    expect(within(header).getAllByText(code)).toHaveLength(2)
  })

  it("offers to add an institution in the asset cell of a row that has none", async () => {
    renderPage()
    await screen.findByLabelText(SAVINGS_BALANCE)
    expect(
      within(screen.getByRole("rowheader", { name: /Example fund/ })).getByRole(
        "button",
        { name: "Add an institution to Example fund" },
      ),
    ).toHaveTextContent("Add an institution")
    expect(screen.getAllByText("Add an institution")).toHaveLength(1)
  })

  describe("adding an institution from a row", () => {
    const fundAsset = makeAsset({
      id: "a2",
      code: "FUNDX",
      name: "Example fund",
      assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
      market: { code: "PRIVATE", name: "Private", currency: USD },
      takesInstitution: true,
    })
    const openEditor = async (): Promise<void> => {
      renderPage()
      await userEvent.click(
        await screen.findByRole("button", {
          name: "Add an institution to Example fund",
        }),
      )
    }

    it("opens the asset's editor", async () => {
      replies["GET /api/assets/a2"] = { body: { data: fundAsset } }
      await openEditor()
      expect(await screen.findByRole("dialog")).toHaveTextContent(
        "editing Example fund",
      )
    })

    it("reads the list again once the editor saves", async () => {
      replies["GET /api/assets/a2"] = { body: { data: fundAsset } }
      replies["PATCH /api/assets/a2"] = { body: { data: fundAsset } }
      await openEditor()
      await screen.findByRole("dialog")
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({
          assets: [
            savings,
            { ...fund, institutionId: "i1", institutionName: "Example Bank" },
            cheque,
          ],
        }),
      }
      await userEvent.click(screen.getByText("save-institution"))
      await waitFor(() =>
        expect(screen.queryByText("Add an institution")).toBeNull(),
      )
      expect(screen.queryByRole("dialog")).toBeNull()
      // The fund has joined its institution's group; the group of none is gone.
      expect(rowOrder()).toEqual(["Everyday savings", "Example fund", "Cheque"])
      expect(
        screen.getByRole("button", { name: /^Example Bank/ }),
      ).toHaveTextContent("3 assets")
      expect(
        screen.queryByRole("button", { name: /^No institution/ }),
      ).toBeNull()
    })

    it("says so when the asset cannot be read, and opens nothing", async () => {
      replies["GET /api/assets/a2"] = { status: 500, body: {} }
      await openEditor()
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Could not open Example fund to edit: Failed to read the asset",
      )
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })

  describe("retirement funds", () => {
    const pension = makeAssetValuation({
      portfolioIds: own,
      assetId: "a5",
      code: "PENSION",
      name: "Pension",
      category: "POLICY",
    })
    const cpf = makeAssetValuation({
      portfolioIds: own,
      assetId: "a6",
      code: "CPF",
      name: "Provident",
      category: "POLICY",
      entry: "EDIT",
    })
    const cpfAsset = makeAsset({ id: "a6", code: "CPF", name: "Provident" })
    const SET_CPF = "Set balance for Provident"
    beforeEach(() => {
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({ assets: [pension, cpf] }),
      }
      replies["GET /api/assets/a5/positions?date=today"] = positionsOf(500)
      replies["GET /api/assets/a6/positions?date=today"] = positionsOf(900)
      replies["GET /api/assets/a6"] = { body: { data: cpfAsset } }
    })

    it("saves a retirement fund's new balance as an account's, and confirms it", async () => {
      renderPage()
      await retype(
        await screen.findByLabelText("New balance for Pension in Core"),
        "650",
      )
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a5"] }]),
      )
      const trns = bodiesOf("POST", "/api/trns") as {
        portfolioId: string
        data: { assetId: string; cashAssetId: string; quantity: number }[]
      }[]
      expect(trns).toHaveLength(1)
      expect(trns[0].portfolioId).toBe("pf-core")
      expect(trns[0].data).toEqual([
        expect.objectContaining({
          assetId: "a5",
          cashAssetId: "a5",
          quantity: 150,
        }),
      ])
    })

    it("offers Set balance and no input on a bucketed fund, and opens the balance dialog on it", async () => {
      renderPage()
      const action = await screen.findByRole("button", { name: SET_CPF })
      expect(action).toHaveTextContent("Set balance")
      expect(
        screen.queryByLabelText("New balance for Provident in Core"),
      ).toBeNull()
      // Its current balance still shows, by the portfolio that holds it.
      expect(await screen.findByText("SGD 900.00")).toBeInTheDocument()

      await userEvent.click(action)

      expect(await screen.findByRole("dialog")).toHaveTextContent(
        "setting Provident",
      )
    })

    it("confirms a bucketed fund and reads it again once its balance is set", async () => {
      renderPage()
      await userEvent.click(
        await screen.findByRole("button", { name: SET_CPF }),
      )
      await screen.findByRole("dialog")
      const positionReads = callsOf(
        "GET",
        "/api/assets/a6/positions?date=today",
      )
      replies["GET /api/assets/a6/positions?date=today"] = positionsOf(1200)
      replies["POST /api/assets/valuations/confirm"] = {
        body: makeAssetValuationsResponse({
          dueCount: 1,
          assets: [pension, { ...cpf, valuedAt: "2026-12-17", due: false }],
        }),
      }
      replies["GET /api/assets/valuations"] =
        replies["POST /api/assets/valuations/confirm"]

      await userEvent.click(screen.getByText("set-buckets"))

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a6"] }]),
      )
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(await screen.findByText("SGD 1,200.00")).toBeInTheDocument()
      expect(
        callsOf("GET", "/api/assets/a6/positions?date=today"),
      ).toBeGreaterThan(positionReads)
      expect(bodiesOf("POST", "/api/trns")).toEqual([])
    })

    it("confirms nothing when the balance dialog is closed unsaved", async () => {
      renderPage()
      await userEvent.click(
        await screen.findByRole("button", { name: SET_CPF }),
      )
      await userEvent.click(await screen.findByText("cancel-buckets"))

      expect(screen.queryByRole("dialog")).toBeNull()
      expect(callsOf("POST", CONFIRM)).toBe(0)
    })
  })

  it("shows how many are due and the window svc-data applied", async () => {
    renderPage()
    expect(await screen.findByText("2 due")).toBeInTheDocument()
    expect(
      screen.getByText(/A value is due a fresh look after 30 days\./),
    ).toBeInTheDocument()
  })

  it("says a row is marked as checked by entering its value", async () => {
    renderPage()
    await screen.findByLabelText(SAVINGS_BALANCE)
    expect(
      screen.getByText(/Enter the value of each row you have checked/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/No change/)).toBeNull()
    expect(screen.queryByRole("columnheader", { name: "Checked" })).toBeNull()
  })

  it("shows when each asset was last valued and marks the ones that are due", async () => {
    renderPage()
    const savingsRow = await screen.findByRole("row", {
      name: /Everyday savings.*Core/,
    })
    expect(savingsRow).toHaveTextContent(formatDate("2026-11-01"))
    expect(within(savingsRow).getByText("Due")).toBeInTheDocument()
    const chequeRow = screen.getByRole("row", { name: /Cheque/ })
    expect(chequeRow).toHaveTextContent(formatDate("2026-12-10"))
    expect(within(chequeRow).queryByText("Due")).not.toBeInTheDocument()
    const fundRow = screen.getByRole("row", { name: /Example fund/ })
    expect(fundRow).toHaveTextContent("never")
    expect(within(fundRow).getByText("Due")).toBeInTheDocument()
  })

  it("shows an account's balance per portfolio", async () => {
    renderPage()
    const savingsRow = await screen.findByRole("row", {
      name: /Everyday savings.*Core/,
    })
    expect(savingsRow).toHaveTextContent("SGD 100.00")
  })

  it("starts a fund's price empty, with its last price as the placeholder and no caption", async () => {
    renderPage()
    const price = await screen.findByLabelText(FUND_PRICE)
    await priceLoaded()
    expect(price).toHaveValue("")
    const fundRow = screen.getByRole("row", { name: /Example fund/ })
    expect(fundRow).not.toHaveTextContent(/Price 1\.5/)
    expect(fundRow).not.toHaveTextContent(formatDate("2026-11-20"))
    expect(price).not.toHaveAttribute("title")
  })

  it("does not take an untouched fund for a change, nor one typed into and cleared", async () => {
    renderPage()
    const price = await screen.findByLabelText(FUND_PRICE)
    await priceLoaded()
    expect(saveButton()).toBeDisabled()
    await userEvent.type(price, "1.75")
    expect(saveButton()).toBeEnabled()
    await userEvent.clear(price)
    expect(saveButton()).toBeDisabled()
  })

  it("sends nothing for an untouched fund when another row is saved", async () => {
    renderPage()
    await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
    await priceLoaded()
    await userEvent.click(saveButton())
    await waitFor(() =>
      expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
    )
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([])
  })

  it("names each input for what it takes, with its currency set inside the field", async () => {
    renderPage()
    const balance = await screen.findByLabelText(
      "New balance for Everyday savings in Core",
    )
    const price = screen.getByLabelText("New price for Example fund")
    expect(balance.parentElement).toHaveTextContent("SGD")
    expect(price.parentElement).toHaveTextContent("USD")
    for (const input of [balance, price]) {
      expect(input).toHaveClass("text-right", "tabular-nums")
    }
  })

  describe("a fund's price history", () => {
    const HISTORY = "Price history for Example fund"
    const { from, to } = priceHistoryRange(todayIso())
    const historyUrl = `GET /api/prices/history/a2?from=${from}&to=${to}`
    const openHistory = async (): Promise<HTMLElement> => {
      renderPage()
      await userEvent.click(
        await screen.findByRole("button", { name: HISTORY }),
      )
      return screen.findByRole("dialog", { name: /Price history/ })
    }

    it("is offered on a fund and not on a bank account", async () => {
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(
        screen.getAllByRole("button", { name: /^Price history/ }),
      ).toHaveLength(1)
    })

    it("lists the stored prices newest first, in the fund's currency", async () => {
      replies[historyUrl] = {
        body: makePriceHistoryResponse([
          makePricePoint({ priceDate: "2026-09-30", close: 1.25 }),
          makePricePoint({ priceDate: "2026-11-20", close: 1.5 }),
          makePricePoint({ priceDate: "2026-10-31", close: 1.4 }),
        ]),
      }
      const dialog = await openHistory()
      expect(dialog).toHaveTextContent("Example fund")
      expect(dialog).toHaveTextContent("USD")
      const rows = await within(dialog).findAllByRole("listitem")
      expect(rows.map((r) => r.textContent)).toEqual([
        `${formatDate("2026-11-20")}1.5`,
        `${formatDate("2026-10-31")}1.4`,
        `${formatDate("2026-09-30")}1.25`,
      ])
      expect(within(dialog).queryByText(/Showing the latest/)).toBeNull()
    })

    it("shows the latest 24 and says so when there are more", async () => {
      replies[historyUrl] = {
        body: makePriceHistoryResponse(
          Array.from({ length: 30 }, (_, i) =>
            makePricePoint({
              priceDate: `2025-01-${String(i + 1).padStart(2, "0")}`,
            }),
          ),
        ),
      }
      const dialog = await openHistory()
      expect(await within(dialog).findAllByRole("listitem")).toHaveLength(24)
      expect(
        within(dialog).getByText("Showing the latest 24 of 30 prices."),
      ).toBeInTheDocument()
    })

    it("says when no price has been recorded", async () => {
      replies[historyUrl] = { body: makePriceHistoryResponse([]) }
      const dialog = await openHistory()
      expect(
        await within(dialog).findByText("No prices recorded yet"),
      ).toBeInTheDocument()
    })

    it("says when the history could not be loaded", async () => {
      replies[historyUrl] = { status: 500, body: { message: "boom" } }
      const dialog = await openHistory()
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Could not load the price history",
      )
    })

    it("closes back to the page with nothing changed", async () => {
      replies[historyUrl] = { body: makePriceHistoryResponse() }
      const dialog = await openHistory()
      await within(dialog).findAllByRole("listitem")
      await userEvent.keyboard("{Escape}")
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(saveButton()).toBeDisabled()
    })
  })

  it("shows where a fund is held, at the value svc-position sent, and its currency by the price", async () => {
    renderPage()
    const fundRow = await screen.findByRole("row", {
      name: /Example fund.*Core/,
    })
    expect(fundRow).toHaveTextContent("USD 1,234.50")
    expect(fundRow).not.toHaveTextContent("1,200")
    const price = screen.getByLabelText("New price for Example fund")
    expect(price.closest("td")).toHaveTextContent("USD")
  })

  it("lists each portfolio that holds a fund, under one price", async () => {
    replies["GET /api/assets/a2/positions?date=today"] = {
      body: makeAssetPositionsResponse([
        fundHolding(kids, 10, 55.25),
        fundHolding(core, 800, 1234.5),
      ]),
    }
    renderPage()
    expect(
      await screen.findByRole("row", { name: /Example fund.*Core/ }),
    ).toHaveTextContent("USD 1,234.50")
    expect(screen.getByRole("row", { name: "Kids USD 55.25" })).toBeVisible()
    expect(rowOrder()).toEqual(["Everyday savings", "Cheque", "Example fund"])
    expect(screen.getAllByLabelText(/^New price for/)).toHaveLength(1)
  })

  it("shows a fund's portfolio without a value when svc-position sent none", async () => {
    replies["GET /api/assets/a2/positions?date=today"] = positionsOf(800)
    renderPage()
    const fundRow = await screen.findByRole("row", {
      name: /Example fund.*Core/,
    })
    expect(fundRow).not.toHaveTextContent("800")
    expect(fundRow).not.toHaveTextContent("1,200")
  })

  it("says a fund is held nowhere, and still takes its price", async () => {
    replies["GET /api/assets/a2/positions?date=today"] = {
      body: makeAssetPositionsResponse([]),
    }
    renderPage()
    const fundRow = await screen.findByRole("row", {
      name: /Example fund.*Not held in any portfolio/,
    })
    expect(
      within(fundRow).getByLabelText("New price for Example fund"),
    ).toBeEnabled()
  })

  it("starts a balance empty, with the current balance as its placeholder", async () => {
    renderPage()
    const input = await screen.findByLabelText(SAVINGS_BALANCE)
    expect(input).toHaveValue("")
    expect(input).toHaveAttribute("placeholder", "100.00")
  })

  it("offers Save only while a row holds a value", async () => {
    renderPage()
    const input = await screen.findByLabelText(SAVINGS_BALANCE)
    await priceLoaded()
    expect(saveButton()).toBeDisabled()
    await userEvent.type(input, "150")
    expect(saveButton()).toBeEnabled()
    await userEvent.clear(input)
    expect(saveButton()).toBeDisabled()
    // The same figure is still a value: the row was checked.
    await userEvent.type(input, "100")
    expect(saveButton()).toBeEnabled()
  })

  it("confirms a balance entered unchanged, and writes nothing for it", async () => {
    renderPage()
    await userEvent.type(await screen.findByLabelText(SAVINGS_BALANCE), "100")
    await userEvent.click(saveButton())

    await waitFor(() =>
      expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
    )
    expect(bodiesOf("POST", "/api/trns")).toEqual([])
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([])
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved. 1 asset marked as checked.",
    )
  })

  it("confirms a price entered unchanged, and writes nothing for it", async () => {
    renderPage()
    const price = await screen.findByLabelText(FUND_PRICE)
    await priceLoaded()
    await userEvent.type(price, "1.5")
    await userEvent.click(saveButton())

    await waitFor(() =>
      expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a2"] }]),
    )
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([])
    expect(bodiesOf("POST", "/api/trns")).toEqual([])
  })

  it("saves one changed balance and confirms that account alone", async () => {
    renderPage()
    await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
    await userEvent.click(saveButton())

    await waitFor(() =>
      expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
    )
    const trns = bodiesOf("POST", "/api/trns") as {
      portfolioId: string
      data: { assetId: string }[]
    }[]
    expect(trns).toHaveLength(1)
    expect(trns[0].portfolioId).toBe("pf-core")
    expect(trns[0].data.map((d) => d.assetId)).toEqual(["a1"])
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([])
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved. 1 asset marked as checked.",
    )
  })

  it("confirms an unchanged row along with a changed one, with one write", async () => {
    renderPage()
    await userEvent.type(await screen.findByLabelText(SAVINGS_BALANCE), "150")
    await priceLoaded()
    await userEvent.type(screen.getByLabelText(FUND_PRICE), "1.5")
    await userEvent.click(saveButton())

    await waitFor(() =>
      expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1", "a2"] }]),
    )
    expect(bodiesOf("POST", "/api/trns")).toHaveLength(1)
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([])
  })

  it("never confirms a row left empty", async () => {
    renderPage()
    await userEvent.type(
      await screen.findByLabelText("New balance for Cheque in Core"),
      "40",
    )
    await userEvent.click(saveButton())

    await waitFor(() => expect(bodiesOf("POST", CONFIRM)).toHaveLength(1))
    const [{ assetIds }] = bodiesOf("POST", CONFIRM) as [{ assetIds: string[] }]
    expect(assetIds).toEqual(["a3"])
    expect(assetIds).not.toContain("a1")
    expect(assetIds).not.toContain("a2")
  })

  it("empties the inputs after a clean save, so nothing is entered twice", async () => {
    renderPage()
    await userEvent.type(await screen.findByLabelText(SAVINGS_BALANCE), "150")
    await userEvent.click(saveButton())
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.")
    await waitFor(() =>
      expect(screen.getByLabelText(SAVINGS_BALANCE)).toHaveValue(""),
    )
    expect(saveButton()).toBeDisabled()
  })

  it("writes a new fund price dated today, then confirms the fund alone", async () => {
    renderPage()
    await retype(
      await screen.findByLabelText("New price for Example fund"),
      "1.75",
    )
    await userEvent.click(saveButton())

    await waitFor(() =>
      expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a2"] }]),
    )
    expect(bodiesOf("POST", "/api/prices/write")).toEqual([
      { assetId: "a2", date: todayIso(), closePrice: 1.75 },
    ])
    expect(bodiesOf("POST", "/api/trns")).toEqual([])
  })

  it("shows a failed balance, leaves that account unconfirmed and saves the rest", async () => {
    replies["POST /api/trns"] = {
      status: 500,
      body: { message: "Ledger is closed" },
    }
    renderPage()
    await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
    await retype(screen.getByLabelText("New price for Example fund"), "1.75")
    await userEvent.click(saveButton())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent(
      "Failed to set balances in Core: Ledger is closed",
    )
    expect(alert).toHaveTextContent("1 other asset marked as checked")
    expect(bodiesOf("POST", "/api/prices/write")).toHaveLength(1)
    expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a2"] }])
    // What was typed is still there to retry.
    expect(screen.getByLabelText(SAVINGS_BALANCE)).toHaveValue("150")
  })

  it("reads the list again after a save, so a row just valued takes its new place", async () => {
    renderPage()
    await retype(await screen.findByLabelText(SAVINGS_BALANCE), "150")
    expect(callsOf("GET", "/api/assets/valuations")).toBe(1)
    replies["GET /api/assets/valuations"] = { body: allChecked }
    await userEvent.click(saveButton())

    await waitFor(() =>
      expect(rowOrder()).toEqual([
        "Cheque",
        "Everyday savings",
        "Example fund",
      ]),
    )
    expect(callsOf("GET", "/api/assets/valuations")).toBe(2)
    expect(
      screen.getByRole("row", { name: /Everyday savings/ }),
    ).toHaveTextContent(formatDate("2026-12-17"))
    expect(screen.getByText("Up to date")).toBeInTheDocument()
  })

  it("holds Save and every input while a save is running", async () => {
    let release: (value: unknown) => void = () => {}
    renderPage()
    const cheque = await screen.findByLabelText(
      "New balance for Cheque in Core",
    )
    await userEvent.type(cheque, "40")
    const routed = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url === CONFIRM
        ? new Promise((resolve) => {
            release = resolve
          })
        : routed(url, init),
    )
    await waitFor(() => expect(saveButton()).toBeEnabled())
    await userEvent.click(saveButton())
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled(),
    )
    expect(screen.getByLabelText(SAVINGS_BALANCE)).toBeDisabled()
    expect(screen.getByLabelText(FUND_PRICE)).toBeDisabled()
    release({ ok: true, status: 200, json: () => Promise.resolve(allChecked) })
    await waitFor(() =>
      expect(screen.getByLabelText(SAVINGS_BALANCE)).toBeEnabled(),
    )
  })

  it("offers no Save when the current balances could not be loaded", async () => {
    replies["GET /api/assets/a1/positions?date=today"] = {
      status: 500,
      body: {},
    }
    renderPage()
    expect(
      await screen.findAllByText("Could not load the current balance"),
    ).toHaveLength(2)
    await priceLoaded()
    await userEvent.type(screen.getByLabelText(FUND_PRICE), "1.75")
    expect(saveButton()).toBeDisabled()
  })

  it("treats a fund's failed holdings as it does an account's", async () => {
    replies["GET /api/assets/a2/positions?date=today"] = {
      status: 500,
      body: {},
    }
    renderPage()
    expect(await screen.findByText(HELD_FAILED)).toBeInTheDocument()
    expect(
      screen.getAllByText("Could not load the current balance"),
    ).toHaveLength(2)
    await priceLoaded()
    await userEvent.type(screen.getByLabelText(FUND_PRICE), "1.75")
    expect(saveButton()).toBeDisabled()
  })

  it("says the list could not be loaded, not that there is nothing to value", async () => {
    replies["GET /api/assets/valuations"] = {
      status: 503,
      body: { message: "svc-data is down" },
    }
    renderPage()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "svc-data is down",
    )
    expect(screen.queryByText(/Nothing to value/)).toBeNull()
  })

  it("points to Custom Assets when nothing is listed, without claiming the user has no accounts", async () => {
    replies["GET /api/assets/valuations"] = {
      body: makeAssetValuationsResponse({ dueCount: 0, assets: [] }),
    }
    renderPage()
    expect(await screen.findByText("Nothing to value here")).toBeInTheDocument()
    // Every account may be inactive: say how to bring one back.
    expect(
      screen.getByText(/edit one marked Inactive to bring it back/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Go to Custom Assets" }),
    ).toHaveAttribute("href", "/accounts")
  })

  describe("portfolios shared with the user", () => {
    it("shows an account's balance in its own portfolio only, and writes only there", async () => {
      replies["GET /api/assets/a1/positions?date=today"] = {
        body: makeAssetPositionsResponse([
          makeAssetPosition({ portfolio: managed, balance: 250 }),
          makeAssetPosition({ portfolio: core, balance: 100 }),
        ]),
      }
      renderPage()
      await userEvent.type(await screen.findByLabelText(SAVINGS_BALANCE), "150")
      expect(
        screen.queryByLabelText("New balance for Everyday savings in Managed"),
      ).toBeNull()
      expect(screen.queryByText("Managed")).toBeNull()
      expect(rowOrder()).toEqual(["Everyday savings", "Cheque", "Example fund"])
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
      )
      const trns = bodiesOf("POST", "/api/trns") as { portfolioId: string }[]
      expect(trns.map((t) => t.portfolioId)).toEqual(["pf-core"])
    })

    it("shows a fund's holding in its own portfolio only, its lead cells spanning that one row", async () => {
      replies["GET /api/assets/a2/positions?date=today"] = {
        body: makeAssetPositionsResponse([
          fundHolding(managed, 5, 99.5),
          fundHolding(core, 800, 1234.5),
        ]),
      }
      renderPage()
      const fundRow = await screen.findByRole("row", {
        name: /Example fund.*Core/,
      })
      expect(fundRow).toHaveTextContent("USD 1,234.50")
      expect(screen.queryByText("Managed")).toBeNull()
      expect(screen.queryByText("USD 99.50")).toBeNull()
      expect(fundRow.querySelector("th")).toHaveAttribute("rowspan", "1")
    })

    it("says an asset is held nowhere when only a shared portfolio holds it", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = {
        body: makeAssetPositionsResponse([
          makeAssetPosition({ portfolio: managed, balance: 0 }),
        ]),
      }
      renderPage()
      expect(
        await screen.findByRole("row", {
          name: /Cheque.*Not held in any portfolio/,
        }),
      ).toBeVisible()
    })

    it("does not count a shared portfolio's zero balance as hidden", async () => {
      replies["GET /api/assets/a1/positions?date=today"] = {
        body: makeAssetPositionsResponse([
          makeAssetPosition({ portfolio: managed, balance: 0 }),
          makeAssetPosition({ portfolio: core, balance: 100 }),
        ]),
      }
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      expect(screen.queryByText(/zero balances? (is|are) hidden/)).toBeNull()
    })
  })

  describe("hiding zero balances", () => {
    const HIDE = "Hide zero balances"
    const HIDDEN_LINE = /zero balances? (is|are) hidden/

    it("hides a zero-balance account by default and says how many are hidden", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByRole("row", { name: /Everyday savings.*Core/ })
      expect(screen.getByRole("checkbox", { name: HIDE })).toBeChecked()
      expect(screen.queryByRole("row", { name: /Cheque/ })).toBeNull()
      expect(screen.getByRole("row", { name: /Example fund/ })).toBeVisible()
      expect(screen.getByText("1 zero balance is hidden")).toBeInTheDocument()
    })

    describe("an account held in several portfolios", () => {
      const KIDS_BALANCE = "New balance for Everyday savings in Kids"
      const savingsHeaders = (): HTMLElement[] =>
        screen
          .getAllByRole("rowheader")
          .filter((cell) => cell.textContent?.startsWith("Everyday savings"))

      beforeEach(() => {
        replies["GET /api/assets/a1/positions?date=today"] = {
          body: makeAssetPositionsResponse([
            makeAssetPosition({ portfolio: core, balance: 100 }),
            makeAssetPosition({ portfolio: kids, balance: 0 }),
            makeAssetPosition({ portfolio: spare, balance: 0 }),
          ]),
        }
      })

      it("shows only its rows with a balance, and counts the hidden rows", async () => {
        renderPage()
        await screen.findByLabelText(SAVINGS_BALANCE)
        expect(screen.queryByLabelText(KIDS_BALANCE)).toBeNull()
        expect(savingsHeaders()).toHaveLength(1)
        expect(
          screen.getByText("2 zero balances are hidden"),
        ).toBeInTheDocument()
        expect(rowOrder()).toEqual([
          "Everyday savings",
          "Cheque",
          "Example fund",
        ])
      })

      it("shows every row once unticked, each with its own lead cells", async () => {
        renderPage()
        await screen.findByText(HIDDEN_LINE)
        await userEvent.click(screen.getByRole("checkbox", { name: HIDE }))
        expect(screen.getByLabelText(KIDS_BALANCE)).toBeVisible()
        expect(savingsHeaders()).toHaveLength(3)
        expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
        // No cell spans a row that is not there, and no row lacks its asset.
        for (const header of savingsHeaders()) {
          expect(header).not.toHaveAttribute("rowspan")
        }
      })

      it("does not count a value typed into a row that was then hidden", async () => {
        renderPage()
        const hide = await screen.findByRole("checkbox", { name: HIDE })
        await screen.findByText(HIDDEN_LINE)
        await priceLoaded()
        await userEvent.click(hide)
        await userEvent.type(screen.getByLabelText(KIDS_BALANCE), "5")
        expect(saveButton()).toBeEnabled()
        await userEvent.click(hide)
        expect(saveButton()).toBeDisabled()
      })

      it("writes nothing for a hidden row when its account is saved", async () => {
        renderPage()
        const hide = await screen.findByRole("checkbox", { name: HIDE })
        await screen.findByText(HIDDEN_LINE)
        await userEvent.click(hide)
        await userEvent.type(screen.getByLabelText(KIDS_BALANCE), "5")
        await userEvent.click(hide)
        await userEvent.type(screen.getByLabelText(SAVINGS_BALANCE), "150")
        await userEvent.click(saveButton())

        await waitFor(() =>
          expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
        )
        const trns = bodiesOf("POST", "/api/trns") as { portfolioId: string }[]
        expect(trns.map((t) => t.portfolioId)).toEqual(["pf-core"])
      })
    })

    it("spans a fund's lead cells over exactly the rows that hold it", async () => {
      replies["GET /api/assets/a2/positions?date=today"] = {
        body: makeAssetPositionsResponse([
          fundHolding(kids, 0, 0),
          fundHolding(core, 800, 1234.5),
        ]),
      }
      renderPage()
      const header = (
        await screen.findByRole("row", { name: /Example fund.*Core/ })
      ).querySelector("th") as HTMLElement
      expect(header).toHaveAttribute("rowspan", "2")
      // A fund's row is never hidden, units or not.
      expect(screen.getByRole("row", { name: /^Kids/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("uses the plural for more than one hidden account", async () => {
      replies["GET /api/assets/a1/positions?date=today"] = positionsOf(0)
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      expect(
        await screen.findByText("2 zero balances are hidden"),
      ).toBeInTheDocument()
    })

    it("shows no hidden line when no account has a zero balance", async () => {
      renderPage()
      await screen.findByRole("row", { name: /Cheque.*Core/ })
      expect(screen.getByRole("checkbox", { name: HIDE })).toBeChecked()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("shows the account and drops the line once unchecked", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText(HIDDEN_LINE)
      await userEvent.click(screen.getByRole("checkbox", { name: HIDE }))
      expect(screen.getByRole("checkbox", { name: HIDE })).not.toBeChecked()
      expect(screen.getByRole("row", { name: /Cheque.*Core/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("toggles from the label as well, once per click", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText(HIDDEN_LINE)
      await userEvent.click(screen.getByText(HIDE))
      expect(screen.getByRole("checkbox", { name: HIDE })).not.toBeChecked()
    })

    it("leaves the rows that are not hidden in svc-data's order", async () => {
      replies["GET /api/assets/a1/positions?date=today"] = positionsOf(0)
      renderPage()
      await screen.findByText(HIDDEN_LINE)
      expect(rowOrder()).toEqual(["Example fund", "Cheque"])
      await userEvent.click(screen.getByRole("checkbox", { name: HIDE }))
      expect(rowOrder()).toEqual(["Everyday savings", "Cheque", "Example fund"])
    })

    it("does not claim there is nothing to value when every account is hidden", async () => {
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({ assets: [savings] }),
      }
      replies["GET /api/assets/a1/positions?date=today"] = positionsOf(0)
      renderPage()
      expect(
        await screen.findByText("1 zero balance is hidden"),
      ).toBeInTheDocument()
      expect(screen.queryByRole("rowheader")).toBeNull()
      expect(screen.queryByText(/Nothing to value/)).toBeNull()
      expect(screen.getByRole("checkbox", { name: HIDE })).toBeChecked()
    })

    it("leaves a hidden account out of Save: no balance write and no confirm", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = positionsOf(0)
      renderPage()
      // An edit made while the account was on show does not outlive hiding it.
      const hide = await screen.findByRole("checkbox", { name: HIDE })
      await screen.findByText(HIDDEN_LINE)
      await userEvent.click(hide)
      await retype(screen.getByLabelText("New balance for Cheque in Core"), "5")
      await userEvent.click(hide)
      await retype(screen.getByLabelText(SAVINGS_BALANCE), "150")
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
      )
      const trns = bodiesOf("POST", "/api/trns") as {
        data: { assetId: string }[]
      }[]
      expect(trns.flatMap((t) => t.data.map((d) => d.assetId))).toEqual(["a1"])
    })

    it("keeps a row on show when the user types zero into it", async () => {
      renderPage()
      const input = await screen.findByLabelText(
        "New balance for Cheque in Core",
      )
      await retype(input, "0")
      expect(screen.getByRole("row", { name: /Cheque.*Core/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("does not hide an account whose balance failed to load", async () => {
      replies["GET /api/assets/a3/positions?date=today"] = {
        status: 500,
        body: {},
      }
      renderPage()
      expect(
        await screen.findAllByText("Could not load the current balance"),
      ).toHaveLength(2)
      expect(screen.getByRole("row", { name: /Cheque/ })).toBeVisible()
      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })
  })

  describe("moving an asset to another institution", () => {
    const term = makeAssetValuation({
      portfolioIds: own,
      assetId: "a4",
      code: "TERM",
      name: "Term deposit",
      institutionId: "i2",
      institutionName: "Other Bank",
      valuedAt: "2026-12-12",
      due: false,
    })
    const ASSET_URL = "/api/assets/a1"
    const VALUATIONS = "/api/assets/valuations"
    const listWith = (assets: (typeof savings)[]): void => {
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({ assets }),
      }
    }
    /** What svc-data lists once the savings account names [institution]. */
    const savingsMovedTo = (
      institutionId?: string,
      institutionName?: string,
    ): void =>
      listWith([
        fund,
        cheque,
        term,
        { ...savings, institutionId, institutionName },
      ])
    const group = (name: string): HTMLElement =>
      screen.getByRole("button", { name: new RegExp(`^${name}`) })
    /** The asset names in the group headed [name], top to bottom. */
    const assetsIn = (name: string): string[] =>
      within(group(name).closest("tbody") as HTMLElement)
        .queryAllByRole("rowheader")
        .map((cell) => cell.querySelector(".font-medium")?.textContent ?? "")
    const handle = (name: string): HTMLElement =>
      screen.getAllByRole("button", { name: `Move ${name}` })[0]
    const dataTransfer = (): Record<string, unknown> => {
      const data: Record<string, string> = {}
      return {
        dropEffect: "none",
        effectAllowed: "all",
        types: [],
        setData: (type: string, value: string) => {
          data[type] = value
        },
        getData: (type: string) => data[type] ?? "",
        setDragImage: () => undefined,
      }
    }
    const drag = (asset: string, onto: string): void => {
      const transfer = dataTransfer()
      fireEvent.dragStart(handle(asset), { dataTransfer: transfer })
      fireEvent.dragEnter(group(onto), { dataTransfer: transfer })
      fireEvent.dragOver(group(onto), { dataTransfer: transfer })
      fireEvent.drop(group(onto), { dataTransfer: transfer })
      fireEvent.dragEnd(handle(asset), { dataTransfer: transfer })
    }
    const sent = (institutionId: string): unknown => ({
      market: "PRIVATE",
      code: "SAVINGS",
      name: "Everyday savings",
      category: "ACCOUNT",
      currency: "SGD",
      institutionId,
    })
    const ready = async (): Promise<void> => {
      listWith([...listed, term])
      replies["GET /api/assets/a4/positions?date=today"] = positionsOf(70)
      replies[`PATCH ${ASSET_URL}`] = { body: { data: {} } }
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
      await waitFor(() =>
        expect(callsOf("GET", "/api/institutions?country=SG")).toBe(1),
      )
    }

    it("reads one list for every asset in a country, with that country first", async () => {
      await ready()
      // Savings, cheque and the term deposit are all in Singapore.
      expect(callsOf("GET", "/api/institutions?country=SG")).toBe(1)
    })

    it("gives each asset a handle at the left of its name", async () => {
      await ready()
      const cell = screen.getByRole("rowheader", { name: /Everyday savings/ })
      const move = within(cell).getByRole("button", {
        name: "Move Everyday savings",
      })
      expect(move).toHaveAttribute("draggable", "true")
      expect(cell.firstElementChild).toContainElement(move)
    })

    it("assigns the institution of the group it is dropped on, and reads the list again", async () => {
      await ready()
      const reads = callsOf("GET", VALUATIONS)
      savingsMovedTo("i2", "Other Bank")
      drag("Everyday savings", "Other Bank")

      await waitFor(() =>
        expect(assetsIn("Other Bank")).toEqual([
          "Term deposit",
          "Everyday savings",
        ]),
      )
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([sent("i2")])
      expect(callsOf("GET", VALUATIONS)).toBe(reads + 1)
      expect(assetsIn("Example Bank")).toEqual(["Cheque"])
    })

    it("leaves a drop it does not take to the browser, so text dropped in a field still lands", async () => {
      await ready()
      const taken = fireEvent.drop(group("Other Bank"), {
        dataTransfer: dataTransfer(),
      })
      expect(taken).toBe(true)
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([])
    })

    it("sends nothing when dropped on its own group", async () => {
      await ready()
      drag("Everyday savings", "Example Bank")
      // Dropped on another group after, so a move had its chance to be sent.
      savingsMovedTo("i2", "Other Bank")
      drag("Everyday savings", "Other Bank")
      await waitFor(() => expect(bodiesOf("PATCH", ASSET_URL)).toHaveLength(1))
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([sent("i2")])
    })

    it("opens a Move to menu from the handle by keyboard and assigns the choice", async () => {
      await ready()
      handle("Everyday savings").focus()
      await userEvent.keyboard("{Enter}")
      expect(
        screen.getByRole("menu", { name: "Move Everyday savings" }),
      ).toBeInTheDocument()
      savingsMovedTo("i3", "Third Bank")
      // Move down, Other Bank, then Third Bank.
      await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}")

      // Third Bank had no group on the page; it appears, open, with the asset.
      await waitFor(() =>
        expect(assetsIn("Third Bank")).toEqual(["Everyday savings"]),
      )
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([sent("i3")])
      expect(screen.queryByRole("menu")).toBeNull()
    })

    it("lists the institutions in svc-data's order without the asset's own, then none", async () => {
      await ready()
      await userEvent.click(handle("Everyday savings"))
      expect(
        within(screen.getByRole("menu"))
          .getAllByRole("menuitem")
          .map((i) => i.textContent),
      ).toEqual([
        "Move down",
        "Other Bank · Singapore",
        "Third Bank · Singapore",
        "No institution",
      ])
    })

    it("says the list could not load, not that it is loading, when its read fails", async () => {
      replies["GET /api/institutions"] = { status: 500, body: {} }
      await ready()
      await userEvent.click(handle("Example fund"))
      expect(
        await within(screen.getByRole("menu")).findByText(
          "Could not load institutions",
        ),
      ).toBeInTheDocument()
    })

    it("offers no 'No institution' for an asset that has none", async () => {
      await ready()
      await userEvent.click(handle("Example fund"))
      expect(
        within(screen.getByRole("menu"))
          .getAllByRole("menuitem")
          .map((i) => i.textContent),
      ).toEqual([
        "Other Bank · Singapore",
        "Example Bank · Singapore",
        "Third Bank · Singapore",
      ])
    })

    it("closes the menu on Escape and returns focus to the handle", async () => {
      await ready()
      await userEvent.click(handle("Everyday savings"))
      expect(screen.getByRole("menu")).toBeInTheDocument()
      await userEvent.keyboard("{Escape}")
      expect(screen.queryByRole("menu")).toBeNull()
      expect(handle("Everyday savings")).toHaveFocus()
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([])
    })

    it("clears the institution when dropped on No institution", async () => {
      await ready()
      savingsMovedTo(undefined, undefined)
      drag("Everyday savings", "No institution")
      await waitFor(() =>
        expect(assetsIn("No institution")).toEqual([
          "Example fund",
          "Everyday savings",
        ]),
      )
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([sent("")])
    })

    it("shows the handle busy while it saves, and takes no second move", async () => {
      await ready()
      let land: () => void = () => undefined
      const patch = fetchMock.getMockImplementation()
      fetchMock.mockImplementation((url: string, init?: RequestInit) =>
        init?.method === "PATCH"
          ? new Promise((resolve) => {
              land = () =>
                resolve({
                  ok: true,
                  status: 200,
                  json: () => Promise.resolve({}),
                })
            })
          : patch?.(url, init),
      )
      drag("Everyday savings", "Other Bank")
      await waitFor(() =>
        expect(handle("Everyday savings")).toHaveAttribute("aria-busy", "true"),
      )
      expect(handle("Everyday savings")).toBeDisabled()
      drag("Everyday savings", "No institution")
      expect(bodiesOf("PATCH", ASSET_URL)).toEqual([sent("i2")])
      savingsMovedTo("i2", "Other Bank")
      land()
      await waitFor(() =>
        expect(handle("Everyday savings")).not.toHaveAttribute(
          "aria-busy",
          "true",
        ),
      )
    })

    it("says the move did not happen when it fails, and leaves the asset where it was", async () => {
      await ready()
      replies[`PATCH ${ASSET_URL}`] = {
        status: 500,
        body: { message: "Institution not found" },
      }
      const reads = callsOf("GET", VALUATIONS)
      drag("Everyday savings", "Other Bank")

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /Everyday savings was not moved/,
      )
      expect(assetsIn("Example Bank")).toEqual(["Everyday savings", "Cheque"])
      expect(callsOf("GET", VALUATIONS)).toBe(reads)
      expect(group("Other Bank")).toHaveAttribute("aria-expanded", "false")
    })

    it("keeps a value typed before the move, and saves it", async () => {
      await ready()
      await retype(screen.getByLabelText(SAVINGS_BALANCE), "150")
      savingsMovedTo("i2", "Other Bank")
      drag("Everyday savings", "Other Bank")
      await waitFor(() =>
        expect(assetsIn("Other Bank")).toContain("Everyday savings"),
      )
      expect(screen.getByLabelText(SAVINGS_BALANCE)).toHaveValue("150")
      await userEvent.click(saveButton())
      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a1"] }]),
      )
      expect(callsOf("POST", "/api/trns")).toBe(1)
    })

    it("opens the group it lands in and leaves the others as they were", async () => {
      await ready()
      await userEvent.click(group("No institution"))
      expect(group("Other Bank")).toHaveAttribute("aria-expanded", "false")
      savingsMovedTo("i2", "Other Bank")
      drag("Everyday savings", "Other Bank")

      await waitFor(() =>
        expect(group("Other Bank")).toHaveAttribute("aria-expanded", "true"),
      )
      expect(group("Example Bank")).toHaveAttribute("aria-expanded", "true")
      expect(group("No institution")).toHaveAttribute("aria-expanded", "false")
    })
  })

  it("links each portfolio to its holdings", async () => {
    renderPage()
    const savingsRow = await screen.findByRole("row", {
      name: /Everyday savings.*Core/,
    })
    expect(
      within(savingsRow).getByRole("link", { name: "Core" }),
    ).toHaveAttribute("href", "/holdings/CORE")
    const fundRow = await screen.findByRole("row", {
      name: /Example fund.*Core/,
    })
    expect(within(fundRow).getByRole("link", { name: "Core" })).toHaveAttribute(
      "href",
      "/holdings/CORE",
    )
  })

  describe("ordering an institution's assets", () => {
    const ORDER = "/api/assets/valuations/order"
    const handle = (name: string): HTMLElement =>
      screen.getAllByRole("button", { name: `Move ${name}` })[0]
    const rowOf = (name: string): HTMLElement =>
      screen.getAllByRole("rowheader", { name: new RegExp(name) })[0]
    const ready = async (): Promise<void> => {
      replies[`PUT ${ORDER}`] = {
        body: makeAssetValuationsResponse({ assets: [cheque, fund, savings] }),
      }
      renderPage()
      await screen.findByLabelText(SAVINGS_BALANCE)
    }
    const dataTransfer = (): Record<string, unknown> => {
      const data: Record<string, string> = {}
      return {
        dropEffect: "none",
        effectAllowed: "all",
        types: [],
        setData: (type: string, value: string) => {
          data[type] = value
        },
        getData: (type: string) => data[type] ?? "",
        setDragImage: () => undefined,
      }
    }

    it("stores the order when an asset is dropped on another row of its group, then reads the list again", async () => {
      await ready()
      const reads = callsOf("GET", "/api/assets/valuations")
      replies["GET /api/assets/valuations"] = {
        body: makeAssetValuationsResponse({ assets: [cheque, fund, savings] }),
      }
      const transfer = dataTransfer()
      fireEvent.dragStart(handle("Cheque"), { dataTransfer: transfer })
      fireEvent.dragOver(rowOf("Everyday savings"), { dataTransfer: transfer })
      fireEvent.drop(rowOf("Everyday savings"), { dataTransfer: transfer })
      fireEvent.dragEnd(handle("Cheque"), { dataTransfer: transfer })

      await waitFor(() =>
        expect(bodiesOf("PUT", ORDER)).toEqual([{ assetIds: ["a3", "a1"] }]),
      )
      await waitFor(() =>
        expect(rowOrder()).toEqual([
          "Cheque",
          "Everyday savings",
          "Example fund",
        ]),
      )
      expect(callsOf("GET", "/api/assets/valuations")).toBe(reads + 1)
      expect(callsOf("PATCH", "/api/assets/a3")).toBe(0)
    })

    it("takes the drop anywhere on the row, not only on the asset's name", async () => {
      await ready()
      const transfer = dataTransfer()
      const balance = within(
        rowOf("Everyday savings").closest("tr") as HTMLElement,
      ).getAllByRole("cell")[1]
      fireEvent.dragStart(handle("Cheque"), { dataTransfer: transfer })
      fireEvent.dragOver(balance, { dataTransfer: transfer })
      fireEvent.drop(balance, { dataTransfer: transfer })

      await waitFor(() =>
        expect(bodiesOf("PUT", ORDER)).toEqual([{ assetIds: ["a3", "a1"] }]),
      )
    })

    it("offers Move up on all but the first of a group and stores the order", async () => {
      await ready()
      await userEvent.click(handle("Cheque"))
      const items = within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((i) => i.textContent)
      expect(items.slice(0, 1)).toEqual(["Move up"])
      expect(items).not.toContain("Move down")
      await userEvent.click(screen.getByRole("menuitem", { name: "Move up" }))

      await waitFor(() =>
        expect(bodiesOf("PUT", ORDER)).toEqual([{ assetIds: ["a3", "a1"] }]),
      )
    })

    it("offers no Move up or down on an asset alone in its group", async () => {
      await ready()
      await userEvent.click(handle("Example fund"))
      const items = within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((i) => i.textContent)
      expect(items).not.toContain("Move up")
      expect(items).not.toContain("Move down")
    })

    it("says the order was not stored when it fails, and leaves the rows as they were", async () => {
      await ready()
      replies[`PUT ${ORDER}`] = { status: 500, body: { message: "boom" } }
      await userEvent.click(handle("Everyday savings"))
      await userEvent.click(screen.getByRole("menuitem", { name: "Move down" }))

      expect(
        await screen.findByText(/Everyday savings was not moved/),
      ).toBeInTheDocument()
      expect(rowOrder()).toEqual(["Everyday savings", "Cheque", "Example fund"])
    })
  })

  describe("a fund held in units", () => {
    const UNITS = "New units for Example fund in Core"

    it("takes new units beside the price, and records more units as an Add at the new price", async () => {
      renderPage()
      await priceLoaded()
      const units = screen.getByLabelText(UNITS)
      expect(units).toHaveAttribute("placeholder", "800")
      await retype(units, "850")
      await retype(screen.getByLabelText(FUND_PRICE), "1.75")
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a2"] }]),
      )
      expect(bodiesOf("POST", "/api/trns")).toEqual([
        {
          portfolioId: "pf-core",
          data: [
            expect.objectContaining({
              assetId: "a2",
              trnType: "ADD",
              quantity: 50,
              price: 1.75,
              tradeAmount: 87.5,
              tradeCurrency: "USD",
              status: "SETTLED",
            }),
          ],
        },
      ])
      expect(bodiesOf("POST", "/api/prices/write")).toEqual([
        { assetId: "a2", date: todayIso(), closePrice: 1.75 },
      ])
    })

    it("records fewer units as a Reduce at the stored price when no price is typed", async () => {
      renderPage()
      await priceLoaded()
      await retype(screen.getByLabelText(UNITS), "790")
      expect(
        screen.getByRole("row", { name: /Example fund.*Core/ }),
      ).toHaveTextContent("Reduce")
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a2"] }]),
      )
      expect(bodiesOf("POST", "/api/trns")).toEqual([
        {
          portfolioId: "pf-core",
          data: [
            expect.objectContaining({
              trnType: "REDUCE",
              quantity: 10,
              price: 1.5,
              tradeAmount: 15,
            }),
          ],
        },
      ])
      expect(bodiesOf("POST", "/api/prices/write")).toEqual([])
    })

    it("confirms units entered unchanged, and writes nothing for them", async () => {
      renderPage()
      await priceLoaded()
      await retype(screen.getByLabelText(UNITS), "800")
      await userEvent.click(saveButton())

      await waitFor(() =>
        expect(bodiesOf("POST", CONFIRM)).toEqual([{ assetIds: ["a2"] }]),
      )
      expect(bodiesOf("POST", "/api/trns")).toEqual([])
    })

    it("offers no units for a fund held as one unit, where the price is its value", async () => {
      replies["GET /api/assets/a2/positions?date=today"] = {
        body: makeAssetPositionsResponse([fundHolding(core, 1, 1234.5)]),
      }
      renderPage()
      await priceLoaded()
      expect(screen.queryByLabelText(UNITS)).toBeNull()
    })
  })

  it("shows a spinner while the list loads", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    renderPage()
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
    expect(screen.queryByText(/Nothing to value/)).toBeNull()
  })
})
