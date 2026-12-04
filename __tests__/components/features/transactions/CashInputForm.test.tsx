import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSwr from "swr"
import CashInputForm from "@components/features/transactions/CashInputForm"
import { postFxRates } from "@utils/api/client/fx"
import { postData } from "@components/ui/DropZone"
import { Portfolio } from "types/beancounter"

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn(),
}))

jest.mock("@lib/formatters", () => ({
  ...jest.requireActual("@lib/formatters"),
  todayIso: () => "2026-02-03",
}))

jest.mock("@components/ui/DropZone", () => ({
  postData: jest.fn(),
}))

jest.mock("@utils/api/client/fx", () => ({
  postFxRates: jest.fn(() => Promise.resolve({ ok: false })),
}))

const portfolio = {
  id: "p1",
  code: "PF1",
  name: "Main",
  currency: { code: "USD" },
} as unknown as Portfolio

const currencies = { data: [{ code: "USD" }, { code: "EUR" }] }

const bankAccounts = {
  data: {
    a1: {
      id: "a1",
      code: "EURBANK",
      displayCode: "EURBANK",
      name: "Euro Bank",
      market: { code: "PRIVATE" },
      accountingType: { currency: { code: "EUR" } },
    },
  },
}

const renderForm = async (
  initialType?: string,
  accounts: object = { data: {} },
): Promise<HTMLElement> => {
  ;(useSwr as unknown as jest.Mock).mockImplementation((key: string) => ({
    data: key.includes("currencies")
      ? currencies
      : key.includes("category=ACCOUNT")
        ? accounts
        : { data: {} },
    isLoading: false,
  }))
  const { container } = render(
    <CashInputForm
      portfolio={portfolio}
      modalOpen={true}
      setModalOpen={jest.fn()}
      initialType={initialType}
    />,
  )
  await act(async () => {})
  return container
}

const labelledField = (label: string): HTMLElement =>
  screen.getByText(label).parentElement as HTMLElement

describe("CashInputForm", () => {
  beforeEach(() => (postData as jest.Mock).mockReset())

  it("renders the cash form", async () => {
    const container = await renderForm()
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("renders the FX form", async () => {
    const container = await renderForm("FX")
    expect(container.innerHTML).toMatchSnapshot()
  })

  it("binds fees, tax and comments to the form", async () => {
    await renderForm()
    const fees = labelledField("Fees").querySelector("input")!
    const tax = labelledField("Tax").querySelector("input")!
    const comments = labelledField("Comments").querySelector("input")!
    fireEvent.change(fees, { target: { value: "5" } })
    fireEvent.blur(fees)
    fireEvent.change(tax, { target: { value: "7" } })
    fireEvent.blur(tax)
    fireEvent.change(comments, { target: { value: "memo" } })
    await act(async () => {})
    expect(fees).toHaveValue("5")
    expect(tax).toHaveValue("7")
    expect(comments).toHaveValue("memo")
  })

  it("binds the trade date to the form", async () => {
    await renderForm()
    const date = labelledField("Trade date").querySelector(
      "input",
    ) as HTMLInputElement
    fireEvent.change(date, { target: { value: "2026-01-15" } })
    await act(async () => {})
    expect(date).toHaveValue("2026-01-15")
  })

  it("names the dialog after the chosen type", async () => {
    await renderForm()
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Deposit cash")
    fireEvent.click(screen.getByRole("radio", { name: "FX" }))
    await act(async () => {})
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Exchange currency")
    expect(screen.getByText("From")).toBeInTheDocument()
    expect(screen.getByText("To")).toBeInTheDocument()
  })

  it("keeps the trade date in the same place for every type", async () => {
    await renderForm()
    const before = labelledField("Trade date")
    fireEvent.click(screen.getByRole("radio", { name: "Withdrawal" }))
    await act(async () => {})
    expect(labelledField("Trade date")).toBe(before)
  })

  it("reads the amount back in the button bar", async () => {
    await renderForm()
    const amount = labelledField("Amount").querySelector("input")!
    fireEvent.change(amount, { target: { value: "250" } })
    fireEvent.blur(amount)
    await act(async () => {})
    expect(screen.getByTestId("trn-summary")).toHaveTextContent("Deposit")
    expect(screen.getByTestId("trn-summary")).toHaveTextContent("250.00")
  })

  it("a cleared amount reads back nothing, not its first digit", async () => {
    await renderForm()
    const amount = labelledField("Amount").querySelector("input")!
    fireEvent.focus(amount)
    for (const typed of ["2", "25", "2", ""]) {
      fireEvent.change(amount, { target: { value: typed } })
    }
    fireEvent.blur(amount)
    await act(async () => {})
    expect(screen.queryByTestId("trn-summary")).not.toBeInTheDocument()
  })

  it("goes back to the market rate after a typed buy amount", async () => {
    ;(postFxRates as jest.Mock).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ data: { rates: { "USD:EUR": { rate: 0.5 } } } }),
    })
    await renderForm("FX")
    const to = labelledField("To").querySelector("select")!
    fireEvent.change(to, { target: { value: "EUR" } })
    await act(async () => {})
    const sell = labelledField("Sell amount").querySelector("input")!
    fireEvent.change(sell, { target: { value: "100" } })
    fireEvent.blur(sell)
    await act(async () => {})
    const buy = labelledField("Buy amount").querySelector("input")!
    expect(buy).toHaveValue("50")
    fireEvent.change(buy, { target: { value: "48" } })
    fireEvent.blur(buy)
    await act(async () => {})
    expect(buy).toHaveValue("48")
    fireEvent.click(screen.getByRole("button", { name: "Use market rate" }))
    await act(async () => {})
    expect(buy).toHaveValue("50")
  })

  it("says when the market rate cannot be fetched", async () => {
    ;(postFxRates as jest.Mock).mockResolvedValue({ ok: false })
    await renderForm("FX")
    const sell = labelledField("Sell amount").querySelector("input")!
    fireEvent.change(sell, { target: { value: "100" } })
    fireEvent.blur(sell)
    await act(async () => {})
    expect(
      screen.getByText("Market rate unavailable. Enter the amount received."),
    ).toBeInTheDocument()
  })

  it("posts an exchange into an account in the account's currency", async () => {
    ;(postData as jest.Mock).mockResolvedValue({ ok: true })
    await renderForm("FX", bankAccounts)
    const to = labelledField("To").querySelector("select")!
    fireEvent.change(to, { target: { value: "EURBANK" } })
    await act(async () => {})
    const buy = labelledField("Buy amount").querySelector("input")!
    fireEvent.change(buy, { target: { value: "90" } })
    fireEvent.blur(buy)
    await act(async () => {})
    fireEvent.click(screen.getByRole("button", { name: "Submit" }))
    await act(async () => {})
    const row: string[] = (postData as jest.Mock).mock.calls[0][2]
    expect(row[3]).toBe("PRIVATE")
    expect(row[4]).toBe("EURBANK")
    expect(row[11]).toBe("EUR")
  })

  it("posts once while a submit is in flight", async () => {
    ;(postData as jest.Mock).mockReturnValue(new Promise(() => {}))
    await renderForm()
    const submit = screen.getByRole("button", { name: "Submit" })
    fireEvent.click(submit)
    await act(async () => {})
    fireEvent.click(submit)
    await act(async () => {})
    expect(postData).toHaveBeenCalledTimes(1)
  })
})
