import React from "react"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent, { UserEvent } from "@testing-library/user-event"
import { enableFetchMocks, MockResponseInit } from "jest-fetch-mock"
import { SWRConfig } from "swr"
import StatementImport from "../StatementImport"
import { todayIso } from "@utils/formatters"
import type {
  ConfirmedHoldings,
  ReconcilePreview,
  ReconcilePreviewRow,
  ScreenshotProposal,
  ShownHolding,
  ShownHoldings,
} from "types/beancounter"

enableFetchMocks()

// The read endpoint is a paid vision-model call: it is only ever mocked here.
const mockPush = jest.fn()
jest.mock("next/router", () => ({
  useRouter: () => ({ push: mockPush }),
}))

const READ_URL = "/api/agent/screenshot"
const PREVIEW_URL = "/api/brokers/reconcile"
const COMMIT_URL = "/api/brokers/reconcile/commit"
const HELD_SINCE_URL = "/api/brokers/reconcile/held-since"
const LOAD_URL = "/api/corporate-events/load/pf-1/background"
const CSV_MAPPING_URL = "/api/brokers/csv-mapping"
const TRN_IMPORT_URL = "/api/trns/import"

const growth = { id: "pf-1", code: "GROWTH", name: "Growth" }
const income = { id: "pf-2", code: "INCOME", name: "Income" }

const ibkrFirm = {
  id: "gb-ibkr",
  code: "IBKR",
  name: "Interactive Brokers",
  config: { market: "US", currency: "USD" },
}
const schwabFirm = {
  id: "gb-schwab",
  code: "SCHWAB",
  name: "Charles Schwab",
  config: { market: "US" },
}
const ibkr = {
  id: "b-ibkr",
  name: "IBKR Main",
  accountNumber: "U1234482",
  globalBrokerId: "gb-ibkr",
}
/** Not linked to a brokerage firm. */
const schwab = { id: "b-schwab", name: "Schwab Joint", accountNumber: "9911" }

const holdingsProposal: ScreenshotProposal = {
  documentType: "HOLDINGS",
  brokerName: "Interactive Brokers",
  accountNumber: "482",
  asOf: "13 Nov 2026",
  totalShown: 25000.5,
  rows: [
    {
      code: "AAPL",
      name: "Apple",
      quantity: 10,
      price: 150,
      marketValue: 1500,
      costBasis: 1200,
    },
    { code: "MSFT", quantity: 5, price: 400, marketValue: 2000 },
    { code: "VOO", quantity: 3 },
    { code: "TSLA", quantity: 5 },
    // Nothing legible to look up: never sent for preview.
    { name: "Mystery Fund", quantity: 1 },
  ],
}

/** What the fake brokerage account already holds, by code. */
const HELD: Record<string, number> = { VOO: 3, TSLA: 8, NVDA: 7 }

function previewRow(row: ShownHolding): ReconcilePreviewRow {
  if (row.code === "DUAL" && !row.market)
    return {
      code: row.code,
      market: null,
      assetId: null,
      assetName: null,
      shown: row.quantity ?? null,
      held: 0,
      trnType: null,
      quantity: null,
      cost: null,
      status: "NEEDS_MARKET",
      warnings: [],
      marketSource: null,
      listedOn: ["ASX", "US"],
    }
  const market = row.market ?? "US"
  const held = HELD[row.code] ?? 0
  const base = {
    code: row.code,
    market,
    marketSource: row.market
      ? ("SHOWN" as const)
      : row.code in HELD
        ? ("HELD" as const)
        : ("BROKERAGE" as const),
    assetId: `a-${row.code}`,
    assetName: row.code,
    shown: row.quantity ?? null,
    held,
    trnType: null,
    quantity: null,
    cost: null,
    warnings: [],
  }
  if (row.quantity === undefined)
    return { ...base, status: "NEEDS_QUANTITY" as const }
  if (row.code === "NOK")
    return {
      ...base,
      assetId: null,
      assetCode: "NOK",
      assetName: "Nokia Corp ADR",
      trnType: "ADD",
      quantity: row.quantity,
      cost: row.costBasis ?? null,
      status: row.costBasis === undefined ? "NEEDS_COST" : "READY",
    }
  if (row.code === "ZZZ")
    return { ...base, assetId: null, assetName: null, status: "UNRESOLVED" }
  const difference = row.quantity - held
  if (difference === 0) return { ...base, status: "UNCHANGED" }
  if (difference < 0)
    return {
      ...base,
      trnType: "REDUCE",
      quantity: -difference,
      status: "READY",
    }
  // Only these have a usable worth; any other holding with no cost needs one.
  const worth = ["NFLX", "AMD"].includes(row.code) ? row.marketValue : undefined
  const shownCost = row.costBasis ?? worth
  const cost =
    shownCost === undefined ? null : (shownCost * difference) / row.quantity
  return {
    ...base,
    trnType: "ADD",
    quantity: difference,
    cost,
    costEstimated: cost !== null && row.costBasis === undefined,
    status: cost === null ? "NEEDS_COST" : "READY",
    warnings: row.code === "AAPL" ? ["MARKET_VALUE_MISMATCH"] : [],
  }
}

interface Backend {
  portfolios: unknown[]
  /** The brokerage firms offered. */
  firms: unknown[]
  /** What the read endpoint answers. */
  read: MockResponseInit
  brokers: unknown[]
  /** What creating a portfolio answers. */
  created: MockResponseInit
  /** What creating a brokerage account answers. */
  createdAccount: MockResponseInit
  /** What the held-since suggestion answers. */
  heldSince: MockResponseInit
  /** What the commit endpoint answers, one per call; the last one repeats. */
  commits: MockResponseInit[]
  /** What starting the background load of dividends and splits answers. */
  load: MockResponseInit
  /** What the CSV mapping suggestion answers. */
  csvMapping: MockResponseInit
}

let backend: Backend

function json(body: unknown, status = 200): MockResponseInit {
  return { status, body: JSON.stringify(body) }
}

function preview(shown: ShownHoldings): ReconcilePreview {
  const broker = [ibkr, schwab].find((b) => b.id === shown.brokerId) ?? null
  return {
    globalBroker: null,
    broker,
    rows: shown.rows.map(previewRow),
    notShown: broker
      ? [{ assetId: "a-NVDA", code: "NVDA", market: "US", quantity: 7 }]
      : [],
  }
}

/**
 * The held-since answer for the rows a request asks about, picked from the
 * configured answers by asset id ("a-" + code for a listing named by code). An
 * empty configured list, or a failure, is returned as it is.
 */
async function heldSinceAnswer(req: Request): Promise<MockResponseInit> {
  const configured = backend.heldSince
  if (configured.status !== 200) return configured
  const { data } = JSON.parse(String(configured.body)) as {
    data: Array<{ assetId: string | null }>
  }
  if (data.length === 0) return configured
  const { rows } = (await req.json()) as {
    rows: Array<{ assetId?: string; code?: string }>
  }
  return json({
    data: rows.map((row) => {
      const id = row.assetId ?? `a-${row.code}`
      return (
        data.find((answer) => answer.assetId === id) ?? {
          assetId: id,
          heldSince: null,
          before: null,
        }
      )
    }),
  })
}

async function respond(req: Request): Promise<MockResponseInit> {
  const url = req.url
  if (url.includes(HELD_SINCE_URL)) return heldSinceAnswer(req)
  if (url.includes(LOAD_URL)) return backend.load
  if (url.includes(CSV_MAPPING_URL)) return backend.csvMapping
  if (url.includes(TRN_IMPORT_URL)) return json("ok")
  if (url.endsWith("/api/portfolios/pf-1"))
    return json({ data: { ...growth, owner: { id: "owner-1" } } })
  if (url.includes(COMMIT_URL)) {
    const next =
      backend.commits.length > 1 ? backend.commits.shift() : backend.commits[0]
    return next as MockResponseInit
  }
  if (url.includes(PREVIEW_URL)) {
    return json({ data: preview((await req.json()) as ShownHoldings) })
  }
  if (url.includes(READ_URL)) return backend.read
  if (url.includes("/api/assets/search"))
    return json({
      data: [
        {
          symbol: "ZZZB",
          name: "Zed Corp",
          type: "Equity",
          region: "US",
          currency: "USD",
          market: "NYSE",
        },
      ],
    })
  if (url.includes("/api/portfolios"))
    return req.method === "POST"
      ? backend.created
      : json({ data: backend.portfolios })
  if (url.includes("/api/currencies"))
    return json({
      data: [
        { code: "NZD", name: "New Zealand Dollar", symbol: "$" },
        { code: "USD", name: "US Dollar", symbol: "$" },
      ],
    })
  if (url.includes("/api/global-brokers")) return json({ data: backend.firms })
  if (url.includes("/api/brokers"))
    return req.method === "POST"
      ? backend.createdAccount
      : json({ data: backend.brokers })
  if (url.includes("/api/markets"))
    return json({ data: [{ code: "US" }, { code: "NASDAQ" }, { code: "SGX" }] })
  return json({ data: [] })
}

function bodiesSentTo<T>(url: string): T[] {
  return fetchMock.mock.calls
    .filter(([called]) => called === url)
    .map(([, init]) => JSON.parse(init?.body as string) as T)
}

function callsTo(url: string): number {
  return fetchMock.mock.calls.filter(([called]) => called === url).length
}

function renderImport(): void {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StatementImport />
    </SWRConfig>,
  )
}

const screenshot = (): File =>
  new File(["png-bytes"], "holdings.png", { type: "image/png" })

const ACCOUNT_NAMES: Record<string, RegExp> = {
  "b-ibkr": /IBKR Main/,
  "b-schwab": /Schwab Joint/,
}

