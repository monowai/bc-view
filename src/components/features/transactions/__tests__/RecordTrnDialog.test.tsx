import React from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import RecordTrnDialog from "../RecordTrnDialog"
import { makePortfolio } from "@test-fixtures/beancounter"
import type { Portfolio } from "types/beancounter"

const mockUsePortfolios = jest.fn()
jest.mock("@hooks/usePortfolios", () => ({
  usePortfolioList: () => mockUsePortfolios(),
}))

// The forms are heavy and tested on their own: here only which one opened, on
// which portfolio, and that closing it closes the dialog.
interface FormProps {
  portfolio: Portfolio
  modalOpen: boolean
  setModalOpen: (open: boolean) => void
}
function MockForm({
  name,
  portfolio,
  modalOpen,
  setModalOpen,
}: FormProps & { name: string }): React.ReactElement {
  return (
    <div data-testid={`${name}-form`} data-open={modalOpen}>
      {portfolio.code}
      <button type="button" onClick={() => setModalOpen(false)}>
        close form
      </button>
    </div>
  )
}
jest.mock("../TradeInputForm", () => ({
  __esModule: true,
  default: (props: FormProps) => <MockForm name="trade" {...props} />,
}))
jest.mock("../CashInputForm", () => ({
  __esModule: true,
  default: (props: FormProps) => <MockForm name="cash" {...props} />,
}))

const MAIN = makePortfolio({ id: "p1", code: "MAIN", name: "Main" })
const KIDS = makePortfolio({ id: "p2", code: "KIDS", name: "Kids" })

const setPortfolios = (
  portfolios: Portfolio[],
  more: { isLoading?: boolean; error?: Error } = {},
): void => {
  mockUsePortfolios.mockReturnValue({
    portfolios,
    isLoading: false,
    error: undefined,
    ...more,
  })
}

beforeEach(() => mockUsePortfolios.mockReset())

describe("RecordTrnDialog", () => {
  it("opens the trade form on the only portfolio, with no prompt", () => {
    setPortfolios([MAIN])
    render(<RecordTrnDialog form="trade" onClose={jest.fn()} />)

    expect(screen.getByTestId("trade-form")).toHaveTextContent("MAIN")
    expect(screen.getByTestId("trade-form")).toHaveAttribute(
      "data-open",
      "true",
    )
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("opens the cash form on the only portfolio, with no prompt", () => {
    setPortfolios([MAIN])
    render(<RecordTrnDialog form="cash" onClose={jest.fn()} />)

    expect(screen.getByTestId("cash-form")).toHaveTextContent("MAIN")
    expect(screen.queryByTestId("trade-form")).not.toBeInTheDocument()
  })

  it("takes the one active portfolio when the others are archived", () => {
    setPortfolios([MAIN, { ...KIDS, active: false }])
    render(<RecordTrnDialog form="trade" onClose={jest.fn()} />)

    expect(screen.getByTestId("trade-form")).toHaveTextContent("MAIN")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("offers only the active portfolios to choose from", () => {
    const old = makePortfolio({ id: "p3", code: "OLD", name: "Old" })
    setPortfolios([MAIN, KIDS, { ...old, active: false }])
    render(<RecordTrnDialog form="trade" onClose={jest.fn()} />)

    expect(screen.getByRole("button", { name: /Main/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Kids/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Old/ })).toBeNull()
  })

  it("says there is no portfolio when every one is archived", () => {
    setPortfolios([{ ...MAIN, active: false }])
    render(<RecordTrnDialog form="trade" onClose={jest.fn()} />)

    expect(
      screen.getByRole("dialog", { name: "Record a trade" }),
    ).toHaveTextContent("You have no portfolio yet")
  })

  it("asks which portfolio when there are several, then opens the form on the one chosen", () => {
    setPortfolios([MAIN, KIDS])
    render(<RecordTrnDialog form="trade" onClose={jest.fn()} />)

    expect(
      screen.getByRole("dialog", { name: "Record a trade" }),
    ).toHaveTextContent("Which portfolio is it in?")
    expect(screen.queryByTestId("trade-form")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /Kids/ }))

    expect(screen.getByTestId("trade-form")).toHaveTextContent("KIDS")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("asks which portfolio for a cash movement too", () => {
    setPortfolios([MAIN, KIDS])
    render(<RecordTrnDialog form="cash" onClose={jest.fn()} />)

    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Record a cash movement" }),
      ).getByRole("button", { name: /Main/ }),
    )

    expect(screen.getByTestId("cash-form")).toHaveTextContent("MAIN")
  })

  it("closes when the prompt is cancelled", () => {
    const onClose = jest.fn()
    setPortfolios([MAIN, KIDS])
    render(<RecordTrnDialog form="trade" onClose={onClose} />)

    fireEvent.click(screen.getByRole("button", { name: /close/i }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId("trade-form")).not.toBeInTheDocument()
  })

  it("closes when the form closes", () => {
    const onClose = jest.fn()
    setPortfolios([MAIN])
    render(<RecordTrnDialog form="cash" onClose={onClose} />)

    fireEvent.click(screen.getByRole("button", { name: "close form" }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("says there is no portfolio yet, and links to adding one", () => {
    const onClose = jest.fn()
    setPortfolios([])
    render(<RecordTrnDialog form="trade" onClose={onClose} />)

    const dialog = screen.getByRole("dialog", { name: "Record a trade" })
    expect(dialog).toHaveTextContent("You have no portfolio yet")
    const add = within(dialog).getByRole("link", { name: "Add a portfolio" })
    expect(add).toHaveAttribute("href", "/portfolios/__NEW__")
    expect(screen.queryByTestId("trade-form")).not.toBeInTheDocument()

    fireEvent.click(add)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("waits for the portfolios rather than say there are none", () => {
    setPortfolios([], { isLoading: true })
    render(<RecordTrnDialog form="trade" onClose={jest.fn()} />)

    const dialog = screen.getByRole("dialog", { name: "Record a trade" })
    expect(dialog).toHaveTextContent("Loading…")
    expect(dialog).not.toHaveTextContent("no portfolio")
  })

  it("says so when the portfolios could not be loaded", () => {
    setPortfolios([], { error: new Error("down") })
    render(<RecordTrnDialog form="cash" onClose={jest.fn()} />)

    const dialog = screen.getByRole("dialog", {
      name: "Record a cash movement",
    })
    expect(dialog).toHaveTextContent("Could not load your portfolios")
    expect(dialog).not.toHaveTextContent("no portfolio yet")
  })
})
