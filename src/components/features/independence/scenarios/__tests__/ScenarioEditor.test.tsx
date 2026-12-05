import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import ScenarioEditor from "../ScenarioEditor"
import {
  makePayslipTemplate,
  makeWorkScenario,
} from "@test-fixtures/independence"

jest.mock("@components/features/independence/useIndependenceSettings", () => ({
  useIndependenceSettings: () => ({ settings: undefined }),
}))

// ScenarioContributions fetches the user's pension assets via SWR; stub it so
// the editor renders standalone.
jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({ data: undefined, error: undefined, mutate: jest.fn() }),
  mutate: jest.fn(),
}))

// The category editor reports back whether the work plan has categories and
// when one changed; drive both from buttons.
jest.mock(
  "@components/features/independence/scenarios/ScenarioExpenses",
  () => ({
    __esModule: true,
    default: (props: {
      onCategorisedChange: (categorised: boolean) => void
      onChanged: () => void
    }) => (
      <>
        <button onClick={() => props.onCategorisedChange(true)}>
          categorise
        </button>
        <button onClick={() => props.onChanged()}>changed</button>
      </>
    ),
  }),
)

const scenario = makeWorkScenario({ id: "ws1" })

const noop = async (): Promise<void> => {}

describe("ScenarioEditor", () => {
  it("hydrates the form from the scenario on first open (not zeros)", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    expect(screen.getByDisplayValue("7500")).toBeInTheDocument()
    expect(screen.getByDisplayValue("5100")).toBeInTheDocument()
    expect(screen.getByDisplayValue("700")).toBeInTheDocument()
    expect(screen.getByDisplayValue("300")).toBeInTheDocument()
    // allocation stored as fraction, edited as percent
    expect(screen.getByDisplayValue("80")).toBeInTheDocument()
  })

  it("labels the income as gross and says compulsory contributions come off", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    expect(screen.getByText("Gross Monthly Income")).toBeInTheDocument()
    expect(
      screen.getByText(/compulsory pension contributions/),
    ).toBeInTheDocument()
  })

  it("renders Currency as a dropdown set to the scenario currency", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    const currency = screen.getByRole("combobox", { name: /currency/i })
    expect(currency).toHaveValue("SGD")
  })

  it("defaults a new scenario currency to the supplied plan currency", () => {
    render(
      <ScenarioEditor
        scenario={null}
        defaultCurrency="SGD"
        onSave={noop}
        onClose={() => {}}
      />,
    )
    const currency = screen.getByRole("combobox", { name: /currency/i })
    expect(currency).toHaveValue("SGD")
  })

  it("shows Monthly Expenses as the categories' total once there are any", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    const expenses = screen.getByLabelText("Monthly Expenses")
    expect(expenses).not.toHaveAttribute("readonly")

    fireEvent.click(screen.getByText("categorise"))

    expect(expenses).toHaveAttribute("readonly")
    expect(screen.getByText(/From categories/)).toBeInTheDocument()
  })

  it("re-reads the server's total after a category changes", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: { scenario: { ...scenario, workingExpensesMonthly: 650 } },
          }),
      }),
    ) as jest.Mock
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )

    fireEvent.click(screen.getByText("changed"))

    expect(await screen.findByDisplayValue("650")).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/independence/work-scenarios/ws1",
    )
  })

  it("says so when the server's total cannot be re-read", async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new Error("offline")),
    ) as jest.Mock
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )

    fireEvent.click(screen.getByText("changed"))

    expect(
      await screen.findByText(/Monthly Expenses could not be refreshed/),
    ).toBeInTheDocument()
  })

  it("says so when the server refuses to return the total", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500 }),
    ) as jest.Mock
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )

    fireEvent.click(screen.getByText("changed"))

    expect(
      await screen.findByText(/Monthly Expenses could not be refreshed/),
    ).toBeInTheDocument()
  })

  it("keeps Expenses and Pensions on their own tabs", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      "scenario-panel-details",
    )

    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))

    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      "scenario-panel-expenses",
    )
    expect(screen.queryByLabelText("Monthly Expenses")).not.toBeVisible()
  })

  it("opens the Expenses tab from Set by category", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Set by category" }))
    expect(screen.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("asks a new work plan to be saved before it takes categories", () => {
    render(<ScenarioEditor scenario={null} onSave={noop} onClose={() => {}} />)
    expect(
      screen.getByText("Save first to set it by category"),
    ).toBeInTheDocument()
    expect(screen.queryByText("categorise")).not.toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Expenses" })).toBeDisabled()
  })
  describe("payslip template", () => {
    const withTemplate = makeWorkScenario({
      id: "ws1",
      payslipTemplate: makePayslipTemplate({
        payDay: 25,
        grossSalary: 6000,
        tax: 500,
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
      }),
    })

    it("shows the work plan's payslip", () => {
      render(
        <ScenarioEditor
          scenario={withTemplate}
          onSave={noop}
          onClose={() => {}}
        />,
      )
      expect(screen.getByLabelText("Pay day")).toHaveValue(25)
      expect(screen.getByLabelText("Payslip gross")).toHaveValue("6000")
      expect(screen.getByLabelText("Payslip tax")).toHaveValue("500")
      expect(screen.getByLabelText("Payslip portfolio")).toBeInTheDocument()
      expect(screen.getByLabelText("Payslip pay into")).toBeInTheDocument()
    })

    const putCalls = (): unknown[][] =>
      (global.fetch as jest.Mock).mock.calls.filter(
        (c) => (c[1] as RequestInit | undefined)?.method === "PUT",
      )

    beforeEach(() => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({}),
      }) as unknown as typeof fetch
    })

    it("PUTs the edited template, without its pay date, and saves the work plan", async () => {
      const onSave = jest.fn().mockResolvedValue(undefined)
      render(
        <ScenarioEditor
          scenario={withTemplate}
          onSave={onSave}
          onClose={() => {}}
        />,
      )
      fireEvent.change(screen.getByLabelText("Pay day"), {
        target: { value: "15" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(onSave).toHaveBeenCalled())
      expect(putCalls()).toHaveLength(1)
      const [url, init] = putCalls()[0] as [string, RequestInit]
      expect(url).toBe("/api/independence/work-scenarios/ws1/payslip-template")
      expect(JSON.parse(String(init.body))).toEqual({
        payDay: 15,
        grossSalary: 6000,
        tax: 500,
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
      })
      expect(onSave.mock.calls[0][0]).not.toHaveProperty("payslipTemplate")
    })

    it("sends no template PUT after an unrelated edit", async () => {
      const onSave = jest.fn().mockResolvedValue(undefined)
      render(
        <ScenarioEditor
          scenario={withTemplate}
          onSave={onSave}
          onClose={() => {}}
        />,
      )
      fireEvent.change(screen.getByLabelText("Gross Monthly Income"), {
        target: { value: "8000" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(onSave).toHaveBeenCalled())
      expect(onSave.mock.calls[0][0].workingIncomeMonthly).toBe(8000)
      expect(onSave.mock.calls[0][0]).not.toHaveProperty("payslipTemplate")
      expect(putCalls()).toEqual([])
    })

    it("shows the refused template and keeps the work plan unsaved", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        statusText: "Bad Request",
        json: () => Promise.resolve({ message: "payDay must be 1-31" }),
        text: () => Promise.resolve('{"message":"payDay must be 1-31"}'),
      }) as unknown as typeof fetch
      const onSave = jest.fn().mockResolvedValue(undefined)
      render(
        <ScenarioEditor
          scenario={withTemplate}
          onSave={onSave}
          onClose={() => {}}
        />,
      )
      fireEvent.change(screen.getByLabelText("Payslip tax"), {
        target: { value: "600" },
      })
      fireEvent.blur(screen.getByLabelText("Payslip tax"))
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      expect(await screen.findByText(/payDay must be 1-31/)).toBeInTheDocument()
      expect(onSave).not.toHaveBeenCalled()
    })

    it("asks for a portfolio and pay-into account before saving the template", async () => {
      const onSave = jest.fn().mockResolvedValue(undefined)
      render(
        <ScenarioEditor
          scenario={withTemplate}
          onSave={onSave}
          onClose={() => {}}
        />,
      )
      fireEvent.change(screen.getByLabelText("Payslip portfolio"), {
        target: { value: "" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      expect(
        await screen.findByText(
          /portfolio and account the payslip is paid into/,
        ),
      ).toBeInTheDocument()
      expect(putCalls()).toEqual([])
      expect(onSave).not.toHaveBeenCalled()
    })

    it("says saving a payslip sets it when the work plan has none", () => {
      render(
        <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
      )
      expect(screen.getByText(/Saving a payslip sets it/)).toBeInTheDocument()
      expect(screen.queryByLabelText("Pay day")).not.toBeInTheDocument()
    })
  })
})