/** Choose the brokerage firm, then the account at it. */
async function chooseAccount(
  user: UserEvent,
  firmId: string,
  brokerId: string,
): Promise<void> {
  await screen.findByRole("option", { name: "Charles Schwab" })
  await user.selectOptions(screen.getByLabelText("Brokerage"), firmId)
  await screen.findByRole("option", { name: ACCOUNT_NAMES[brokerId] })
  await user.selectOptions(screen.getByLabelText("Brokerage account"), brokerId)
}

/** Choose the IBKR account, the Growth portfolio and a file, then press Continue. */
async function upload(user: UserEvent): Promise<void> {
  const read = screen.getByRole("button", { name: "Continue" })
  await chooseAccount(user, "gb-ibkr", "b-ibkr")
  await screen.findByRole("option", { name: /Growth/ })
  await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-1")
  await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
  await waitFor(() => expect(read).toBeEnabled())
  await user.click(read)
}

/** Upload a holdings screenshot and wait for the confirmation screen. */
async function readHoldings(user: UserEvent): Promise<void> {
  renderImport()
  await upload(user)
  await screen.findByRole("heading", { name: "Confirm what was read" })
}

const recordButton = (): HTMLElement =>
  screen.getByRole("button", { name: /^Record \d+ Changes?$/ })

const rowFor = (code: string): HTMLElement =>
  screen.getByRole("row", { name: new RegExp(`\\b${code}\\b`) })

beforeEach(() => {
  fetchMock.resetMocks()
  backend = {
    portfolios: [growth],
    firms: [ibkrFirm, schwabFirm],
    read: json(holdingsProposal),
    brokers: [ibkr, schwab],
    created: json({
      data: [{ id: "pf-new", code: "IBKR-MAIN", name: "IBKR" }],
    }),
    heldSince: json({
      data: [{ assetId: "a-AAPL", heldSince: "2017-06-30", before: null }],
    }),
    createdAccount: json({
      data: {
        id: "b-new",
        name: "Interactive Brokers",
        accountNumber: "U999",
        globalBrokerId: "gb-ibkr",
        settlementAccounts: [],
      },
    }),
    commits: [json({ data: { trns: [{ id: "t-1" }, { id: "t-2" }] } })],
    load: json({ status: "STARTED", portfolioId: "pf-1", asAt: todayIso() }),
    csvMapping: json({
      data: {
        columns: ["Date", "Type", "Code", "Quantity", "Price", null],
        typeValues: { Bought: "BUY", Sold: "SELL" },
        dateFormat: "DD/MM/YYYY",
        market: "US",
      },
    }),
  }
  fetchMock.mockResponse(respond)
})

describe("<StatementImport /> upload", () => {
  test("reads a screenshot and shows the proposed changes", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    // The image itself is what was sent to the reader.
    const [, readInit] = fetchMock.mock.calls.find(
      ([called]) => called === READ_URL,
    )!
    expect(readInit?.method).toBe("POST")
    const sentFile = (readInit?.body as FormData).get("file") as File
    expect(sentFile.name).toBe("holdings.png")

    const [shown] = bodiesSentTo<ShownHoldings>(PREVIEW_URL)
    expect(shown).toEqual({
      portfolioId: "pf-1",
      brokerId: "b-ibkr",
      brokerName: "Interactive Brokers",
      accountNumber: "482",
      rows: [
        {
          code: "AAPL",
          quantity: 10,
          price: 150,
          marketValue: 1500,
          costBasis: 1200,
        },
        { code: "MSFT", quantity: 5, price: 400, marketValue: 2000 },
        { code: "VOO", quantity: 3 },
        { code: "TSLA", quantity: 5 },
      ],
      recordDate: todayIso(),
    })

    const read = screen.getByRole("region", { name: "Read from the image" })
    expect(within(read).getByText("Interactive Brokers")).toBeInTheDocument()
    expect(within(read).getByText("482")).toBeInTheDocument()
    expect(within(read).getByText("13 Nov 2026")).toBeInTheDocument()
    expect(within(read).getByText("25,000.50")).toBeInTheDocument()

    expect(screen.getByText("IBKR Main (U1234482)")).toBeInTheDocument()

    const aapl = within(rowFor("AAPL"))
    expect(aapl.getByText("+10")).toHaveClass("text-emerald-700")
    // A row with a warning still records, but shows the warning sign; its words are the tooltip.
    expect(aapl.getByTitle(/^Ready to record, but check/)).toContainElement(
      aapl.getByText(/^Ready to record, but check/),
    )
    expect(
      aapl.getAllByText(/does not match the market value shown/).length,
    ).toBeGreaterThan(0)
    expect(within(rowFor("TSLA")).getByText("-3")).toHaveClass("text-red-700")
    const voo = within(rowFor("VOO"))
    expect(voo.getByText("No change")).toBeInTheDocument()
    expect(voo.getByText("Matches what is held")).toBeInTheDocument()
    expect(within(rowFor("MSFT")).getByText("Enter the cost")).toBeVisible()

    expect(screen.getByLabelText("Record date")).toHaveValue(todayIso())
    expect(screen.getByLabelText("Record date")).toHaveAttribute(
      "max",
      todayIso(),
    )
    expect(recordButton()).toHaveTextContent("Record 2 Changes")
    expect(recordButton()).toBeEnabled()
  })

  test("reading shows in a popover, and Cancel stops waiting and keeps the choices", async () => {
    fetchMock.mockResponse((req) =>
      req.url.includes(READ_URL)
        ? new Promise((_resolve, reject) =>
            req.signal.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            ),
          )
        : respond(req),
    )
    const user = userEvent.setup()
    renderImport()
    await upload(user)

    expect(
      await screen.findByRole("heading", { name: "Reading the image" }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Cancel" }))

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Reading the image" }),
      ).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled()
    expect(screen.getByLabelText("Brokerage account")).toHaveValue("b-ibkr")
    expect(callsTo(PREVIEW_URL)).toBe(0)
  })

  test("Cancel while the rows are checked stops the check too", async () => {
    fetchMock.mockResponse((req) =>
      req.url.includes(PREVIEW_URL)
        ? new Promise((_resolve, reject) =>
            req.signal.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            ),
          )
        : respond(req),
    )
    const user = userEvent.setup()
    renderImport()
    await upload(user)

    await waitFor(() => expect(callsTo(PREVIEW_URL)).toBe(1))
    await user.click(screen.getByRole("button", { name: "Cancel" }))

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Reading the image" }),
      ).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Confirm what was read" }),
    ).not.toBeInTheDocument()
  })

  test("a transactions screenshot records nothing and says why", async () => {
    backend.read = json({
      documentType: "TRANSACTIONS",
      rows: [{ code: "AAPL", type: "Bought", quantity: 1 }],
    })
    const user = userEvent.setup()
    renderImport()
    await upload(user)

    expect(
      await screen.findByText(/Transaction images\s+are not supported yet/),
    ).toBeInTheDocument()
    expect(screen.getByText(/image of your holdings/)).toBeInTheDocument()
    expect(callsTo(PREVIEW_URL)).toBe(0)
    expect(callsTo(COMMIT_URL)).toBe(0)

    await user.click(
      screen.getByRole("button", { name: "Choose Another File" }),
    )
    expect(
      screen.queryByText(/Transaction images\s+are not supported yet/),
    ).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
  })

  test.each([
    [413, "The image is larger than 8 MB", /larger than 8 MB/],
    [415, "Upload a PNG, JPEG, WebP or GIF image", /PNG, JPEG, WebP or GIF/],
    [
      422,
      "The image shows no brokerage holdings",
      /could not read that image: The image shows no brokerage holdings/,
    ],
    [
      502,
      "The image reader is unavailable",
      /image reader is unavailable right now/,
    ],
    [400, "The file is empty", /file is empty/],
    [403, "Forbidden", /cannot import from an image\. Ask the administrator/],
    [
      429,
      "You have used this week's AI questions. Each one frees up seven days after it was asked.",
      /You have used this week's AI questions/,
    ],
  ])(
    "a %i refusal from the reader is shown in plain words",
    async (status, message, shown) => {
      backend.read = json({ error: message, message, code: "X" }, status)
      const user = userEvent.setup()
      renderImport()
      await upload(user)

      expect(await screen.findByRole("alert")).toHaveTextContent(shown)
      expect(
        screen.queryByRole("heading", { name: "Confirm what was read" }),
      ).not.toBeInTheDocument()
      expect(callsTo(PREVIEW_URL)).toBe(0)
    },
  )

  test.each([
    [
      403,
      "email-unverified",
      "Confirm your email address to ask the AI.",
      /Confirm your email/,
    ],
    [
      403,
      "ai-disabled",
      "AI is turned off for your account.",
      /AI is turned off for your account/,
    ],
    [
      502,
      "vision-refused",
      "The screenshot reader is not set up correctly.",
      /image reader is not set up correctly, so nothing was read\. Tell the administrator/,
    ],
  ])("a %i refusal coded %s says why", async (status, code, message, shown) => {
    backend.read = json({ error: message, message, code }, status)
    const user = userEvent.setup()
    renderImport()
    await upload(user)

    expect(await screen.findByRole("alert")).toHaveTextContent(shown)
  })

  test("an image pasted from the clipboard is read like a chosen file", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    const pasted = new File(["png-bytes"], "image.png", { type: "image/png" })

    fireEvent.paste(document, { clipboardData: { files: [pasted] } })

    expect(await screen.findByText(/Pasted image chosen/)).toBeInTheDocument()
    const read = screen.getByRole("button", { name: "Continue" })
    await waitFor(() => expect(read).toBeEnabled())
    await user.click(read)
    await screen.findByRole("heading", { name: "Confirm what was read" })

    const [, readInit] = fetchMock.mock.calls.find(
      ([called]) => called === READ_URL,
    )!
    expect(((readInit?.body as FormData).get("file") as File).name).toBe(
      "image.png",
    )
  })

  test("a screenshot on the clipboard as an item, not a file, is pasted too", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    const pasted = new File(["png-bytes"], "image.png", { type: "image/png" })

    fireEvent.paste(document, {
      clipboardData: {
        files: [],
        items: [{ kind: "file", type: "image/png", getAsFile: () => pasted }],
      },
    })

    expect(await screen.findByText(/Pasted image chosen/)).toBeInTheDocument()
  })

  test("an image dropped on the drop zone is chosen", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    const dropped = new File(["png-bytes"], "dropped.png", {
      type: "image/png",
    })

    fireEvent.drop(screen.getByTestId("image-drop-zone"), {
      dataTransfer: {
        files: [dropped],
        items: [{ kind: "file", type: "image/png", getAsFile: () => dropped }],
        types: ["Files"],
      },
    })

    expect(await screen.findByText(/dropped\.png/)).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled(),
    )
  })

  test("an attached image can be removed", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled(),
    )

    await user.click(screen.getByRole("button", { name: "Remove image" }))

    expect(screen.queryByText(/holdings\.png/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
  })

  test("pasting text is left alone", async () => {
    renderImport()
    await screen.findByRole("option", { name: "Charles Schwab" })

    fireEvent.paste(document, { clipboardData: { files: [] } })

    expect(screen.queryByText(/Pasted image chosen/)).not.toBeInTheDocument()
  })

  test("while Continue is off, it says which step it waits on", async () => {
    const user = userEvent.setup()
    renderImport()
    await screen.findByRole("option", { name: "Charles Schwab" })
    const read = screen.getByRole("button", { name: "Continue" })

    expect(read).toBeDisabled()
    expect(read).toHaveAccessibleDescription("Finish step 1 first.")
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    expect(read).toHaveAccessibleDescription("Finish step 4 first.")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())

    await waitFor(() => expect(read).toBeEnabled())
    expect(screen.queryByText(/Finish step/)).not.toBeInTheDocument()
  })

  test("an image over 8 MB is refused without being sent", async () => {
    const user = userEvent.setup()
    renderImport()
    const big = screenshot()
    Object.defineProperty(big, "size", { value: 8 * 1024 * 1024 + 1 })

    await user.upload(screen.getByLabelText("Image or CSV file"), big)

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /larger than 8 MB/,
    )
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
    expect(callsTo(READ_URL)).toBe(0)
    // The input is emptied, so it does not show the refused file.
    expect(
      (screen.getByLabelText("Image or CSV file") as HTMLInputElement).files,
    ).toHaveLength(0)
  })

  test("the brokerage account chosen is the one checked and recorded against", async () => {
    const user = userEvent.setup()
    renderImport()

    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    const read = screen.getByRole("button", { name: "Continue" })
    expect(screen.getByLabelText("Brokerage")).toBeRequired()
    expect(screen.getByLabelText("Brokerage account")).toBeRequired()
    expect(
      screen.queryByRole("link", { name: /Add a brokerage account/ }),
    ).not.toBeInTheDocument()

    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await user.click(read)
    await screen.findByRole("heading", { name: "Confirm what was read" })

    expect(screen.getByText("IBKR Main (U1234482)")).toBeInTheDocument()
    expect(screen.queryByLabelText("Brokerage account")).not.toBeInTheDocument()
    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[0].brokerId).toBe("b-ibkr")
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].brokerId).toBe(
      "b-ibkr",
    )
  })

  test("a brokerage offers only the accounts at that firm", async () => {
    const user = userEvent.setup()
    renderImport()

    await screen.findByRole("option", { name: "Charles Schwab" })
    expect(screen.getByLabelText("Brokerage account")).toBeDisabled()
    await user.selectOptions(screen.getByLabelText("Brokerage"), "gb-ibkr")

    const account = screen.getByLabelText("Brokerage account")
    expect(
      within(account).getByRole("option", { name: /IBKR Main/ }),
    ).toBeInTheDocument()
    expect(
      within(account).queryByRole("option", { name: /Schwab Joint/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/Holdings are looked up on the US market/),
    ).toBeInTheDocument()
  })

  test("another brokerage offers only the accounts at no listed firm", async () => {
    const user = userEvent.setup()
    renderImport()

    await screen.findByRole("option", { name: "Charles Schwab" })
    await user.selectOptions(screen.getByLabelText("Brokerage"), "__OTHER__")
    const account = screen.getByLabelText("Brokerage account")
    expect(
      within(account).queryByRole("option", { name: /IBKR Main/ }),
    ).not.toBeInTheDocument()
    await user.selectOptions(account, "b-schwab")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })

    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[0].brokerId).toBe(
      "b-schwab",
    )
  })

  test("a portfolio's default brokerage account is chosen with its brokerage", async () => {
    backend.portfolios = [growth, { ...income, defaultBrokerId: "b-schwab" }]
    const user = userEvent.setup()
    renderImport()

    await screen.findByRole("option", { name: /Income/ })
    await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-2")

    expect(screen.getByLabelText("Brokerage")).toHaveValue("__OTHER__")
    expect(screen.getByLabelText("Brokerage account")).toHaveValue("b-schwab")
  })

  test("a chosen brokerage account is kept when a portfolio with a default is chosen", async () => {
    backend.portfolios = [growth, { ...income, defaultBrokerId: "b-schwab" }]
    const user = userEvent.setup()
    renderImport()

    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await screen.findByRole("option", { name: /Income/ })
    await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-2")

    expect(screen.getByLabelText("Brokerage")).toHaveValue("gb-ibkr")
    expect(screen.getByLabelText("Brokerage account")).toHaveValue("b-ibkr")
  })

  test("with one brokerage account it and its brokerage are already chosen", async () => {
    backend.brokers = [ibkr]
    const user = userEvent.setup()
    renderImport()

    await screen.findByRole("option", { name: /IBKR Main/ })
    expect(screen.getByLabelText("Brokerage")).toHaveValue("gb-ibkr")
    expect(screen.getByLabelText("Brokerage account")).toHaveValue("b-ibkr")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })

    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[0].brokerId).toBe("b-ibkr")
  })

  test("says when the brokerage accounts could not be loaded", async () => {
    fetchMock.mockResponse((req) =>
      req.url.includes("/api/brokers") && !req.url.includes(PREVIEW_URL)
        ? Promise.resolve(json({ message: "down" }, 500))
        : respond(req),
    )
    renderImport()

    expect(
      await screen.findByText(/brokerage accounts could not be loaded/),
    ).toBeInTheDocument()
  })
})

