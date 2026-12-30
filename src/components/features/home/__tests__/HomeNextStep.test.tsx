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
import { portfoliosKey } from "@utils/api/fetchHelper"
import {
  independencePlansKey,
  independenceSettingsKey,
  spendStatementsKey,
  workScenariosKey,
} from "@utils/api/client/independence"
import {
  payslipKey,
  payslipsKey,
  recurringPayslipKey,
} from "@utils/api/client/payslips"
import { proposedCountKey } from "@utils/api/client/trns"
import { formatDate, formatMoney } from "@utils/formatters"
import {
  makeIndependenceSettings,
  makeJourney,
  makeSpendMonthSummary,
  makeWorkScenario,
} from "@test-fixtures/independence"
import { makePayslip } from "@test-fixtures/payslip"
import { makePortfolio } from "@test-fixtures/portfolio"
import HomeNextStep from "../HomeNextStep"

jest.mock("@contexts/RegistrationContext", () => ({
  useRegistration: () => ({ isRegistered: true }),
}))

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false, toggleHideValues: jest.fn() }),
}))

// Each panel's answer is its own subject; here only what it needs from the
// user matters, so both answers stay on their way.
jest.mock("../useHomeWealth", () => ({
  useHomeWealth: () => ({
    netWorth: undefined,
    failed: false,
    symbol: "",
    holdingsHref: "/holdings",
  }),
}))

jest.mock("../useHomeIndependence", () => ({
  useHomeIndependence: () => ({
    projection: null,
    neverSell: false,
    failed: false,
    test: null,
  }),
}))

const PAY_DATE = "2026-12-25"
const PROPOSED = makePayslip({
  batch: "rp-1",
  payDate: PAY_DATE,
  tradeDate: PAY_DATE,
  currency: "SGD",
  grossSalary: 6000,
  tax: 500,
  netPay: 4300,
  status: "PROPOSED",
})
const EARLIER = makePayslip({ batch: "ps-0", payDate: "2026-11-25" })
const SETTLE_URL = `${payslipKey("rp-1", PAY_DATE)}/settle`
const COUNT_WITHOUT_PAYSLIPS = `${proposedCountKey}?excludeProvider=PAYSLIP`
const TITLE = `Confirm your payslip for ${formatDate(PAY_DATE, { day: "numeric", month: "long" })}`

/** As the page shows it: the DOM query reads a no-break space as a space. */
const money = (amount: number): string =>
  formatMoney(amount, "SGD").replace(/\u00a0/g, " ")

interface Reply {
  status: number
  body: unknown
}

/** What the services hold: the payslips, and how the next settle is answered. */
let payslips: Payslip[]
let settle: () => Promise<Reply>
let settleCalls: number

const json = ({ status, body }: Reply): unknown => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
})

/** A set-up user on a recurring payslip, as each endpoint answers. */
function answer(url: string): unknown {
  const path = url.split("?")[0]
  if (url === COUNT_WITHOUT_PAYSLIPS) return { count: 0 }
  // The whole count holds the payslip's four legs.
  if (url === proposedCountKey) return { count: 4 }
  if (path === payslipsKey) return { data: payslips }
  if (url === portfoliosKey) return { data: [makePortfolio()] }
  if (path === recurringPayslipKey)
    return {
      data: {
        id: "rec-1",
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
        grossSalary: 6000,
        tax: 500,
        dayOfMonth: 25,
        nextPayDate: "2027-01-25",
      },
    }
  if (path === workScenariosKey) return { data: [makeWorkScenario()] }
  if (path === spendStatementsKey) return { data: [] }
  if (path === "/api/independence/spend/sheets")
    return { currency: "SGD", data: [makeSpendMonthSummary()] }
  if (path === independencePlansKey)
    return {
      data: [
        makeJourney({
          phases: JSON.stringify([{ planId: "plan-1", fromAge: 60 }]),
        }),
      ],
    }
  if (path === independenceSettingsKey)
    return makeIndependenceSettings({
      yearOfBirth: 1980,
      monthOfBirth: 6,
      targetIndependenceAge: 60,
      lifeExpectancy: 90,
    })
  return undefined
}

function renderHome(): void {
  render(
    // A cache of its own, so no test reads another's answers.
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <HomeNextStep greeting="Welcome back" />
    </SWRConfig>,
  )
}

const independence = (): ReturnType<typeof within> =>
  within(screen.getByRole("region", { name: "Independence" }))

const acceptButton = (): HTMLElement =>
  independence().getByRole("button", { name: /Accept/ })

beforeEach(() => {
  payslips = [PROPOSED, EARLIER]
  settleCalls = 0
  settle = () => {
    payslips = [{ ...PROPOSED, status: "SETTLED" }, EARLIER]
    return Promise.resolve({ status: 200, body: { data: payslips[0] } })
  }
  global.fetch = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === SETTLE_URL && init?.method === "POST") {
        settleCalls += 1
        return json(await settle())
      }
      const body = answer(url)
      return json(
        body === undefined
          ? { status: 404, body: { message: `No answer for ${url}` } }
          : { status: 200, body },
      )
    },
  ) as unknown as typeof fetch
})

describe("home: a payslip recorded for the owner", () => {
  it("asks them to confirm it, saying what was worked out", async () => {
    renderHome()

    expect(await screen.findByText(TITLE)).toBeInTheDocument()
    expect(
      independence().getByText(
        `We worked out ${money(6000)} gross, ${money(500)} tax and ${money(4300)} net pay. It stays out of your totals until you accept it.`,
      ),
    ).toBeInTheDocument()
    expect(acceptButton()).toBeEnabled()
    expect(
      independence().getByRole("link", { name: "Review" }),
    ).toHaveAttribute("href", "/records")
  })

  it("does not ask about its legs again as transactions to review", async () => {
    renderHome()

    await screen.findByText(TITLE)
    const wealth = within(screen.getByRole("region", { name: "Wealth" }))
    expect(wealth.getByText("Nothing needed here.")).toBeInTheDocument()
    expect(wealth.queryByText(/we found for you/)).not.toBeInTheDocument()
  })

  it("takes the payslip off the page once it is accepted", async () => {
    let finish: (reply: Reply) => void = () => {}
    const settled = settle
    settle = () =>
      new Promise<Reply>((resolve) => {
        finish = resolve
      })
    renderHome()
    await screen.findByText(TITLE)

    fireEvent.click(acceptButton())

    // No second click while the first is on its way.
    await waitFor(() => expect(acceptButton()).toBeDisabled())
    expect(acceptButton()).toHaveTextContent("Accepting…")
    fireEvent.click(acceptButton())
    expect(settleCalls).toBe(1)

    finish(await settled())

    await waitFor(() =>
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument(),
    )
    expect(independence().getByText("Nothing needed here.")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("keeps the payslip and says why when it could not be accepted, then lets them retry", async () => {
    const settled = settle
    settle = () =>
      Promise.resolve({
        status: 409,
        body: { message: "This payslip changed. Review it first." },
      })
    renderHome()
    await screen.findByText(TITLE)

    fireEvent.click(acceptButton())

    expect(await independence().findByRole("alert")).toHaveTextContent(
      "This payslip changed. Review it first.",
    )
    expect(screen.getByText(TITLE)).toBeInTheDocument()
    expect(acceptButton()).toBeEnabled()

    settle = settled
    fireEvent.click(acceptButton())

    await waitFor(() =>
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})
