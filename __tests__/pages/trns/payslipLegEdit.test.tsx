import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSWR from "swr"
import Trades from "@pages/trns/trades/[...trades]"

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  query: { trades: ["edit", "p1", "t1"] } as Record<string, unknown>,
  isReady: true,
}

jest.mock("next/router", () => ({ useRouter: () => mockRouter }))
jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn(),
}))
jest.mock("@auth0/nextjs-auth0/client", () => ({
  withPageAuthRequired: (Component: React.ComponentType) => Component,
}))
jest.mock("@components/features/independence/PayslipEditor", () => ({
  __esModule: true,
  default: ({ batch, payDate }: { batch: string; payDate: string }) => (
    <div>
      payslip {batch} {payDate}
    </div>
  ),
}))
jest.mock("@components/features/transactions/TradeInputForm", () => ({
  __esModule: true,
  default: () => <div>trade form</div>,
}))
jest.mock("@components/features/transactions/FxEditModal", () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock("@components/features/transactions/SubAccountTrnEditModal", () => ({
  __esModule: true,
  default: () => <div>sub-account form</div>,
}))

const serve = (data: object): void => {
  ;(useSWR as jest.Mock).mockReturnValue({
    data: { data: [data] },
    isLoading: false,
    error: undefined,
    mutate: jest.fn(),
  })
}

const leg = (overrides: object): object => ({
  id: "t1",
  callerRef: { provider: "PAYSLIP", batch: "ps-1", callerId: "2026-11-25-1" },
  trnType: "INCOME",
  status: "SETTLED",
  tradeDate: "2026-11-27",
  portfolio: { id: "p1", code: "SGD" },
  asset: { id: "cash", code: "SGD", name: "SGD", market: { code: "CASH" } },
  ...overrides,
})

describe("editing a payslip leg", () => {
  it("opens its payslip by batch and pay date instead of the trade form", () => {
    serve(leg({}))
    render(<Trades />)
    // The pay date comes from the caller id, not the (amended) trade date.
    expect(screen.getByText("payslip ps-1 2026-11-25")).toBeInTheDocument()
    expect(screen.queryByText("trade form")).not.toBeInTheDocument()
  })

  it("opens the payslip from its CPF leg, not the sub-account form", () => {
    serve(
      leg({
        trnType: "ADD",
        callerRef: {
          provider: "PAYSLIP",
          batch: "ps-1",
          callerId: "2026-11-25-4",
        },
        subAccounts: { OA: 100 },
      }),
    )
    render(<Trades />)
    expect(screen.getByText("payslip ps-1 2026-11-25")).toBeInTheDocument()
    expect(screen.queryByText("sub-account form")).not.toBeInTheDocument()
  })
})