describe("<StatementImport /> new portfolio", () => {
  async function readIntoNewPortfolio(user: UserEvent): Promise<void> {
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
  }

  test("Create Portfolio is the default, in the brokerage firm's currency", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")

    expect(screen.getByLabelText("Portfolio")).toHaveValue("__NEW__")
    expect(
      screen.getByRole("option", { name: "Create Portfolio" }),
    ).toBeInTheDocument()
    await screen.findByRole("option", { name: "USD" })
    expect(screen.getByLabelText("Currency")).toHaveValue("USD")
  })

  test("the portfolio is created on Record, named for the account, and the holdings go into it", async () => {
    const user = userEvent.setup()
    await readIntoNewPortfolio(user)

    expect(
      bodiesSentTo<ShownHoldings>(PREVIEW_URL)[0].portfolioId,
    ).toBeUndefined()
    expect(bodiesSentTo<unknown>("/api/portfolios")).toEqual([])
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<unknown>("/api/portfolios")).toEqual([
      {
        data: [
          {
            code: "IBKR-MAIN",
            name: "IBKR Main (U1234482)",
            currency: "USD",
            base: "USD",
          },
        ],
      },
    ])
    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].portfolioId).toBe(
      "pf-new",
    )
  })

  test("the currency chosen and a code not already in use name the new portfolio", async () => {
    backend.portfolios = [
      growth,
      { id: "pf-9", code: "IBKR-MAIN", name: "Old" },
    ]
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await screen.findByRole("option", { name: "NZD" })
    await user.selectOptions(screen.getByLabelText("Currency"), "NZD")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<unknown>("/api/portfolios")).toEqual([
      {
        data: [
          {
            code: "IBKR-MAIN-2",
            name: "IBKR Main (U1234482)",
            currency: "NZD",
            base: "NZD",
          },
        ],
      },
    ])
  })

  test("a portfolio that cannot be created records nothing and says why", async () => {
    backend.created = json(
      { message: "Portfolio code IBKR-MAIN is in use" },
      409,
    )
    const user = userEvent.setup()
    await readIntoNewPortfolio(user)
    await user.click(recordButton())

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Portfolio code IBKR-MAIN is in use",
    )
    expect(callsTo(COMMIT_URL)).toBe(0)
  })

  test("the next import starts again in the firm's currency", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await screen.findByRole("option", { name: "NZD" })
    await user.selectOptions(screen.getByLabelText("Currency"), "NZD")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    await user.click(
      screen.getByRole("button", { name: "Import Another File" }),
    )

    expect(await screen.findByLabelText("Currency")).toHaveValue("USD")
  })

  test("a creation that returns no portfolio records nothing and says why", async () => {
    backend.created = json({ data: [] })
    const user = userEvent.setup()
    await readIntoNewPortfolio(user)
    await user.click(recordButton())

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "did not return the portfolio",
    )
    expect(callsTo(COMMIT_URL)).toBe(0)
  })

  test("currencies that cannot be loaded say so", async () => {
    fetchMock.mockResponse((req) =>
      req.url.includes("/api/currencies")
        ? Promise.resolve(json({ message: "down" }, 500))
        : respond(req),
    )
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The currencies could not be loaded, so only USD can be chosen",
    )
  })
})

