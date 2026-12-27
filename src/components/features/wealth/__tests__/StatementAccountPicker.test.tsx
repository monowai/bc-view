import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import StatementAccountPicker, {
  type AccountChoice,
} from "../StatementAccountPicker"
import type { Portfolio } from "types/beancounter"
import type { SettlementAccountOption } from "@components/features/transactions/SettlementAccountSelect"
import { makePortfolio } from "@test-fixtures/beancounter"

let portfolios: Portfolio[]
let holding: string
let accountOptions: SettlementAccountOption[]
jest.mock("@components/features/independence/PayslipAccountSelects", () => ({
  ...jest.requireActual(
    "@components/features/independence/PayslipAccountSelects",
  ),
  usePayslipAccounts: () => ({
    portfolios,
    accountOptions,
    cashOptions: [],
  }),
  useHoldingPortfolioId: (id?: string) => (id ? holding : ""),
}))

const live = makePortfolio({ id: "live", code: "LIVE" })
const other = makePortfolio({ id: "other", code: "OTHER" })
const archived = makePortfolio({ id: "old", code: "OLD", active: false })

function Picker({
  start = { portfolioId: "", cashAssetId: "" },
  fixed = false,
}: {
  start?: AccountChoice
  fixed?: boolean
}): React.ReactElement {
  const [value, setValue] = React.useState(start)
  return (
    <>
      <StatementAccountPicker
        currency="SGD"
        value={value}
        fixed={fixed}
        onChange={setValue}
      />
      <output>{value.portfolioId}</output>
    </>
  )
}
const chooseAccount = (): void => {
  fireEvent.change(screen.getByLabelText("Account"), {
    target: { value: "bank1" },
  })
}

describe("StatementAccountPicker", () => {
  beforeEach(() => {
    holding = ""
    accountOptions = [
      { value: "bank1", label: "Everyday (SGD)", currency: "SGD" },
    ]
  })

  it("names an account by its code too, as holdings do", () => {
    portfolios = [live]
    accountOptions = [
      {
        value: "bank1",
        code: "UOB",
        label: "Cash Savings (SGD)",
        currency: "SGD",
      },
      { value: "bank2", code: "WISE", label: "Wise (SGD)", currency: "SGD" },
      { value: "bank3", code: "SG", label: "Everyday (SGD)", currency: "SGD" },
    ]
    render(<Picker />)

    expect(
      screen.getByRole("option", { name: "UOB: Cash Savings (SGD)" }),
    ).toBeVisible()
    expect(screen.getByRole("option", { name: "Wise (SGD)" })).toBeVisible()
    expect(
      screen.getByRole("option", { name: "SG: Everyday (SGD)" }),
    ).toBeVisible()
  })

  it("says when there is no account in the statement's currency", () => {
    portfolios = [live]
    accountOptions = [{ value: "b", label: "Overseas (USD)", currency: "USD" }]
    render(<Picker />)

    expect(screen.getByText(/no cash account in SGD/)).toBeVisible()
  })

  it("takes the one portfolio in use, though another is archived", () => {
    portfolios = [live, archived]
    render(<Picker />)
    chooseAccount()

    expect(screen.queryByLabelText("Portfolio")).toBeNull()
    expect(screen.getByRole("status")).toHaveTextContent("live")
  })

  it("suggests the portfolio holding the account, never an archived one", () => {
    portfolios = [live, other, archived]
    holding = "other"
    const { unmount } = render(<Picker />)
    chooseAccount()
    expect(screen.getByLabelText("Portfolio")).toHaveValue("other")
    unmount()

    holding = "old"
    render(<Picker />)
    chooseAccount()
    expect(screen.getByLabelText("Portfolio")).toHaveValue("")
    expect(screen.queryByRole("option", { name: /OLD/ })).toBeNull()
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("still names a recorded statement's portfolio once it is archived", () => {
    portfolios = [live, archived]
    render(
      <Picker start={{ portfolioId: "old", cashAssetId: "bank1" }} fixed />,
    )

    expect(screen.getByLabelText("Portfolio")).toHaveValue("old")
  })
})
