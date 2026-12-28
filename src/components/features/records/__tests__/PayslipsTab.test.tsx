import React from "react"
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import type { Payslip } from "types/beancounter"
import { payslipKey, payslipsKey } from "@utils/api/client/payslips"
import { makePayslip } from "@test-fixtures/payslip"
import PayslipsTab from "../PayslipsTab"

// The dialog loads its own data; amending is the records page's subject.
jest.mock("@components/features/independence/PayslipModal", () => ({
  __esModule: true,
  default: () => null,
}))

const MARKER = "Awaiting your acceptance"
const PROPOSED = makePayslip({
  batch: "rp-1",
  payDate: "2026-12-25",
  tradeDate: "2026-12-25",
  status: "PROPOSED",
})
const SETTLED = makePayslip({
  batch: "ps-0",
  payDate: "2026-11-25",
  tradeDate: "2026-11-25",
})
const SETTLE_URL = `${payslipKey("rp-1", "2026-12-25")}/settle`

interface Reply {
  status: number
  body: unknown
}

/** What svc-data holds, and how it answers the next settle. */
let payslips: Payslip[]
let settle: () => Promise<Reply>
let settleCalls: number

const json = ({ status, body }: Reply): unknown => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
})

function renderTab(): void {
  render(
    // A cache of its own, so no test reads another's answers.
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <PayslipsTab />
    </SWRConfig>,
  )
}

/** The table's rows under its header, once the payslips have arrived. */
async function bodyRows(): Promise<HTMLElement[]> {
  await screen.findByRole("table")
  return screen.getAllByRole("row").slice(1)
}

const acceptButton = (): HTMLElement =>
  screen.getByRole("button", { name: /^Accept/ })

beforeEach(() => {
  payslips = [PROPOSED, SETTLED]
  settleCalls = 0
  settle = () => {
    payslips = [{ ...PROPOSED, status: "SETTLED" }, SETTLED]
    return Promise.resolve({ status: 200, body: { data: payslips[0] } })
  }
  global.fetch = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === SETTLE_URL && init?.method === "POST") {
        settleCalls += 1
        return json(await settle())
      }
      return json(
        url === payslipsKey
          ? { status: 200, body: { data: payslips } }
          : { status: 200, body: { data: [] } },
      )
    },
  ) as unknown as typeof fetch
})

describe("payslips tab: a payslip waiting for its owner", () => {
  it("marks only the payslip still to be accepted, and offers to accept it", async () => {
    renderTab()

    const [proposed, settled] = await bodyRows()
    expect(within(proposed).getByText(MARKER)).toBeInTheDocument()
    expect(
      within(proposed).getByRole("button", { name: /^Accept payslip/ }),
    ).toBeEnabled()
    expect(within(settled).queryByText(MARKER)).not.toBeInTheDocument()
    expect(
      within(settled).queryByRole("button", { name: /^Accept/ }),
    ).not.toBeInTheDocument()
    // Either can still be opened for amending.
    expect(
      screen.getAllByRole("button", { name: /^Edit payslip/ }),
    ).toHaveLength(2)
  })

  it("turns the row settled once it is accepted", async () => {
    let finish: (reply: Reply) => void = () => {}
    const settled = settle
    settle = () =>
      new Promise<Reply>((resolve) => {
        finish = resolve
      })
    renderTab()
    await bodyRows()

    fireEvent.click(acceptButton())

    // No second click while the first is on its way.
    await waitFor(() => expect(acceptButton()).toBeDisabled())
    expect(acceptButton()).toHaveTextContent("Accepting…")
    fireEvent.click(acceptButton())
    expect(settleCalls).toBe(1)

    finish(await settled())

    await waitFor(() =>
      expect(screen.queryByText(MARKER)).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByRole("button", { name: /^Accept/ }),
    ).not.toBeInTheDocument()
    expect(await bodyRows()).toHaveLength(2)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says what accepting left in doubt, and reads the payslips again once that is read", async () => {
    const doubt = "Trade s1 may already have cash legs; no cash was changed"
    const settled = settle
    settle = async () => {
      const { status, body } = await settled()
      return { status, body: { ...(body as object), warnings: [doubt] } }
    }
    renderTab()
    await bodyRows()

    fireEvent.click(acceptButton())

    expect(await screen.findByText(doubt)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Accept/ }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Done" }))

    await waitFor(() =>
      expect(screen.queryByText(MARKER)).not.toBeInTheDocument(),
    )
    expect(screen.queryByText(doubt)).not.toBeInTheDocument()
  })

  it("keeps the row waiting and says why when a leg cannot settle yet, then lets them retry", async () => {
    const settled = settle
    settle = () =>
      Promise.resolve({
        status: 400,
        body: { message: "A payslip cannot settle before its trade date." },
      })
    renderTab()
    await bodyRows()

    fireEvent.click(acceptButton())

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A payslip cannot settle before its trade date.",
    )
    expect(screen.getByText(MARKER)).toBeInTheDocument()
    expect(acceptButton()).toBeEnabled()

    settle = settled
    fireEvent.click(acceptButton())

    await waitFor(() =>
      expect(screen.queryByText(MARKER)).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})