describe("<StatementImport /> new brokerage account", () => {
  async function chooseCreateAccount(user: UserEvent): Promise<void> {
    await screen.findByRole("option", { name: "Charles Schwab" })
    await user.selectOptions(screen.getByLabelText("Brokerage"), "gb-ibkr")
    await user.selectOptions(
      screen.getByLabelText("Brokerage account"),
      "__NEW_ACCOUNT__",
    )
  }

  test("an account is created at the chosen firm on Record, before its portfolio", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseCreateAccount(user)

    expect(screen.getByLabelText("Account name")).toHaveValue(
      "Interactive Brokers",
    )
    await user.type(screen.getByLabelText("Account number"), "U999")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })

    const [shown] = bodiesSentTo<ShownHoldings>(PREVIEW_URL)
    expect(shown.brokerId).toBeUndefined()
    expect(shown.globalBrokerId).toBe("gb-ibkr")
    expect(bodiesSentTo<unknown>("/api/brokers")).toEqual([])

    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<unknown>("/api/brokers")).toEqual([
      {
        name: "Interactive Brokers",
        accountNumber: "U999",
        globalBrokerId: "gb-ibkr",
      },
    ])
    expect(bodiesSentTo<unknown>("/api/portfolios")).toEqual([
      {
        data: [
          {
            code: "INTERACTIVE-BROKERS",
            name: "Interactive Brokers (U999)",
            currency: "USD",
            base: "USD",
          },
        ],
      },
    ])
    const [confirmed] = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    expect(confirmed.brokerId).toBe("b-new")
    expect(confirmed.portfolioId).toBe("pf-new")
    expect(
      screen.getByRole("link", { name: /holdings at this brokerage account/i }),
    ).toHaveAttribute("href", "/brokers/b-new/holdings")
  })

  test("a cleared account name stays cleared and holds Continue back", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseCreateAccount(user)
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())

    await user.clear(screen.getByLabelText("Account name"))

    expect(screen.getByLabelText("Account name")).toHaveValue("")
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
  })

  test("a firm with no accounts yet offers to create one", async () => {
    backend.brokers = [schwab]
    const user = userEvent.setup()
    renderImport()
    await screen.findByRole("option", { name: "Charles Schwab" })
    await user.selectOptions(screen.getByLabelText("Brokerage"), "gb-ibkr")

    expect(screen.getByLabelText("Brokerage account")).toHaveValue(
      "__NEW_ACCOUNT__",
    )
  })

  /** Create an account at IBKR, read the screenshot and record it. */
  async function recordNewAccount(
    user: UserEvent,
    cash: string,
  ): Promise<ConfirmedHoldings> {
    renderImport()
    await chooseCreateAccount(user)
    if (cash) await user.type(screen.getByLabelText("Cash balance"), cash)
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    return bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0]
  }

  test("a cash balance entered is sent with the new account's currency", async () => {
    const user = userEvent.setup()

    const confirmed = await recordNewAccount(user, "1,250.50")

    expect(confirmed.cash).toEqual({ amount: 1250.5, currency: "USD" })
    expect(confirmed.rows.length).toBeGreaterThan(0)
  })

  test("the cash balance follows the currency chosen for the new portfolio", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseCreateAccount(user)
    await screen.findByRole("option", { name: "NZD" })
    await user.selectOptions(screen.getByLabelText("Currency"), "NZD")
    await user.type(screen.getByLabelText("Cash balance"), "300")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
    expect(screen.getByLabelText("Currency")).toHaveValue("NZD")
    await user.selectOptions(screen.getByLabelText("Currency"), "USD")
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].cash).toEqual({
      amount: 300,
      currency: "USD",
    })
  })

  test("the cash balance follows the portfolio created after choosing another and back", async () => {
    backend.firms = [
      { ...ibkrFirm, config: { market: "US", currency: "NZD" } },
      schwabFirm,
    ]
    const user = userEvent.setup()
    renderImport()
    await chooseCreateAccount(user)
    await user.type(screen.getByLabelText("Cash balance"), "300")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
    await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-1")
    await user.selectOptions(screen.getByLabelText("Portfolio"), "__NEW__")
    await waitFor(() => expect(recordButton()).toBeEnabled())
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    const created = bodiesSentTo<{ data: { currency: string }[] }>(
      "/api/portfolios",
    )[0].data[0]
    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].cash).toEqual({
      amount: 300,
      currency: created.currency,
    })
  })

  test.each(["abc", "-50"])(
    "a cash balance of %s is refused with a message, not dropped",
    async (cash) => {
      const user = userEvent.setup()
      renderImport()
      await chooseCreateAccount(user)
      await user.upload(
        screen.getByLabelText("Image or CSV file"),
        screenshot(),
      )
      const read = screen.getByRole("button", { name: "Continue" })
      await waitFor(() => expect(read).toBeEnabled())

      await user.type(screen.getByLabelText("Cash balance"), cash)

      expect(screen.getByRole("alert")).toHaveTextContent(
        "Enter the cash as an amount of zero or more.",
      )
      expect(screen.getByLabelText("Cash balance")).toHaveAttribute(
        "aria-invalid",
        "true",
      )
      expect(read).toBeDisabled()
    },
  )

  test("a blank cash balance is not sent", async () => {
    const user = userEvent.setup()

    expect((await recordNewAccount(user, "")).cash).toBeUndefined()
  })

  test("a zero cash balance is not sent", async () => {
    const user = userEvent.setup()

    expect((await recordNewAccount(user, "0")).cash).toBeUndefined()
  })

  test("an existing account offers no cash balance", async () => {
    const user = userEvent.setup()
    renderImport()
    await chooseCreateAccount(user)
    expect(screen.getByLabelText("Cash balance")).toBeInTheDocument()

    await user.selectOptions(
      screen.getByLabelText("Brokerage account"),
      "b-ibkr",
    )

    expect(screen.queryByLabelText("Cash balance")).not.toBeInTheDocument()
  })

  test("an account that cannot be created records nothing and says why", async () => {
    backend.createdAccount = json(
      { message: "Broker with name 'Interactive Brokers' already exists" },
      400,
    )
    const user = userEvent.setup()
    renderImport()
    await chooseCreateAccount(user)
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })
    await user.click(recordButton())

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Broker with name 'Interactive Brokers' already exists",
    )
    expect(callsTo("/api/portfolios")).toBe(0)
    expect(callsTo(COMMIT_URL)).toBe(0)
  })
})

describe("<StatementImport /> confirm", () => {
  test("shows the portfolio, and choosing another checks and records there", async () => {
    backend.portfolios = [growth, income]
    const user = userEvent.setup()
    renderImport()
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await screen.findByRole("option", { name: /Income/ })
    await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-1")
    await user.upload(screen.getByLabelText("Image or CSV file"), screenshot())
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByRole("heading", { name: "Confirm what was read" })

    const portfolio = screen.getByLabelText("Portfolio")
    expect(portfolio).toHaveValue("pf-1")
    await user.selectOptions(portfolio, "pf-2")

    await waitFor(() => expect(callsTo(PREVIEW_URL)).toBe(2))
    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].portfolioId).toBe("pf-2")
    await waitFor(() => expect(recordButton()).toBeEnabled())
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].portfolioId).toBe(
      "pf-2",
    )
  })

  test("a share class printed with a slash reads with the dot Beancounter uses", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "BRK/B", quantity: 2 }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    expect(screen.getByLabelText("Code for BRK.B")).toHaveValue("BRK.B")
    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[0].rows[0].code).toBe(
      "BRK.B",
    )
  })

  test("a share class typed with a slash is checked with the dot too", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const code = screen.getByLabelText("Code for TSLA")
    await user.clear(code)
    await user.type(code, "BRK/B")
    await user.click(screen.getByRole("button", { name: "Check Again" }))

    await waitFor(() => expect(callsTo(PREVIEW_URL)).toBe(2))
    expect(
      bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].rows.map((row) => row.code),
    ).toContain("BRK.B")
  })

  test("rows with an issue come first, then rows that will be recorded, then rows that match", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    const order = (): Array<string | null> =>
      screen
        .getAllByLabelText(/^Code for /)
        .map((input) => input.getAttribute("aria-label"))

    expect(order()).toEqual([
      "Code for MSFT",
      "Code for Mystery Fund",
      "Code for AAPL",
      "Code for TSLA",
      "Code for VOO",
    ])

    await user.click(screen.getByRole("radio", { name: "Image order" }))

    expect(order()).toEqual([
      "Code for AAPL",
      "Code for MSFT",
      "Code for VOO",
      "Code for TSLA",
      "Code for Mystery Fund",
    ])
  })

  test("a row with a warning is an issue: it comes first and shows a warning, not a tick", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        { code: "VOO", quantity: 3 },
        { code: "NVDA", quantity: 4, costBasis: 400 },
        { code: "AAPL", quantity: 10, costBasis: 1200 },
      ],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    expect(screen.getByRole("radio", { name: "Issues first" })).toBeChecked()
    expect(
      screen
        .getAllByLabelText(/^Code for /)
        .map((input) => input.getAttribute("aria-label")),
    ).toEqual(["Code for AAPL", "Code for NVDA", "Code for VOO"])
    expect(screen.getByText(/^Needs a look: 1 to check/)).toBeInTheDocument()

    const aapl = within(rowFor("AAPL"))
    expect(aapl.queryByTitle("Ready to record")).not.toBeInTheDocument()
    expect(
      aapl.getByTitle(/Ready to record, but check: Quantity times price/),
    ).toBeInTheDocument()
    expect(within(rowFor("NVDA")).getByTitle("Ready to record")).toBeVisible()
  })

  test("with no issues the image's order is used and Issues first is off", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        { code: "VOO", quantity: 3 },
        { code: "NVDA", quantity: 4, costBasis: 400 },
      ],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    const radios = screen.getAllByRole("radio")
    expect(radios.map((radio) => radio.getAttribute("value"))).toEqual([
      "image",
      "issues",
    ])
    expect(screen.getByRole("radio", { name: "Image order" })).toBeChecked()
    expect(screen.getByRole("radio", { name: "Issues first" })).toBeDisabled()
    expect(
      screen
        .getAllByLabelText(/^Code for /)
        .map((input) => input.getAttribute("aria-label")),
    ).toEqual(["Code for VOO", "Code for NVDA"])
  })

  test("Record sits at the top, above the holdings", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    expect(
      recordButton().compareDocumentPosition(screen.getByRole("table")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(recordButton()).toHaveTextContent(/^Record \d+ Changes?$/)
  })

  test("issues sit folded between the portfolio and the holdings", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const issues = screen.getByText(/^Needs a look/).closest("details")
    expect(issues).not.toBeNull()
    expect(issues).not.toHaveAttribute("open")
    expect(
      within(issues as HTMLElement).getByRole("region", {
        name: "Will not be recorded",
      }),
    ).toBeInTheDocument()
    const table = screen.getByRole("table")
    expect(
      (issues as HTMLElement).compareDocumentPosition(table) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  test("a market taken from what the account holds is filled in without a note", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    expect(screen.getByLabelText("Market for VOO")).toHaveValue("US")
    expect(
      within(rowFor("VOO")).queryByText("From what this account holds"),
    ).not.toBeInTheDocument()
  })

  test("a code listed on several markets names them for the user to choose", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "DUAL", quantity: 4 }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    expect(
      within(rowFor("DUAL")).getByText(
        "Listed on ASX and US. Choose the market.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Market for DUAL")).toHaveValue("")
  })

  test("rows that were never checked say so, not that they changed", async () => {
    fetchMock.mockResponse((req) =>
      req.url.includes(PREVIEW_URL)
        ? Promise.resolve(
            json({ message: "The rows could not be checked" }, 500),
          )
        : respond(req),
    )
    const user = userEvent.setup()
    await readHoldings(user)

    expect(
      screen.getByText("The rows could not be checked"),
    ).toBeInTheDocument()
    expect(
      within(rowFor("AAPL")).getByText("Not checked yet. Press Check Again."),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/Changed since the last check/),
    ).not.toBeInTheDocument()
  })

  test("one row can be rechecked on its own, leaving the others as they were", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const quantity = screen.getByLabelText("Quantity for AAPL")
    await user.clear(quantity)
    await user.type(quantity, "25")
    await user.click(screen.getByRole("button", { name: "Check AAPL again" }))

    expect(await within(rowFor("AAPL")).findByText("+25")).toBeInTheDocument()
    const [, single] = bodiesSentTo<ShownHoldings>(PREVIEW_URL)
    expect(single.rows.map((row) => row.code)).toEqual(["AAPL"])
    expect(within(rowFor("TSLA")).getByText("-3")).toHaveClass("text-red-700")
    expect(
      screen.getByRole("region", {
        name: "Held at this account but not in the image",
      }),
    ).toHaveTextContent("NVDA")
    expect(recordButton()).toBeEnabled()
  })

  test("what was read and where it is recorded fold away, open when the totals do not add up", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    const folded = screen
      .getByText(/IBKR Main \(U1234482\) · Growth \(GROWTH\)/)
      .closest("details")
    expect(folded).toHaveAttribute("open")
  })

  test("what was read folds away when the totals add up", async () => {
    backend.read = json({ ...holdingsProposal, totalShown: undefined })
    const user = userEvent.setup()
    await readHoldings(user)
    const folded = screen
      .getByText(/IBKR Main \(U1234482\) · Growth \(GROWTH\)/)
      .closest("details")
    expect(folded).not.toHaveAttribute("open")
  })

  test("editing marks the preview stale until it is re-checked", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const quantity = screen.getByLabelText("Quantity for AAPL")
    await user.clear(quantity)
    await user.type(quantity, "25")
    const cost = screen.getByLabelText("Cost for AAPL")
    await user.clear(cost)
    await user.type(cost, "3000.50")

    expect(recordButton()).toBeDisabled()
    expect(within(rowFor("AAPL")).queryByText("+10")).not.toBeInTheDocument()
    // Typing asked the server nothing.
    expect(callsTo(PREVIEW_URL)).toBe(1)

    await user.click(screen.getByRole("button", { name: "Check Again" }))

    expect(await within(rowFor("AAPL")).findByText("+25")).toBeInTheDocument()
    expect(recordButton()).toBeEnabled()
    const rechecked = bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1]
    expect(rechecked.rows[0]).toEqual({
      code: "AAPL",
      market: "US",
      quantity: 25,
      costBasis: 3000.5,
      price: 150,
      marketValue: 1500,
    })
  })

  test("a row that needs a cost is ready once the cost is entered and re-checked", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const blocked = screen.getByRole("region", {
      name: "Will not be recorded",
    })
    expect(within(blocked).getByText(/MSFT/)).toHaveTextContent(
      "Enter the cost",
    )

    await user.type(screen.getByLabelText("Cost for MSFT"), "1,750")
    await user.click(screen.getByRole("button", { name: "Check Again" }))

    expect(
      await within(rowFor("MSFT")).findByText("Ready to record"),
    ).toBeInTheDocument()
    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].rows[1]).toMatchObject({
      code: "MSFT",
      costBasis: 1750,
    })
    expect(recordButton()).toHaveTextContent("Record 3 Changes")
  })

  test("an unresolved asset can be found with the asset search, and its row is checked again", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "ZZZ", quantity: 4 }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Search for ZZZ" }))
    expect(
      await screen.findByRole("heading", { name: "Find ZZZ" }),
    ).toBeInTheDocument()
    const combo = screen.getAllByRole("combobox").at(-1)!
    await user.type(combo, "zed")
    await user.click(await screen.findByText(/ZZZB - Zed Corp/))

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Find ZZZ" }),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByLabelText("Code for ZZZB")).toHaveValue("ZZZB")
    await waitFor(() => expect(callsTo(PREVIEW_URL)).toBe(2))
    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].rows).toEqual([
      { code: "ZZZB", market: "NYSE", quantity: 4 },
    ])
    expect(
      await within(rowFor("ZZZB")).findByText("Enter the cost"),
    ).toBeInTheDocument()
  })

  test("says what is missing on rows that cannot be recorded", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "ZZZ", quantity: 4 }, { code: "QQQ" }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    expect(
      within(rowFor("ZZZ")).getByText(
        "Beancounter does not know this asset on that market",
      ),
    ).toBeInTheDocument()
    expect(
      within(rowFor("QQQ")).getByText("Enter the quantity"),
    ).toBeInTheDocument()
    expect(recordButton()).toBeDisabled()
  })

  test("a removed row is not sent", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Remove TSLA" }))
    expect(screen.queryByLabelText("Quantity for TSLA")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Check Again" }))
    await waitFor(() => expect(callsTo(PREVIEW_URL)).toBe(2))
    expect(
      bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].rows.map((row) => row.code),
    ).toEqual(["AAPL", "MSFT", "VOO"])

    await waitFor(() => expect(recordButton()).toBeEnabled())
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    const [confirmed] = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    expect(confirmed.rows.map((row) => row.assetId)).toEqual(["a-AAPL"])
  })

  test("an estimated cost is said before and after it is recorded, and can be replaced", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        {
          code: "NFLX",
          quantity: 4,
          marketValue: 900,
          currency: "USD",
          tradeDate: "2020-01-02",
        },
        { code: "AMD", quantity: 2, marketValue: 300 },
      ],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    const [asked] = bodiesSentTo<ShownHoldings>(PREVIEW_URL)
    expect(asked.recordDate).toBe(todayIso())
    expect(asked.rows[0].currency).toBe("USD")
    expect(screen.getByText(/^2 holdings show no cost/)).toBeInTheDocument()
    const netflix = within(rowFor("NFLX"))
    expect(netflix.getByText("Estimated: 900.00")).toBeInTheDocument()
    // It was not bought at today's worth on an earlier date.
    expect(
      screen.queryByLabelText("Held since for NFLX"),
    ).not.toBeInTheDocument()

    await user.type(screen.getByLabelText("Cost for AMD"), "250")
    await user.click(screen.getByRole("button", { name: "Check Again" }))
    await screen.findByText(/^1 holding shows no cost/)
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].rows).toEqual([
      {
        assetId: "a-NFLX",
        trnType: "ADD",
        quantity: 4,
        cost: 900,
        costEstimated: true,
      },
      { assetId: "a-AMD", trnType: "ADD", quantity: 2, cost: 250 },
    ])
    expect(screen.getByText(/^1 has an estimated cost/)).toBeInTheDocument()
  })

  test("a new record date asks for estimated costs to be checked again", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "NFLX", quantity: 4, marketValue: 900 }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    fireEvent.change(screen.getByLabelText(/^Record date/), {
      target: { value: "2026-01-05" },
    })
    expect(recordButton()).toBeDisabled()
    await user.click(screen.getByRole("button", { name: "Check Again" }))

    await waitFor(() => expect(recordButton()).toBeEnabled())
    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].recordDate).toBe(
      "2026-01-05",
    )
  })

  test("a cleared record date is today, for estimated costs and for Record", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "NFLX", quantity: 4, marketValue: 900 }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    fireEvent.change(screen.getByLabelText(/^Record date/), {
      target: { value: "" },
    })
    expect(recordButton()).toBeEnabled()
    await user.click(screen.getByRole("button", { name: /^Check NFLX/ }))
    await waitFor(() => expect(recordButton()).toBeEnabled())
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<ShownHoldings>(PREVIEW_URL)[1].recordDate).toBe(
      todayIso(),
    )
    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].tradeDate).toBe(
      todayIso(),
    )
  })

  test("a holding ticked as sold is taken out in full; unticked, it stays", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    const changes = recordButton().textContent

    const sold = screen.getByLabelText("Sold NVDA")
    expect(sold).not.toBeChecked()
    await user.click(sold)
    expect(recordButton()).toHaveTextContent("Record 3 Changes")
    await user.click(sold)
    expect(recordButton()).toHaveTextContent(changes ?? "")
    await user.click(sold)
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].rows).toContainEqual({
      assetId: "a-NVDA",
      trnType: "REDUCE",
      quantity: 7,
    })
  })

  test("a row corrected to a holding not shown takes it off the sold list", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(screen.getByLabelText("Sold NVDA"))

    const code = screen.getByLabelText("Code for TSLA")
    await user.clear(code)
    await user.type(code, "NVDA")
    await user.click(screen.getByRole("button", { name: /^Check NVDA/ }))

    await waitFor(() =>
      expect(screen.queryByLabelText("Sold NVDA")).not.toBeInTheDocument(),
    )
    await waitFor(() => expect(recordButton()).toBeEnabled())
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    const [confirmed] = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    // The image's 5 against the 7 held; not the whole holding as well.
    expect(confirmed.rows.filter((row) => row.assetId === "a-NVDA")).toEqual([
      { assetId: "a-NVDA", trnType: "REDUCE", quantity: 2 },
    ])
  })

  test("a holding taken off the sold list by a row returns when that row is removed", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    const code = screen.getByLabelText("Code for TSLA")
    await user.clear(code)
    await user.type(code, "NVDA")
    await user.click(screen.getByRole("button", { name: /^Check NVDA/ }))
    await waitFor(() =>
      expect(screen.queryByLabelText("Sold NVDA")).not.toBeInTheDocument(),
    )

    await user.click(screen.getByRole("button", { name: "Remove NVDA" }))

    expect(screen.getByLabelText("Sold NVDA")).not.toBeChecked()
  })

  test("holdings not on the screenshot are listed and not sent unless ticked", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const notShown = screen.getByRole("region", {
      name: "Held at this account but not in the image",
    })
    expect(within(notShown).getByText(/NVDA/)).toBeInTheDocument()

    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    const [confirmed] = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    expect(JSON.stringify(confirmed)).not.toContain("NVDA")
    for (const sent of bodiesSentTo<ShownHoldings>(PREVIEW_URL)) {
      expect(sent.rows.map((row) => row.code)).not.toContain("NVDA")
    }
  })
})

describe("<StatementImport /> record", () => {
  test("a listing new to Beancounter is recorded by its market and code", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [{ code: "NOK", quantity: 110, costBasis: 336 }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].rows).toEqual([
      { market: "US", code: "NOK", trnType: "ADD", quantity: 110, cost: 336 },
    ])
  })

  test("Record sends only the ready rows, once", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    await user.dblClick(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    const commits = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    expect(commits).toHaveLength(1)
    expect(commits[0]).toEqual({
      portfolioId: "pf-1",
      brokerId: "b-ibkr",
      uploadId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      tradeDate: todayIso(),
      rows: [
        { assetId: "a-AAPL", trnType: "ADD", quantity: 10, cost: 1200 },
        { assetId: "a-TSLA", trnType: "REDUCE", quantity: 3 },
      ],
    })
  })

  test("recording values the portfolio, so its market value is current", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    await waitFor(() =>
      expect(callsTo("/api/holdings/id/pf-1?asAt=today")).toBe(1),
    )
  })

  test("a row's held-since date dates its add; other adds and reductions take the record date", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        { code: "AAPL", quantity: 10, costBasis: 1200 },
        { code: "NFLX", quantity: 4, costBasis: 400 },
        { code: "TSLA", quantity: 5 },
      ],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    expect(screen.queryByLabelText("Held since")).not.toBeInTheDocument()
    await user.type(screen.getByLabelText("Held since for AAPL"), "2016-02-03")
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    const [confirmed] = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    const byAsset = Object.fromEntries(
      confirmed.rows.map((row) => [row.assetId, row.tradeDate]),
    )
    expect(byAsset["a-AAPL"]).toBe("2016-02-03")
    expect(byAsset["a-NFLX"]).toBeUndefined()
    expect(byAsset["a-TSLA"]).toBeUndefined()
    expect(confirmed.tradeDate).toBe(todayIso())
  })

  test("the portfolio choice is explained behind an info icon", async () => {
    const user = userEvent.setup()
    renderImport()
    const heading = await screen.findByRole("heading", { name: /^Portfolio/ })

    await user.hover(within(heading).getByText("Portfolio"))

    expect(
      await screen.findByText(
        /You can create a portfolio per brokerage account/,
      ),
    ).toBeInTheDocument()
  })

  test("the date controls explain themselves behind an info icon", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    const guess =
      "Real accuracy requires real buy and sell dates. Short on time? Let me play detective and guess your purchase dates using your average cost. It won't be 100% precise, but it saves you a headache"

    expect(
      screen.getByRole("button", { name: "Suggest Dates" }),
    ).toHaveAccessibleDescription(guess)
    expect(screen.getByLabelText("Record date")).toHaveAccessibleDescription(
      "The date of each change, unless the holding has its own held-since date.",
    )
    await user.hover(screen.getByText("Held since", { selector: "p span" }))
    expect(screen.getAllByText(guess).length).toBeGreaterThan(1)
  })

  test("Suggest dates fills empty held-since dates from each holding's cost", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    expect(callsTo(HELD_SINCE_URL)).toBe(0)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    await waitFor(() =>
      expect(screen.getByLabelText("Held since for AAPL")).toHaveValue(
        "2017-06-30",
      ),
    )
    expect(
      within(rowFor("AAPL")).getByText("Guessed from the cost"),
    ).toBeInTheDocument()
    expect(bodiesSentTo<unknown>(HELD_SINCE_URL)).toEqual([
      { rows: [{ assetId: "a-AAPL", cost: 1200, quantity: 10 }] },
    ])
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    const aapl = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].rows.find(
      (row) => row.assetId === "a-AAPL",
    )
    expect(aapl?.tradeDate).toBe("2017-06-30")
  })

  test("Suggest dates says it is working, then what it found", async () => {
    let answer: (init: MockResponseInit) => void = () => undefined
    fetchMock.mockResponse((req) =>
      req.url.includes(HELD_SINCE_URL)
        ? new Promise((resolve) => {
            answer = resolve
          })
        : respond(req),
    )
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    expect(
      await screen.findByRole("heading", { name: "Suggesting dates" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /Asking the stock market nicely for your price history\. It likes to play hard to get/,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument()
    answer(backend.heldSince)
    expect(
      await screen.findByText("Suggested a date for 1 holding."),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Suggesting dates" }),
    ).not.toBeInTheDocument()
  })

  test("cancelling Suggest dates leaves the dates as they were", async () => {
    let answer: (init: MockResponseInit) => void = () => undefined
    fetchMock.mockResponse((req) =>
      req.url.includes(HELD_SINCE_URL)
        ? new Promise((resolve) => {
            answer = resolve
          })
        : respond(req),
    )
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))
    await screen.findByRole("heading", { name: "Suggesting dates" })

    await user.click(screen.getByRole("button", { name: "Cancel" }))
    answer(backend.heldSince)

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Suggesting dates" }),
      ).not.toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Suggest Dates" }),
      ).toBeEnabled(),
    )
    expect(screen.getByLabelText("Held since for AAPL")).toHaveValue("")
    expect(
      screen.queryByText("Suggested a date for 1 holding."),
    ).not.toBeInTheDocument()
  })

  test("Suggest dates finds the price history of a holding new to Beancounter too", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        ...holdingsProposal.rows,
        { code: "NOK", quantity: 100, costBasis: 400 },
      ],
    })
    backend.heldSince = json({
      data: [
        { assetId: "a-AAPL", heldSince: "2017-06-30", before: null },
        { assetId: "a-NOK", heldSince: "2014-02-11", before: null },
      ],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    await waitFor(() =>
      expect(screen.getByLabelText("Held since for NOK")).toHaveValue(
        "2014-02-11",
      ),
    )
    expect(bodiesSentTo<unknown>(HELD_SINCE_URL)).toEqual([
      { rows: [{ assetId: "a-AAPL", cost: 1200, quantity: 10 }] },
      { rows: [{ market: "US", code: "NOK", cost: 400, quantity: 100 }] },
    ])
    expect(
      screen.getByText("Suggested dates for 2 holdings."),
    ).toBeInTheDocument()
  })

  test("Suggest dates counts off each holding as its price history is fetched", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        ...holdingsProposal.rows,
        { code: "NOK", quantity: 100, costBasis: 400 },
      ],
    })
    const answers: Array<() => void> = []
    fetchMock.mockResponse((req) =>
      req.url.includes(HELD_SINCE_URL)
        ? new Promise((resolve) => {
            answers.push(() => resolve(heldSinceAnswer(req)))
          })
        : respond(req),
    )
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    const progress = await screen.findByRole("progressbar")
    expect(progress).toHaveAttribute("aria-valuemax", "2")
    expect(progress).toHaveAttribute("aria-valuenow", "0")
    expect(screen.getByText(/0 of 2/)).toBeInTheDocument()

    await waitFor(() => expect(answers).toHaveLength(2))
    answers[0]()
    await waitFor(() =>
      expect(screen.getByRole("progressbar")).toHaveAttribute(
        "aria-valuenow",
        "1",
      ),
    )
    expect(screen.getByText(/1 of 2/)).toBeInTheDocument()
    answers[1]()
    expect(
      await screen.findByText(/^Suggested a date for 1 holding\./),
    ).toBeInTheDocument()
  })

  test("Suggest dates asks about no more holdings once one cannot be reached", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: [
        ...holdingsProposal.rows,
        { code: "NOK", quantity: 100, costBasis: 400 },
        { code: "TSLA", quantity: 10, costBasis: 900 },
        { code: "MSFT", quantity: 20, costBasis: 700 },
        { code: "IBM", quantity: 30, costBasis: 600 },
      ],
    })
    const pending: Array<() => void> = []
    let asked = 0
    fetchMock.mockResponse((req) => {
      if (!req.url.includes(HELD_SINCE_URL)) return respond(req)
      asked++
      if (asked === 1) return Promise.reject(new Error("offline"))
      return new Promise((resolve) => {
        pending.push(() => resolve(heldSinceAnswer(req)))
      })
    })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    await waitFor(() => expect(pending).toHaveLength(2))
    pending.splice(0).forEach((answer) => answer())

    expect(
      await screen.findByText(
        "Beancounter could not be reached. Check your connection and try again.",
      ),
    ).toBeInTheDocument()
    await act(() => new Promise((settle) => setTimeout(settle, 50)))
    expect(asked).toBe(3)
    expect(screen.getByLabelText("Held since for NOK")).toHaveValue("")
  })

  test("Suggest dates says so when there is nothing to suggest", async () => {
    backend.heldSince = json({
      data: [{ assetId: "a-AAPL", heldSince: null, before: null }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    expect(
      await screen.findByText("No date could be suggested for AAPL."),
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText("Held since for AAPL"), "2016-02-03")
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))
    expect(
      await screen.findByText(
        "Every holding being added already has a date. 1 holding already matches what is held, so takes no date.",
      ),
    ).toBeInTheDocument()
  })

  test("Suggest dates fills nothing when the answers do not match the holdings asked about", async () => {
    backend.heldSince = json({ data: [] })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    expect(
      await screen.findByText(
        "The held-since answers did not match the holdings asked about. Enter the dates yourself.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Held since for AAPL")).toHaveValue("")
    expect(
      screen.queryByText(/No date could be suggested/),
    ).not.toBeInTheDocument()
  })

  test("a failed Suggest dates stops showing once nothing is left to date", async () => {
    backend.heldSince = { status: 500, body: "{}" }
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))
    expect(await screen.findByText(/could not be guessed/)).toBeInTheDocument()

    await user.type(screen.getByLabelText("Held since for AAPL"), "2016-02-03")
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    expect(
      await screen.findByText(/Every holding being added already has a date/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/could not be guessed/)).not.toBeInTheDocument()
  })

  test("what Suggest dates found is not shown on the next import", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))
    await screen.findByText("Suggested a date for 1 holding.")

    await user.click(
      screen.getByRole("button", { name: "Discard and Start Again" }),
    )
    await upload(user)
    await screen.findByRole("heading", { name: "Confirm what was read" })

    expect(
      screen.queryByText("Suggested a date for 1 holding."),
    ).not.toBeInTheDocument()
  })

  test("a date read from the image is used, and Suggest dates leaves it alone", async () => {
    backend.read = json({
      ...holdingsProposal,
      rows: holdingsProposal.rows.map((row) =>
        row.code === "AAPL" ? { ...row, tradeDate: "2015-03-02" } : row,
      ),
    })
    const user = userEvent.setup()
    await readHoldings(user)

    expect(screen.getByLabelText("Held since for AAPL")).toHaveValue(
      "2015-03-02",
    )
    expect(
      within(rowFor("AAPL")).getByText("Read from the image"),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))
    expect(callsTo(HELD_SINCE_URL)).toBe(0)
    expect(screen.getByLabelText("Held since for AAPL")).toHaveValue(
      "2015-03-02",
    )
  })

  test("a cost below every known price suggests the earliest price's date", async () => {
    backend.heldSince = json({
      data: [{ assetId: "a-AAPL", heldSince: null, before: "2016-11-18" }],
    })
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))

    await waitFor(() =>
      expect(screen.getByLabelText("Held since for AAPL")).toHaveValue(
        "2016-11-18",
      ),
    )
    expect(
      within(rowFor("AAPL")).getByText(
        "Guessed: bought before the earliest price",
      ),
    ).toBeInTheDocument()
  })

  test("dates suggested for a discarded upload do not fill the next one", async () => {
    let answer: (init: MockResponseInit) => void = () => undefined
    fetchMock.mockResponse((req) =>
      req.url.includes(HELD_SINCE_URL)
        ? new Promise((resolve) => {
            answer = resolve
          })
        : respond(req),
    )
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(screen.getByRole("button", { name: "Suggest Dates" }))
    await waitFor(() => expect(callsTo(HELD_SINCE_URL)).toBe(1))

    await user.click(
      screen.getByRole("button", { name: "Discard and Start Again" }),
    )
    await upload(user)
    await screen.findByRole("heading", { name: "Confirm what was read" })
    answer(backend.heldSince)

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Suggest Dates" }),
      ).toBeEnabled(),
    )
    expect(screen.getByLabelText("Held since for AAPL")).toHaveValue("")
  })

  test("the trade date chosen is the one sent", async () => {
    const user = userEvent.setup()
    await readHoldings(user)

    const tradeDate = screen.getByLabelText("Record date")
    await user.clear(tradeDate)
    await user.type(tradeDate, "2020-02-03")
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    expect(bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].tradeDate).toBe(
      "2020-02-03",
    )
  })

  test("a refusal shows the server's message, keeps the edits, and a retry reuses the upload id", async () => {
    backend.commits = [
      json(
        {
          error: "Bad Request",
          message: "TSLA: cannot reduce 3, the portfolio holds 1",
        },
        400,
      ),
      json({ data: { trns: [{ id: "t-1" }] } }),
    ]
    const user = userEvent.setup()
    await readHoldings(user)

    const cost = screen.getByLabelText("Cost for AAPL")
    await user.clear(cost)
    await user.type(cost, "1300")
    await user.click(screen.getByRole("button", { name: "Check Again" }))
    await waitFor(() => expect(recordButton()).toBeEnabled())
    await user.click(recordButton())

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "TSLA: cannot reduce 3, the portfolio holds 1",
    )
    expect(
      screen.getByRole("heading", { name: "Confirm what was read" }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Cost for AAPL")).toHaveValue("1300")

    await user.click(screen.getByRole("button", { name: "Remove TSLA" }))
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })

    const commits = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    expect(commits).toHaveLength(2)
    expect(commits[1].uploadId).toBe(commits[0].uploadId)
    expect(commits[1].rows).toEqual([
      { assetId: "a-AAPL", trnType: "ADD", quantity: 10, cost: 1300 },
    ])
  })

  /** URLs the background load was asked for. */
  const loadsRequested = (): string[] =>
    fetchMock.mock.calls
      .map(([called]) => String(called))
      .filter((called) => called.startsWith(LOAD_URL))

  test("Record asks to load dividends and splits before going to the portfolio", async () => {
    mockPush.mockClear()
    const user = userEvent.setup()
    await readHoldings(user)

    await user.click(recordButton())

    await screen.findByRole("heading", { name: "Load dividends and splits?" })
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.getByText(/overall return/)).toBeInTheDocument()
    expect(
      screen.getByText(/increases the portfolio's cash balance/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/set the cash balance to 0, or to the cash your broker/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Only GROWTH is changed/)).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Load and View Portfolio" }),
    )

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/holdings/GROWTH"),
    )
    expect(loadsRequested()).toEqual([`${LOAD_URL}?asAt=${todayIso()}`])
  })

  test("a back-dated holding is loaded from its held-since date, which is sent with it", async () => {
    mockPush.mockClear()
    const user = userEvent.setup()
    await readHoldings(user)
    await user.type(screen.getByLabelText("Held since for AAPL"), "2016-02-03")

    await user.click(recordButton())
    await user.click(
      await screen.findByRole("button", { name: "Load and View Portfolio" }),
    )

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/holdings/GROWTH"),
    )
    expect(loadsRequested()).toEqual([`${LOAD_URL}?asAt=2016-02-03`])
    const aapl = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)[0].rows.find(
      (row) => row.assetId === "a-AAPL",
    )
    expect(aapl?.tradeDate).toBe("2016-02-03")
  })

  test("Skip goes to the portfolio without loading anything", async () => {
    mockPush.mockClear()
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(recordButton())

    await user.click(await screen.findByRole("button", { name: "Skip" }))

    expect(mockPush).toHaveBeenCalledWith("/holdings/GROWTH")
    expect(loadsRequested()).toEqual([])
  })

  test("a load that cannot start says so and stays, so the user can skip", async () => {
    mockPush.mockClear()
    backend.load = json({ message: "svc-event is down" }, 503)
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(recordButton())

    await user.click(
      await screen.findByRole("button", { name: "Load and View Portfolio" }),
    )

    expect(await screen.findByText(/svc-event is down/)).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument()
  })

  test("the done screen shows the count, the warnings and where to go next", async () => {
    mockPush.mockClear()
    backend.commits = [
      json({
        data: { trns: [{ id: "t-1" }, { id: "t-2" }] },
        warnings: ["Cash was not settled for AAPL"],
      }),
    ]
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(recordButton())

    await screen.findByRole("heading", { name: "Recorded" })
    expect(screen.getByText("2 transactions recorded.")).toBeInTheDocument()
    expect(
      screen.getByText("Cash was not settled for AAPL"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Load and View Portfolio" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: /holdings at this brokerage account/i }),
    ).toHaveAttribute("href", "/brokers/b-ibkr/holdings")
    expect(mockPush).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole("button", { name: "Import Another File" }),
    )
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
    expect(callsTo(READ_URL)).toBe(1)
  })

  test("a second screenshot gets its own upload id", async () => {
    const user = userEvent.setup()
    await readHoldings(user)
    await user.click(recordButton())
    await screen.findByRole("heading", { name: "Recorded" })
    await user.click(
      screen.getByRole("button", { name: "Import Another File" }),
    )

    await upload(user)
    await screen.findByRole("heading", { name: "Confirm what was read" })
    await user.click(recordButton())
    await waitFor(() => expect(callsTo(COMMIT_URL)).toBe(2))

    const [first, second] = bodiesSentTo<ConfirmedHoldings>(COMMIT_URL)
    expect(second.uploadId).not.toBe(first.uploadId)
  })
})

const BROKER_CSV = [
  "Trade Date,Action,Symbol,Shares,Price,Notes",
  "03/02/2024,Bought,AAPL,10,150.25,first",
  "04/02/2024,Sold,MSFT,2,400,",
  "25/02/2024,Gifted,TSLA,1,200,",
].join("\n")

const csvFile = (content: string, name = "trades.csv"): File =>
  new File([content], name, { type: "text/csv" })

/** Choose the IBKR account and Growth portfolio, upload a CSV and press Continue. */
async function uploadCsv(user: UserEvent, content: string): Promise<void> {
  renderImport()
  const read = screen.getByRole("button", { name: "Continue" })
  await chooseAccount(user, "gb-ibkr", "b-ibkr")
  await screen.findByRole("option", { name: /Growth/ })
  await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-1")
  await user.upload(
    screen.getByLabelText("Image or CSV file"),
    csvFile(content),
  )
  await waitFor(() => expect(read).toBeEnabled())
  await user.click(read)
}

/** The rows sent to the trn import, in Beancounter's column order. */
const importedRows = (): string[][] =>
  bodiesSentTo<{ row: string[] }>(TRN_IMPORT_URL).map((body) => body.row)

describe("<StatementImport /> CSV", () => {
  test("a CSV in another layout is mapped by suggestion, and only its header and samples are sent", async () => {
    const user = userEvent.setup()
    await uploadCsv(user, BROKER_CSV)

    await screen.findByRole("heading", { name: "Map the columns" })
    expect(callsTo(READ_URL)).toBe(0)
    const [sent] = bodiesSentTo<{ headers: string[]; samples: string[][] }>(
      CSV_MAPPING_URL,
    )
    expect(sent.headers).toEqual([
      "Trade Date",
      "Action",
      "Symbol",
      "Shares",
      "Price",
      "Notes",
    ])
    expect(sent.samples).toHaveLength(3)
    expect(
      await screen.findByLabelText("Beancounter column for Symbol"),
    ).toHaveValue("Code")
    expect(screen.getByLabelText("Beancounter column for Notes")).toHaveValue(
      "",
    )
  })

  test("a column the suggestion got wrong can be moved, and a type value it missed can be mapped", async () => {
    const user = userEvent.setup()
    await uploadCsv(user, BROKER_CSV)
    await screen.findByLabelText("Beancounter column for Notes")

    await user.selectOptions(
      screen.getByLabelText("Beancounter column for Notes"),
      "Comments",
    )
    expect(screen.getByText(/1 row will not be recorded/)).toBeInTheDocument()
    expect(screen.getByText('No type for "Gifted"')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText("Type for Gifted"), "ADD")

    await user.click(
      screen.getByRole("button", { name: "Record 3 Transactions" }),
    )

    await screen.findByRole("heading", { name: "Recorded" })
    const rows = importedRows()
    expect(rows).toHaveLength(3)
    expect(rows[0].slice(2, 5)).toEqual(["BUY", "US", "AAPL"])
    expect(rows[0][8]).toBe("2024-02-03")
    expect(rows[0][17]).toBe("first")
    expect(rows[0][19]).toBe("b-ibkr")
    expect(rows[2][2]).toBe("ADD")
    const [first] = bodiesSentTo<{ portfolio: { owner: { id: string } } }>(
      TRN_IMPORT_URL,
    )
    expect(first.portfolio.owner.id).toBe("owner-1")
    expect(
      screen.getByRole("button", { name: "Load and View Portfolio" }),
    ).toBeInTheDocument()
  })

  test("a second press of Continue while a CSV is read asks for one suggestion", async () => {
    const user = userEvent.setup()
    renderImport()
    const read = screen.getByRole("button", { name: "Continue" })
    await chooseAccount(user, "gb-ibkr", "b-ibkr")
    await screen.findByRole("option", { name: /Growth/ })
    await user.selectOptions(screen.getByLabelText("Portfolio"), "pf-1")
    await user.upload(
      screen.getByLabelText("Image or CSV file"),
      csvFile(BROKER_CSV),
    )
    await waitFor(() => expect(read).toBeEnabled())

    fireEvent.click(read)
    fireEvent.click(read)

    await screen.findByLabelText("Beancounter column for Symbol")
    expect(callsTo(CSV_MAPPING_URL)).toBe(1)
  })

  test("Record again after a dropped connection sends only the rows not yet sent", async () => {
    let imports = 0
    fetchMock.mockResponse((req) => {
      if (!req.url.includes(TRN_IMPORT_URL)) return respond(req)
      imports++
      return imports === 2
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(json("ok"))
    })
    const user = userEvent.setup()
    await uploadCsv(user, BROKER_CSV)
    await screen.findByLabelText("Type for Gifted")
    await user.selectOptions(screen.getByLabelText("Type for Gifted"), "ADD")

    const record = screen.getByRole("button", {
      name: "Record 3 Transactions",
    })
    await user.click(record)
    expect(
      await screen.findByText(/Beancounter could not be reached/),
    ).toBeInTheDocument()
    await user.click(record)

    await screen.findByRole("heading", { name: "Recorded" })
    expect(importedRows().map((row) => row[4])).toEqual([
      "AAPL",
      "MSFT",
      "MSFT",
      "TSLA",
    ])
  })

  test("an account that cannot be created records no CSV rows and says why", async () => {
    backend.createdAccount = json(
      { message: "Broker with name 'Interactive Brokers' already exists" },
      400,
    )
    const user = userEvent.setup()
    renderImport()
    await screen.findByRole("option", { name: "Charles Schwab" })
    await user.selectOptions(screen.getByLabelText("Brokerage"), "gb-ibkr")
    await user.selectOptions(
      screen.getByLabelText("Brokerage account"),
      "__NEW_ACCOUNT__",
    )
    await user.upload(
      screen.getByLabelText("Image or CSV file"),
      csvFile(BROKER_CSV),
    )
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await screen.findByLabelText("Type for Gifted")
    await user.selectOptions(screen.getByLabelText("Type for Gifted"), "ADD")
    await user.click(
      screen.getByRole("button", { name: "Record 3 Transactions" }),
    )

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Broker with name 'Interactive Brokers' already exists",
    )
    expect(callsTo(TRN_IMPORT_URL)).toBe(0)
  })

  test("Record waits for the required columns", async () => {
    const user = userEvent.setup()
    await uploadCsv(user, BROKER_CSV)
    await screen.findByLabelText("Beancounter column for Symbol")

    await user.selectOptions(
      screen.getByLabelText("Beancounter column for Symbol"),
      "",
    )

    expect(screen.getByText("Map a column to Code")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /^Record \d+ Transactions?$/ }),
    ).toBeDisabled()
  })

  test("when no suggestion comes back the columns can be mapped by hand", async () => {
    backend.csvMapping = json(
      { error: "Suggesting a mapping is not set up here." },
      503,
    )
    const user = userEvent.setup()
    await uploadCsv(user, BROKER_CSV)

    expect(
      await screen.findByText("Suggesting a mapping is not set up here."),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Beancounter column for Symbol")).toHaveValue(
      "",
    )
  })

  test("a file already in Beancounter's format is not sent for a suggestion", async () => {
    const header =
      "Batch,CallerId,Type,Market,Code,Name,CashAccount,CashCurrency,Date,Quantity,BaseRate,TradeCurrency,Price,Fees,PortfolioRate,TradeAmount,CashAmount,Comments"
    const row = "b1,c1,BUY,US,AAPL,,,USD,2024-02-03,10,,USD,150,0,,1500,-1500,"
    const user = userEvent.setup()
    await uploadCsv(user, `${header}\n${row}`)

    await screen.findByText(/already in Beancounter's format/)
    expect(callsTo(CSV_MAPPING_URL)).toBe(0)
    await user.click(
      screen.getByRole("button", { name: "Record 1 Transaction" }),
    )
    await screen.findByRole("heading", { name: "Recorded" })
    // Sent as it is, with the chosen brokerage account filled in where the
    // file names none.
    const sent = importedRows()[0]
    expect(sent.slice(0, 18)).toEqual(row.split(","))
    expect(sent[19]).toBe("b-ibkr")
  })

  test("dates are read in the format every row proves, whatever the suggestion said", async () => {
    backend.csvMapping = json({
      data: {
        columns: ["Date", "Type", "Code", "Quantity", "Price", null],
        typeValues: { Bought: "BUY", Sold: "SELL", Gifted: "ADD" },
        dateFormat: "MM/DD/YYYY",
        market: "US",
      },
    })
    const user = userEvent.setup()
    await uploadCsv(
      user,
      [
        "Trade Date,Action,Symbol,Shares,Price,Notes",
        "03/02/2024,Bought,AAPL,10,150,",
        "20/02/2024,Sold,AAPL,2,160,",
      ].join("\n"),
    )

    expect(
      await screen.findByText(/Dates read as DD\/MM\/YYYY: 20\/02\/2024/),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("button", { name: "Record 2 Transactions" }),
    )
    await screen.findByRole("heading", { name: "Recorded" })
    expect(importedRows().map((row) => row[8])).toEqual([
      "2024-02-03",
      "2024-02-20",
    ])
  })

  test("when every date fits either format, Record waits until the format is confirmed", async () => {
    const user = userEvent.setup()
    await uploadCsv(
      user,
      [
        "Trade Date,Action,Symbol,Shares,Price,Notes",
        "03/02/2024,Bought,AAPL,10,150,",
        "04/02/2024,Sold,AAPL,2,160,",
      ].join("\n"),
    )

    expect(
      await screen.findByText(/fits both DD\/MM\/YYYY and MM\/DD\/YYYY/),
    ).toBeInTheDocument()
    const record = screen.getByRole("button", { name: "Record 2 Transactions" })
    expect(record).toBeDisabled()

    await user.click(
      screen.getByRole("button", { name: "The dates are DD/MM/YYYY" }),
    )

    expect(record).toBeEnabled()
  })

  test("dates that contradict each other block Record", async () => {
    const user = userEvent.setup()
    await uploadCsv(
      user,
      [
        "Trade Date,Action,Symbol,Shares,Price,Notes",
        "20/02/2024,Bought,AAPL,10,150,",
        "2/21/2024,Sold,AAPL,2,160,",
      ].join("\n"),
    )

    expect(
      await screen.findByText(
        /20\/02\/2024 is day-first but 2\/21\/2024 is month-first/,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /^Record \d+ Transactions?$/ }),
    ).toBeDisabled()
  })
})
