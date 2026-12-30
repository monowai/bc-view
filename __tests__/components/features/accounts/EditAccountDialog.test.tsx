import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import useSWR, { SWRConfig } from "swr"
import EditAccountDialog from "@components/features/accounts/EditAccountDialog"
import type { PolicyAssumptions } from "@lib/independence/policyAssumptions"
import { makeAsset } from "@test-fixtures/beancounter"

jest.mock("swr", () => ({
  __esModule: true,
  ...jest.requireActual("swr"),
  default: jest.fn(),
}))
// svc-data's countries, without going through the mocked SWR.
jest.mock("@hooks/useCountries", () => ({
  useCountries: () => {
    const countries = jest
      .requireActual("@test-fixtures/country")
      .makeCountries()
    return { countries, ownCode: "SG", error: undefined }
  },
}))

let mockNumbers: Record<string, string> | undefined
let mockNumbersFailed = false
const mockSaveNumber = jest.fn()
jest.mock("@hooks/useAccountNumbers", () => ({
  useAccountNumbers: () => ({
    numbers: mockNumbers,
    failed: mockNumbersFailed,
    save: mockSaveNumber,
  }),
}))

const mockGetAssetConfig = jest.fn()
const mockSaveAssetConfig = jest.fn()
const mockProjectLumpSum = jest.fn()
const mockGetClassification = jest.fn()
const mockGetTaxRates = jest.fn()
let mockPreferences: Record<string, unknown> = {}
let mockPreferencesLoading = false

jest.mock("@utils/api/client/assets", () => ({
  assetPositionsKey: (id: string) => `/api/assets/${id}/positions`,
  getAssetConfig: (...a: unknown[]) => mockGetAssetConfig(...a),
  saveAssetConfig: (...a: unknown[]) => mockSaveAssetConfig(...a),
}))
jest.mock("@utils/api/client/independence", () => ({
  lumpSumProjectionUrl: "/api/projection/lump-sum",
  projectLumpSum: (...a: unknown[]) => mockProjectLumpSum(...a),
}))
let mockAssumptions: PolicyAssumptions = {}
jest.mock("@components/features/independence/usePolicyAssumptions", () => ({
  usePolicyAssumptions: () => mockAssumptions,
}))
jest.mock("@utils/api/client/classifications", () => ({
  getAssetClassification: (...a: unknown[]) => mockGetClassification(...a),
}))
jest.mock("@utils/api/client/account", () => ({
  getTaxRates: (...a: unknown[]) => mockGetTaxRates(...a),
}))
jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: mockPreferences,
    isLoading: mockPreferencesLoading,
  }),
}))

// Own tests cover these; the stubs expose what the dialog hands them / lets us drive them.
jest.mock("@components/features/assets/CompositeAssetEditor", () => ({
  __esModule: true,
  default: (p: Record<string, (...a: unknown[]) => void>) => (
    <div>
      <pre data-testid="editor-accounts">{JSON.stringify(p.subAccounts)}</pre>
      <button
        onClick={() => {
          p.onPolicyTypeChange("CPF")
          p.onLockedUntilDateChange("2040-01-01")
          p.onSubAccountsChange([{ code: "OA", balance: 1000, liquid: false }])
          p.onCpfLifePlanChange("BASIC")
          p.onCpfPayoutStartAgeChange(67)
          p.onTaxTreatmentChange("PRE_TAX")
          p.onEmployeeDeferralPercentChange(0.06)
          p.onEmployerMatchPercentChange(0.5)
          p.onEmployerMatchCapPercentChange(0.06)
          p.onWithdrawalTaxRateChange(0.2)
        }}
      >
        {"stub-set-cpf"}
      </button>
      <button onClick={() => p.onPolicyTypeChange("OTHER")}>
        {"stub-set-other"}
      </button>
    </div>
  ),
}))
jest.mock(
  "@components/features/independence/scenarios/PensionProjectionPanel",
  () => ({
    __esModule: true,
    default: (p: Record<string, unknown>) => (
      <pre data-testid="panel">
        {JSON.stringify({
          age: p.currentAge,
          payoutAge: p.payoutAge,
          monthly: p.monthlyContribution,
          subs: p.subAccounts,
          policyType: p.policyType,
        })}
      </pre>
    ),
  }),
)

jest.mock("@components/features/accounts/InstitutionSelect", () => ({
  __esModule: true,
  default: (p: { value: string; onChange: (id: string) => void }) => (
    <div>
      <span>{`institution:${p.value}`}</span>
      <button type="button" onClick={() => p.onChange("i2")}>
        {"stub-pick-institution"}
      </button>
      <button type="button" onClick={() => p.onChange("")}>
        {"stub-clear-institution"}
      </button>
    </div>
  ),
}))

const ccys = [
  { value: "USD", label: "USD" },
  { value: "NZD", label: "NZD" },
]
const cats = [
  { value: "ACCOUNT", label: "Bank Account" },
  { value: "RE", label: "Real Estate" },
  { value: "POLICY", label: "Policy" },
  { value: "MUTUAL FUND", label: "Mutual Fund" },
]
const sectors = [{ value: "Tech", label: "Tech" }]

const ok = (body: unknown): unknown => ({
  ok: true,
  json: () => Promise.resolve(body),
})

function renderDialog(
  asset = makeAsset({
    id: "a1",
    displayCode: "BANK",
    name: "Savings",
    assetCategory: { id: "ACCOUNT", name: "Bank Account" },
  }),
): {
  onSave: jest.Mock
  onClose: jest.Mock
  user: ReturnType<typeof userEvent.setup>
} {
  const onSave = jest.fn().mockResolvedValue(undefined)
  const onClose = jest.fn()
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <EditAccountDialog
        asset={asset}
        currencies={ccys}
        categories={cats}
        sectors={sectors}
        onClose={onClose}
        onSave={onSave}
      />
    </SWRConfig>,
  )
  return { onSave, onClose, user: userEvent.setup() }
}

const reAsset = makeAsset({
  id: "re1",
  displayCode: "HOME",
  name: "House",
  assetCategory: { id: "RE", name: "Real Estate" },
})
const policyAsset = makeAsset({
  id: "p1",
  displayCode: "POL",
  name: "Policy",
  assetCategory: { id: "POLICY", name: "Policy" },
})

const yearsAgo = (n: number): number => new Date().getFullYear() - n

async function typeInto(
  user: ReturnType<typeof userEvent.setup>,
  el: HTMLElement,
  text: string,
): Promise<void> {
  await user.clear(el)
  await user.type(el, text)
  await user.tab()
}

describe("EditAccountDialog", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, "error").mockImplementation(() => {})
    mockPreferences = {}
    mockPreferencesLoading = false
    ;(useSWR as jest.Mock).mockReturnValue({ data: undefined })
    mockGetTaxRates.mockResolvedValue(ok({ data: [] }))
    mockGetClassification.mockResolvedValue(ok({ data: [] }))
    mockGetAssetConfig.mockResolvedValue(ok({ data: undefined }))
    mockSaveAssetConfig.mockResolvedValue({ ok: true })
    mockAssumptions = { inflationRate: 0.03, retirementAge: 60 }
  })
  afterEach(() => jest.restoreAllMocks())

  describe("details tab", () => {
    it("is prefilled from the asset, including return rate as a percentage", () => {
      renderDialog(
        makeAsset({
          id: "a1",
          displayCode: "BANK",
          name: "Savings",
          expectedReturnRate: 0.05,
          assetCategory: { id: "ACCOUNT", name: "Bank Account" },
        }),
      )
      const inputs = screen.getAllByRole("textbox")
      expect(inputs[0]).toHaveValue("BANK")
      expect(inputs[1]).toHaveValue("Savings")
      expect(screen.getByPlaceholderText("3.0")).toHaveValue(5)
      expect(screen.queryByRole("tab", { name: "Details" })).toBeNull()
    })

    it.each([
      ["a rate of 0 as 0", 0, 0],
      ["a rate without rounding noise", 0.07, 7],
      ["no rate as an empty box", undefined, null],
    ])("shows and saves %s", async (_what, rate, shown) => {
      const { user, onSave } = renderDialog(
        makeAsset({ id: "a1", name: "Savings", expectedReturnRate: rate }),
      )
      expect(screen.getByPlaceholderText("3.0")).toHaveValue(shown)
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onSave).toHaveBeenCalled())
      expect(onSave.mock.calls[0][1].expectedReturnRate).toBe(rate)
    })

    it("says what an empty return means", () => {
      renderDialog()
      expect(
        screen.getByText(
          "Annual return for retirement projections. Empty: 3%. 0: it earns nothing.",
        ),
      ).toBeInTheDocument()
    })

    it("saves edited values, upper-casing the code and converting the rate", async () => {
      const { user, onSave } = renderDialog()
      const [code, name] = screen.getAllByRole("textbox")
      await typeInto(user, code, "cash1")
      await typeInto(user, name, "My Cash")
      const [ccy] = screen.getAllByRole("combobox")
      await user.selectOptions(ccy, "NZD")
      await user.type(screen.getByPlaceholderText("3.0"), "4.5")
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() =>
        expect(onSave).toHaveBeenCalledWith("a1", {
          code: "CASH1",
          name: "My Cash",
          currency: "NZD",
          category: "ACCOUNT",
          sector: undefined,
          expectedReturnRate: 0.045,
          institutionId: "",
        }),
      )
      expect(mockSaveAssetConfig).not.toHaveBeenCalled()
    })

    describe("active", () => {
      const account = (
        status: "Active" | "Inactive",
      ): ReturnType<typeof makeAsset> =>
        makeAsset({
          id: "a1",
          displayCode: "BANK",
          name: "Savings",
          status,
          assetCategory: { id: "ACCOUNT", name: "Bank Account" },
        })
      const box = (): HTMLElement =>
        screen.getByRole("checkbox", { name: "Active" })
      const saved = async (onSave: jest.Mock): Promise<object> => {
        await waitFor(() => expect(onSave).toHaveBeenCalled())
        return onSave.mock.calls[0][1]
      }

      it("is ticked for an active asset, with no help text under it", () => {
        renderDialog(account("Active"))
        expect(box()).toBeChecked()
        expect(box()).not.toHaveAccessibleDescription()
        expect(screen.queryByText(/left out of Update values/)).toBeNull()
      })

      it("is unticked for an inactive asset", () => {
        renderDialog(account("Inactive"))
        expect(box()).not.toBeChecked()
      })

      it("is offered for a mutual fund", () => {
        renderDialog(
          makeAsset({
            id: "mf1",
            displayCode: "FUND",
            name: "Fund",
            assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
          }),
        )
        expect(box()).toBeChecked()
      })

      it("sends Inactive when unticked", async () => {
        const { user, onSave } = renderDialog(account("Active"))
        await user.click(box())
        expect(box()).not.toBeChecked()
        await user.click(screen.getByRole("button", { name: "Save" }))
        expect(await saved(onSave)).toHaveProperty("status", "Inactive")
      })

      it("toggles from its label as well, once per click", async () => {
        const { user } = renderDialog(account("Active"))
        await user.click(screen.getByText("Active"))
        expect(box()).not.toBeChecked()
      })

      it("sends Active when ticked, bringing the asset back", async () => {
        const { user, onSave } = renderDialog(account("Inactive"))
        await user.click(box())
        await user.click(screen.getByRole("button", { name: "Save" }))
        expect(await saved(onSave)).toHaveProperty("status", "Active")
      })

      it("sends no status when the checkbox was left alone", async () => {
        const { user, onSave } = renderDialog(account("Inactive"))
        await user.click(screen.getByRole("button", { name: "Save" }))
        expect(await saved(onSave)).not.toHaveProperty("status")
      })

      it("sends no status when ticked and unticked again", async () => {
        const { user, onSave } = renderDialog(account("Active"))
        await user.click(box())
        await user.click(box())
        await user.click(screen.getByRole("button", { name: "Save" }))
        expect(await saved(onSave)).not.toHaveProperty("status")
      })

      it("is not offered for real estate, and nothing is saved for it", async () => {
        const { user, onSave } = renderDialog(reAsset)
        expect(screen.queryByRole("checkbox", { name: "Active" })).toBeNull()
        await user.click(screen.getByRole("button", { name: "Save" }))
        expect(await saved(onSave)).not.toHaveProperty("status")
      })
    })

    describe("institution", () => {
      const placed = makeAsset({
        id: "a1",
        displayCode: "BANK",
        name: "Savings",
        institutionId: "i1",
        assetCategory: { id: "ACCOUNT", name: "Bank Account" },
      })
      const savedInstitution = (onSave: jest.Mock): unknown =>
        onSave.mock.calls[0][1].institutionId

      it("starts on the asset's institution and saves it unchanged", async () => {
        const { user, onSave } = renderDialog(placed)
        expect(screen.getByText("institution:i1")).toBeInTheDocument()
        await user.click(screen.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(onSave).toHaveBeenCalled())
        expect(savedInstitution(onSave)).toBe("i1")
      })

      it("saves another institution's id when one is picked", async () => {
        const { user, onSave } = renderDialog(placed)
        await user.click(screen.getByText("stub-pick-institution"))
        await user.click(screen.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(onSave).toHaveBeenCalled())
        expect(savedInstitution(onSave)).toBe("i2")
      })

      it("saves an empty id to clear the institution", async () => {
        const { user, onSave } = renderDialog(placed)
        await user.click(screen.getByText("stub-clear-institution"))
        await user.click(screen.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(onSave).toHaveBeenCalled())
        expect(savedInstitution(onSave)).toBe("")
      })

      it("offers none for real estate and leaves the saved institution alone", async () => {
        const { user, onSave } = renderDialog(reAsset)
        expect(screen.queryByText(/^institution:/)).toBeNull()
        await user.click(screen.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(onSave).toHaveBeenCalled())
        expect(savedInstitution(onSave)).toBeUndefined()
      })
    })

    describe("the account number", () => {
      beforeEach(() => {
        mockNumbers = { a1: "000-123456-7" }
        mockNumbersFailed = false
        mockSaveNumber.mockReset().mockResolvedValue(undefined)
      })
      const field = (): HTMLElement => screen.getByLabelText("Account number")

      it("is shown, and saved when it is changed", async () => {
        const { user, onSave } = renderDialog()
        expect(field()).toHaveValue("000-123456-7")

        await typeInto(user, field(), "000-999999-9")
        await user.click(screen.getByRole("button", { name: /save/i }))

        await waitFor(() =>
          expect(mockSaveNumber).toHaveBeenCalledWith("a1", "000-999999-9"),
        )
        expect(onSave).toHaveBeenCalled()
      })

      it("is not saved when it was left alone", async () => {
        const { user, onSave } = renderDialog()
        await user.click(screen.getByRole("button", { name: /save/i }))

        await waitFor(() => expect(onSave).toHaveBeenCalled())
        expect(mockSaveNumber).not.toHaveBeenCalled()
      })

      it("cannot be typed over before it is known", () => {
        mockNumbers = undefined
        renderDialog()

        expect(field()).toBeDisabled()
      })

      it("says when it could not be loaded", () => {
        mockNumbers = undefined
        mockNumbersFailed = true
        renderDialog()

        expect(field()).toBeDisabled()
        expect(screen.getByRole("alert")).toHaveTextContent(
          "The account number could not be loaded.",
        )
      })

      it("is asked only of a bank account", () => {
        renderDialog(reAsset)

        expect(screen.queryByLabelText("Account number")).toBeNull()
      })

      it("says why it was not saved", async () => {
        mockSaveNumber.mockRejectedValue(new Error("Not an account number"))
        const { user, onSave, onClose } = renderDialog()
        await typeInto(user, field(), "?")
        await user.click(screen.getByRole("button", { name: /save/i }))

        expect(await screen.findByText("Not an account number")).toBeVisible()
        expect(onSave).not.toHaveBeenCalled()
        expect(onClose).not.toHaveBeenCalled()
      })
    })

    it("shows success and closes automatically after saving", async () => {
      const { user, onClose } = renderDialog()
      await user.click(screen.getByRole("button", { name: "Save" }))
      expect(await screen.findByText("Saved")).toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Save" }),
      ).not.toBeInTheDocument()
      await waitFor(() => expect(onClose).toHaveBeenCalled(), {
        timeout: 3000,
      })
    })

    it("shows the save error message and stays open", async () => {
      const { user, onSave, onClose } = renderDialog()
      onSave.mockRejectedValue(new Error("Duplicate code"))
      await user.click(screen.getByRole("button", { name: "Save" }))
      expect(await screen.findByText("Duplicate code")).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
    })

    it("uses a generic message for non-Error failures", async () => {
      const { user, onSave } = renderDialog()
      onSave.mockRejectedValue("nope")
      await user.click(screen.getByRole("button", { name: "Save" }))
      expect(await screen.findByText("Failed to save")).toBeInTheDocument()
    })

    describe("closing", () => {
      const PROMPT = "Discard your changes?"
      const backdrop = (): HTMLElement =>
        document.querySelector(".bg-black") as HTMLElement
      type User = ReturnType<typeof userEvent.setup>
      const ways: [string, (user: User) => Promise<void>][] = [
        [
          "Cancel",
          (u) => u.click(screen.getByRole("button", { name: "Cancel" })),
        ],
        [
          "the header",
          (u) => u.click(screen.getByRole("button", { name: "Close dialog" })),
        ],
        ["Escape", (u) => u.keyboard("{Escape}")],
        ["the backdrop", (u) => u.click(backdrop())],
      ]
      const rename = async (user: User, text: string): Promise<void> => {
        const [, name] = screen.getAllByRole("textbox")
        await user.clear(name)
        await user.type(name, text)
      }

      it.each(ways)(
        "closes from %s without asking when nothing changed",
        async (_, close) => {
          const { user, onClose } = renderDialog()
          await close(user)
          expect(onClose).toHaveBeenCalledTimes(1)
          expect(screen.queryByText(PROMPT)).toBeNull()
        },
      )

      it.each(ways)(
        "asks before closing from %s when a field changed",
        async (_, close) => {
          const { user, onClose } = renderDialog()
          await rename(user, "Rainy day")
          await close(user)
          expect(screen.getByText(PROMPT)).toBeInTheDocument()
          expect(onClose).not.toHaveBeenCalled()
        },
      )

      it("asks when only the institution changed", async () => {
        const { user, onClose } = renderDialog()
        await user.click(screen.getByText("stub-pick-institution"))
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        expect(screen.getByText(PROMPT)).toBeInTheDocument()
        expect(onClose).not.toHaveBeenCalled()
      })

      it("asks when only the Active tick changed", async () => {
        const { user } = renderDialog()
        await user.click(screen.getByRole("checkbox", { name: "Active" }))
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        expect(screen.getByText(PROMPT)).toBeInTheDocument()
      })

      it("does not ask once a changed field is put back", async () => {
        const { user, onClose } = renderDialog()
        await rename(user, "Rainy day")
        await rename(user, "Savings")
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(onClose).toHaveBeenCalledTimes(1)
      })

      it("keeps editing with the values intact", async () => {
        const { user, onClose } = renderDialog()
        await rename(user, "Rainy day")
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        await user.click(screen.getByRole("button", { name: "Keep editing" }))
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(screen.getAllByRole("textbox")[1]).toHaveValue("Rainy day")
        expect(onClose).not.toHaveBeenCalled()
      })

      it("discards and closes without saving", async () => {
        const { user, onClose, onSave } = renderDialog()
        await rename(user, "Rainy day")
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        await user.click(screen.getByRole("button", { name: "Discard" }))
        expect(onClose).toHaveBeenCalledTimes(1)
        expect(onSave).not.toHaveBeenCalled()
      })

      it("closes only the question on Escape, leaving the edits", async () => {
        const { user, onClose } = renderDialog()
        await rename(user, "Rainy day")
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        await user.keyboard("{Escape}")
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(onClose).not.toHaveBeenCalled()
        expect(screen.getByText("Edit Asset")).toBeInTheDocument()
        expect(screen.getAllByRole("textbox")[1]).toHaveValue("Rainy day")
      })

      it("does not ask while a save is under way", async () => {
        const { user, onClose, onSave } = renderDialog()
        onSave.mockReturnValue(new Promise(() => {}))
        await rename(user, "Rainy day")
        await user.click(screen.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(onSave).toHaveBeenCalled())
        await user.keyboard("{Escape}")
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(onClose).toHaveBeenCalledTimes(1)
      })

      it("does not ask after a successful save", async () => {
        const { user, onClose } = renderDialog()
        await rename(user, "Rainy day")
        await user.click(screen.getByRole("button", { name: "Save" }))
        await screen.findByText("Saved")
        await user.click(screen.getByRole("button", { name: "Close dialog" }))
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(onClose).toHaveBeenCalled()
      })

      it("does not take a stored sector for a change", async () => {
        mockGetClassification.mockResolvedValue(
          ok({ data: [{ level: "SECTOR", item: { name: "Tech" } }] }),
        )
        const { user, onClose } = renderDialog(
          makeAsset({
            id: "mf1",
            displayCode: "FUND",
            name: "Fund",
            assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
          }),
        )
        await screen.findByDisplayValue("Tech")
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(onClose).toHaveBeenCalledTimes(1)
      })

      it("does not take a stored policy config for a change, but asks once it is edited", async () => {
        mockGetAssetConfig.mockResolvedValue(
          ok({ data: { isPension: true, payoutAge: 65, policyType: "CPF" } }),
        )
        const { user, onClose } = renderDialog(policyAsset)
        await waitFor(() => expect(mockGetAssetConfig).toHaveBeenCalled())
        await screen.findByRole("tab", { name: "Details" })
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        expect(screen.queryByText(PROMPT)).toBeNull()
        expect(onClose).toHaveBeenCalledTimes(1)
      })
    })

    it("offers a sector for mutual funds and preselects the stored one", async () => {
      mockGetClassification.mockResolvedValue(
        ok({
          data: [
            { level: "ASSET_CLASS", item: { name: "Equity" } },
            { level: "SECTOR", item: { name: "Tech" } },
          ],
        }),
      )
      const { user, onSave } = renderDialog(
        makeAsset({
          id: "mf1",
          displayCode: "FUND",
          name: "Fund",
          assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
        }),
      )
      const sector = await screen.findByDisplayValue("Tech")
      expect(sector.tagName).toBe("SELECT")
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() =>
        expect(onSave).toHaveBeenCalledWith("mf1", {
          code: "FUND",
          name: "Fund",
          currency: "USD",
          category: "MUTUAL FUND",
          sector: "Tech",
          expectedReturnRate: undefined,
          institutionId: "",
        }),
      )
    })

    it("hides the sector choice for other categories", () => {
      renderDialog()
      expect(screen.queryByText("Sector")).not.toBeInTheDocument()
    })

    it("tolerates failing lookups for sector and tax rates", async () => {
      mockGetClassification.mockRejectedValue(new Error("x"))
      mockGetTaxRates.mockRejectedValue(new Error("y"))
      renderDialog()
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Failed to fetch sector:",
          expect.any(Error),
        ),
      )
      expect(console.error).toHaveBeenCalledWith(
        "Failed to fetch country tax rates:",
        expect.any(Error),
      )
    })
  })

  describe("real estate", () => {
    const reConfig = {
      monthlyRentalIncome: 2000,
      rentalCurrency: "NZD",
      countryCode: "NZ",
      monthlyManagementFee: 200,
      managementFeePercent: 0.08,
      monthlyBodyCorporateFee: 0,
      annualPropertyTax: 0,
      annualInsurance: 1200,
      monthlyOtherExpenses: 0,
      deductIncomeTax: true,
      isPrimaryResidence: false,
      liquidationPriority: 50,
      transactionDayOfMonth: 5,
      autoGenerateTransactions: true,
    }

    beforeEach(() => {
      mockGetAssetConfig.mockResolvedValue(ok({ data: reConfig }))
      mockGetTaxRates.mockResolvedValue(
        ok({ data: [{ countryCode: "NZ", rate: 0.1 }] }),
      )
    })

    async function openIncome(): Promise<ReturnType<typeof userEvent.setup>> {
      const { user } = renderDialog(reAsset)
      await user.click(screen.getByRole("tab", { name: "Income" }))
      await screen.findByDisplayValue("2000")
      return user
    }

    it("loads the stored configuration into the Income tab", async () => {
      await openIncome()
      expect(screen.getByDisplayValue("200")).toBeInTheDocument()
      expect(screen.getByDisplayValue("8")).toBeInTheDocument()
      expect(screen.getByDisplayValue("50")).toBeInTheDocument()
      expect(screen.getByLabelText(/Deduct Income Tax/)).toBeChecked()
    })

    it("shows net monthly income after expenses and income tax", async () => {
      await openIncome()
      // fee = max(200, 8% of 2000 = 160) = 200; insurance 100; taxable 1700; tax 10%
      await waitFor(() =>
        expect(screen.getByText(/NZD 1,530\.00/)).toBeInTheDocument(),
      )
      expect(screen.getByText(/^Expenses:/)).toHaveTextContent("300.00")
      expect(screen.getByText(/^Income Tax/)).toHaveTextContent("NZ 10%")
    })

    it("offers the tax country the user's own first, then by continent", async () => {
      await openIncome()
      const select = screen.getByLabelText("Tax Country")
      expect(select).toHaveDisplayValue("NZ - New Zealand")
      expect(
        within(select)
          .getAllByRole("group")
          .map((g) => [
            g.getAttribute("label"),
            within(g)
              .getAllByRole("option")
              .map((o) => o.textContent),
          ]),
      ).toEqual([
        ["Your country", ["SG - Singapore"]],
        ["Asia", ["JP - Japan", "MY - Malaysia"]],
        ["Europe", ["GB - United Kingdom"]],
        ["North America", ["US - United States"]],
        ["Oceania", ["AU - Australia", "NZ - New Zealand"]],
      ])
    })

    it("hides rental fields for a primary residence", async () => {
      const user = await openIncome()
      await user.click(screen.getByLabelText("Primary Residence"))
      expect(screen.queryByText("Monthly Rental")).not.toBeInTheDocument()
    })

    it("starts a new property's tax country on the user's own and saves it", async () => {
      mockGetAssetConfig.mockResolvedValue(ok({ data: undefined }))
      const { user } = renderDialog(reAsset)
      await user.click(screen.getByRole("tab", { name: "Income" }))
      expect(
        await screen.findByDisplayValue("SG - Singapore"),
      ).toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        countryCode: "SG",
      })
    })

    it("evaluates shorthand and saves the RE configuration", async () => {
      const user = await openIncome()
      await typeInto(user, screen.getByPlaceholderText("e.g. 2k, 500*4"), "3k")
      expect(screen.getByDisplayValue("3000")).toBeInTheDocument()
      const country = screen.getByDisplayValue("NZ - New Zealand")
      await user.selectOptions(country, "AU")
      await user.click(screen.getByLabelText(/Deduct Income Tax/))
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      const [id, payload] = mockSaveAssetConfig.mock.calls[0]
      expect(id).toBe("re1")
      expect(payload).toMatchObject({
        liquidationPriority: 50,
        monthlyRentalIncome: 3000,
        rentalCurrency: "NZD",
        countryCode: "AU",
        monthlyManagementFee: 200,
        managementFeePercent: 0.08,
        annualInsurance: 1200,
        deductIncomeTax: false,
        isPrimaryResidence: false,
        transactionDayOfMonth: 5,
        autoGenerateTransactions: true,
      })
      expect(payload).not.toHaveProperty("isPension")
    })

    it("saves every edited expense field", async () => {
      const user = await openIncome()
      await typeInto(
        user,
        screen.getByPlaceholderText("e.g. 200, 2.5k/12"),
        "250",
      )
      await typeInto(user, screen.getByDisplayValue("8"), "10")
      await typeInto(
        user,
        screen.getByPlaceholderText("e.g. 300, 3.6k/12"),
        "3.6k/12",
      )
      await typeInto(user, screen.getByPlaceholderText("e.g. 5k, 400*12"), "5k")
      await typeInto(user, screen.getByPlaceholderText("e.g. 2k, 180*12"), "2k")
      await typeInto(
        user,
        screen.getByPlaceholderText("e.g. 100, 50+75"),
        "50+75",
      )
      await typeInto(user, screen.getByDisplayValue("50"), "20")
      const [rentalCcy] = screen.getAllByRole("combobox")
      await user.selectOptions(rentalCcy, "USD")
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        monthlyManagementFee: 250,
        managementFeePercent: 0.1,
        monthlyBodyCorporateFee: 300,
        annualPropertyTax: 5000,
        annualInsurance: 2000,
        monthlyOtherExpenses: 125,
        liquidationPriority: 20,
        rentalCurrency: "USD",
      })
    })

    it("saves a cleared amount as 0, not its stored value or first digit", async () => {
      const user = await openIncome()
      const insurance = screen.getByPlaceholderText("e.g. 2k, 180*12")
      await user.clear(insurance)
      await user.tab()
      const rental = screen.getByPlaceholderText("e.g. 2k, 500*4")
      await user.clear(rental)
      await user.type(rental, "45{Backspace}{Backspace}")
      await user.tab()
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        annualInsurance: 0,
        monthlyRentalIncome: 0,
      })
    })

    it("reports a failed configuration save and does not close", async () => {
      mockSaveAssetConfig.mockResolvedValue({ ok: false })
      const user = await openIncome()
      await user.click(screen.getByRole("button", { name: "Save" }))
      expect(
        await screen.findByText("Failed to save configuration"),
      ).toBeInTheDocument()
      expect(screen.queryByText("Saved")).not.toBeInTheDocument()
    })

    it("falls back to defaults when the config lookup fails", async () => {
      mockGetAssetConfig.mockRejectedValue(new Error("down"))
      const { user } = renderDialog(reAsset)
      await user.click(screen.getByRole("tab", { name: "Income" }))
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Failed to fetch asset config:",
          expect.any(Error),
        ),
      )
      expect(await screen.findByDisplayValue("100")).toBeInTheDocument()
    })
  })

  describe("policy", () => {
    const policyConfig = {
      isPension: true,
      payoutAge: 65,
      monthlyContribution: 500,
      contributionFrequency: "MONTHLY",
      lumpSum: true,
      expectedReturnRate: 0.05,
      liquidationPriority: 100,
    }

    beforeEach(() => {
      mockPreferences = { yearOfBirth: yearsAgo(40), lifeExpectancy: 90 }
      mockGetAssetConfig.mockResolvedValue(ok({ data: policyConfig }))
      mockProjectLumpSum.mockResolvedValue({
        projectedPayout: 250000,
        totalContributions: 150000,
        interestEarned: 100000,
        yearsToMaturity: 25,
      })
      // Only the payout is really asked for; it is keyed by its request.
      const actual = jest.requireActual("swr").default
      ;(useSWR as jest.Mock).mockImplementation((key, ...rest) =>
        Array.isArray(key) ? actual(key, ...rest) : { data: undefined },
      )
    })

    async function openPlanning(): Promise<ReturnType<typeof userEvent.setup>> {
      const { user } = renderDialog(policyAsset)
      await user.click(screen.getByRole("tab", { name: "Planning" }))
      await screen.findByLabelText(/Lump Sum Payout/)
      return user
    }

    async function openProjections(): Promise<
      ReturnType<typeof userEvent.setup>
    > {
      const user = await openPlanning()
      await user.click(screen.getByRole("tab", { name: "Projections" }))
      return user
    }

    it("loads a CPF Retirement Account as not spendable, whatever flag it was saved with", async () => {
      mockGetAssetConfig.mockResolvedValue(
        ok({
          data: {
            ...policyConfig,
            policyType: "CPF",
            subAccounts: [
              { code: "OA", balance: 100000, liquid: true },
              { code: "MA", balance: 50000, liquid: false },
              { code: "RA", balance: 200000, liquid: true },
            ],
          },
        }),
      )
      const { user } = renderDialog(policyAsset)
      await user.click(screen.getByRole("tab", { name: "Planning" }))
      await waitFor(() =>
        expect(
          JSON.parse(
            screen.getByTestId("editor-accounts").textContent ?? "",
          ).map((a: { code: string; liquid: boolean }) => [a.code, a.liquid]),
        ).toEqual([
          ["OA", true],
          ["MA", false],
          ["RA", false],
        ]),
      )
    })

    it("projects the lump sum with the user's age and the plan's own inflation and retirement age", async () => {
      await openProjections()
      expect(
        await screen.findByText("$250,000", {}, { timeout: 3000 }),
      ).toBeInTheDocument()
      expect(screen.getByText("$150,000")).toBeInTheDocument()
      expect(screen.getByText("$100,000")).toBeInTheDocument()
      expect(mockProjectLumpSum).toHaveBeenCalledWith({
        monthlyContribution: 500,
        expectedReturnRate: 0.05,
        currentAge: 40,
        payoutAge: 65,
        inflationRate: 0.03,
        retirementAge: 60,
      })
    })

    describe("with a balance in the policy today", () => {
      beforeEach(() => {
        const actual = jest.requireActual("swr").default
        ;(useSWR as jest.Mock).mockImplementation((key, ...rest) =>
          Array.isArray(key)
            ? actual(key, ...rest)
            : { data: { data: [{ balance: 20000 }] } },
        )
      })

      it("sends it, so the card pays what the table below ends on", async () => {
        mockProjectLumpSum.mockResolvedValue({
          projectedPayout: 317726.99,
          totalContributions: 150000,
          interestEarned: 147726.99,
          yearsToMaturity: 25,
        })
        await openProjections()
        expect(await screen.findByText("$317,727")).toBeInTheDocument()
        expect(screen.getByText("In it today:")).toBeInTheDocument()
        expect(screen.getByText("$20,000")).toBeInTheDocument()
        expect(
          screen.queryByText(/leaves out today's balance/i),
        ).not.toBeInTheDocument()
        expect(mockProjectLumpSum).toHaveBeenCalledWith(
          expect.objectContaining({ startingBalance: 20000 }),
        )
      })

      it("says when an older service left it out", async () => {
        await openProjections()
        expect(await screen.findByText("$250,000")).toBeInTheDocument()
        expect(
          screen.getByText("Leaves out today's balance of $20,000."),
        ).toBeInTheDocument()
        expect(screen.queryByText("In it today:")).not.toBeInTheDocument()
      })

      it("projects a policy that takes no more premiums", async () => {
        mockGetAssetConfig.mockResolvedValue(
          ok({ data: { ...policyConfig, monthlyContribution: 0 } }),
        )
        mockProjectLumpSum.mockResolvedValue({
          projectedPayout: 67727.1,
          totalContributions: 0,
          interestEarned: 47727.1,
          yearsToMaturity: 25,
        })
        await openProjections()
        expect(await screen.findByText("$67,727")).toBeInTheDocument()
      })
    })

    it("says that today's balance is left out while it is not known", async () => {
      await openProjections()
      expect(
        await screen.findByText(
          "Leaves out today's balance, which is not known.",
        ),
      ).toBeInTheDocument()
      expect(mockProjectLumpSum.mock.calls[0][0]).not.toHaveProperty(
        "startingBalance",
      )
    })

    it("divides an annual contribution by twelve for the projection", async () => {
      mockGetAssetConfig.mockResolvedValue(
        ok({
          data: {
            ...policyConfig,
            monthlyContribution: 1200,
            contributionFrequency: "ANNUAL",
          },
        }),
      )
      await openProjections()
      await waitFor(
        () =>
          expect(mockProjectLumpSum).toHaveBeenCalledWith(
            expect.objectContaining({ monthlyContribution: 100 }),
          ),
        { timeout: 3000 },
      )
    })

    it("explains why the payout could not be projected", async () => {
      mockProjectLumpSum.mockRejectedValue(new Error("offline"))
      await openProjections()
      expect(
        await screen.findByText(/Projection failed: offline/),
      ).toBeInTheDocument()
    })

    it("edits payout, contribution, frequency and return on the Planning tab", async () => {
      mockPreferences = {}
      const user = await openPlanning()
      await typeInto(user, screen.getByPlaceholderText("65"), "60")
      await typeInto(user, screen.getByPlaceholderText("e.g. 500, 1k"), "2k")
      await user.selectOptions(
        screen.getByLabelText("Contribution frequency"),
        "ANNUAL",
      )
      await typeInto(user, screen.getByPlaceholderText("3.0"), "6")
      await user.click(screen.getByLabelText(/Lump Sum Payout/))
      await typeInto(
        user,
        screen.getByPlaceholderText("e.g. 2k, 500*12"),
        "1500",
      )
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        payoutAge: 60,
        monthlyContribution: 2000,
        contributionFrequency: "ANNUAL",
        expectedReturnRate: 0.06,
        lumpSum: false,
        monthlyPayoutAmount: 1500,
      })
    })

    it("switches category and shows the matching tabs", async () => {
      const { user } = renderDialog()
      expect(screen.queryByRole("tab", { name: "Income" })).toBeNull()
      await user.selectOptions(screen.getAllByRole("combobox")[1], "RE")
      expect(screen.getByRole("tab", { name: "Income" })).toBeInTheDocument()
      await user.selectOptions(screen.getAllByRole("combobox")[1], "POLICY")
      expect(screen.getByRole("tab", { name: "Planning" })).toBeInTheDocument()
      expect(
        screen.getByRole("tab", { name: "Projections" }),
      ).toBeInTheDocument()
    })

    it("lets a mutual fund be given a sector", async () => {
      const { user, onSave } = renderDialog(
        makeAsset({
          id: "mf1",
          displayCode: "FUND",
          name: "Fund",
          assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
        }),
      )
      await user.selectOptions(screen.getAllByRole("combobox")[2], "Tech")
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() =>
        expect(onSave).toHaveBeenCalledWith("mf1", {
          code: "FUND",
          name: "Fund",
          currency: "USD",
          category: "MUTUAL FUND",
          sector: "Tech",
          expectedReturnRate: undefined,
          institutionId: "",
        }),
      )
    })

    it("asks for a profile when the birth year is unknown", async () => {
      mockPreferences = {}
      await openProjections()
      expect(
        screen.getByText(/Set yearOfBirth in your Profile/),
      ).toBeInTheDocument()
      expect(mockProjectLumpSum).not.toHaveBeenCalled()
    })

    it("asks for no profile while it is still being read", async () => {
      mockPreferences = {}
      mockPreferencesLoading = true
      await openProjections()
      expect(screen.queryByText(/yearOfBirth/)).not.toBeInTheDocument()
      expect(screen.getByText("Loading...")).toBeInTheDocument()
    })

    it("projects nothing at 0% where an empty return means the plan's average", async () => {
      mockGetAssetConfig.mockResolvedValue(
        ok({
          data: {
            ...policyConfig,
            policyType: "US_401K",
            expectedReturnRate: null,
          },
        }),
      )
      await openProjections()
      expect(
        await screen.findByText(/Enter an annual return on the Planning tab/),
      ).toBeInTheDocument()
      expect(mockProjectLumpSum).not.toHaveBeenCalled()
      expect(screen.queryByTestId("panel")).not.toBeInTheDocument()
    })

    it("shows the payout in the policy's own currency", async () => {
      const { user } = renderDialog({
        ...policyAsset,
        accountingType: {
          id: "at1",
          category: "POLICY",
          currency: { code: "SGD", symbol: "$", name: "Dollar" },
          boardLot: 1,
          settlementDays: 1,
        },
      })
      await user.click(screen.getByRole("tab", { name: "Planning" }))
      await screen.findByLabelText(/Lump Sum Payout/)
      await user.click(screen.getByRole("tab", { name: "Projections" }))
      expect(await screen.findByText("S$250,000")).toBeInTheDocument()
    })

    it("asks for a contribution when none is entered", async () => {
      mockGetAssetConfig.mockResolvedValue(
        ok({ data: { ...policyConfig, monthlyContribution: 0 } }),
      )
      await openProjections()
      expect(
        await screen.findByText(/Enter monthly contribution/),
      ).toBeInTheDocument()
    })

    it("hides monthly payout once lump sum is chosen and restores it when unticked", async () => {
      mockGetAssetConfig.mockResolvedValue(
        ok({
          data: { ...policyConfig, lumpSum: false, monthlyPayoutAmount: 1500 },
        }),
      )
      const user = await openPlanning()
      expect(screen.getByDisplayValue("1500")).toBeInTheDocument()
      await user.click(screen.getByLabelText(/Lump Sum Payout/))
      expect(screen.queryByDisplayValue("1500")).not.toBeInTheDocument()
      await user.click(screen.getByLabelText(/Lump Sum Payout/))
      expect(screen.getByDisplayValue("0")).toBeInTheDocument()
    })

    it("defaults a policy with no stored config to a pension and saves policy fields", async () => {
      mockGetAssetConfig.mockResolvedValue(ok({ data: undefined }))
      mockPreferences = {}
      const { user } = renderDialog(policyAsset)
      await user.click(screen.getByRole("tab", { name: "Planning" }))
      await user.type(await screen.findByPlaceholderText("65"), "62")
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        isPension: true,
        payoutAge: 62,
        lumpSum: false,
        contributionFrequency: "MONTHLY",
        expectedReturnRate: null,
        liquidationPriority: 100,
      })
      expect(mockSaveAssetConfig.mock.calls[0][1]).not.toHaveProperty(
        "policyType",
      )
    })

    it.each([
      ["0 as 0", 0, 0],
      ["an odd rate in full", 0.0425, 4.25],
      ["no rate as an empty box", null, null],
    ])("shows and saves %s", async (_what, rate, shown) => {
      mockGetAssetConfig.mockResolvedValue(
        ok({ data: { ...policyConfig, expectedReturnRate: rate } }),
      )
      const user = await openPlanning()
      expect(screen.getByPlaceholderText("3.0")).toHaveValue(shown)
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1].expectedReturnRate).toBe(rate)
    })

    it.each([
      [
        "US_401K",
        "Annual return. Empty: your plan's average return, before and after retirement. 0: it earns nothing.",
      ],
      ["GENERIC", "Annual return. Empty or 0: it earns nothing."],
      ["CPF", "Annual growth rate"],
    ])("says what an empty return means for %s", async (policyType, text) => {
      mockGetAssetConfig.mockResolvedValue(
        ok({ data: { ...policyConfig, policyType } }),
      )
      await openPlanning()
      expect(screen.getByText(text)).toBeInTheDocument()
    })

    it("saves composite CPF settings chosen in the editor", async () => {
      const user = await openPlanning()
      await user.click(screen.getByText("stub-set-cpf"))
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        policyType: "CPF",
        lockedUntilDate: "2040-01-01",
        subAccounts: [{ code: "OA", balance: 1000, liquid: false }],
        cpfLifePlan: "BASIC",
        cpfPayoutStartAge: 67,
        taxTreatment: "PRE_TAX",
        employeeDeferralPercent: 0.06,
        employerMatchPercent: 0.5,
        employerMatchCapPercent: 0.06,
        withdrawalTaxRate: 0.2,
        isPension: true,
        payoutAge: 65,
        expectedReturnRate: 0.05,
      })
    })

    it("nulls out unset composite fields when saving a non-CPF policy type", async () => {
      const user = await openPlanning()
      await user.click(screen.getByText("stub-set-other"))
      await user.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(mockSaveAssetConfig).toHaveBeenCalled())
      expect(mockSaveAssetConfig.mock.calls[0][1]).toMatchObject({
        policyType: "OTHER",
        lockedUntilDate: null,
        cpfLifePlan: null,
        taxTreatment: null,
        withdrawalTaxRate: null,
      })
    })

    it("loads CPF composite settings from the stored config", async () => {
      mockGetAssetConfig.mockResolvedValue(
        ok({
          data: {
            ...policyConfig,
            policyType: "CPF",
            lockedUntilDate: "2040-01-01",
            cpfLifePlan: "STANDARD",
            cpfPayoutStartAge: 65,
            subAccounts: [{ code: "OA", balance: 500, liquid: false }],
          },
        }),
      )
      const user = await openPlanning()
      await user.click(screen.getByRole("tab", { name: "Projections" }))
      const panel = await screen.findByTestId("panel")
      expect(JSON.parse(panel.textContent ?? "")).toMatchObject({
        policyType: "CPF",
        subs: [{ code: "OA", balance: 500 }],
      })
    })

    it("passes age, payout age and a synthetic holding balance to the projection panel", async () => {
      ;(useSWR as jest.Mock).mockReturnValue({
        data: { data: [{ balance: 1000 }, { balance: 250 }, {}] },
      })
      const user = await openPlanning()
      await user.click(screen.getByRole("tab", { name: "Projections" }))
      const panel = await screen.findByTestId("panel")
      await waitFor(() =>
        expect(JSON.parse(panel.textContent ?? "")).toMatchObject({
          age: 40,
          payoutAge: 65,
          monthly: 500,
          subs: [{ code: "BALANCE", balance: 1250 }],
        }),
      )
    })

    it("asks for a payout age before showing projections", async () => {
      mockGetAssetConfig.mockResolvedValue(ok({ data: undefined }))
      const { user } = renderDialog(policyAsset)
      await user.click(screen.getByRole("tab", { name: "Projections" }))
      expect(
        await screen.findByText(/Set Payout Age \+ ensure your Profile/),
      ).toBeInTheDocument()
    })

    it("leaves out what no plan says, so the service assumes it", async () => {
      mockAssumptions = {}
      await openProjections()
      await waitFor(() => expect(mockProjectLumpSum).toHaveBeenCalled())
      expect(mockProjectLumpSum.mock.calls[0][0]).toEqual({
        monthlyContribution: 500,
        expectedReturnRate: 0.05,
        currentAge: 40,
        payoutAge: 65,
      })
      expect(screen.getByTestId("panel")).toBeInTheDocument()
    })

    it("switches between tabs", async () => {
      const user = await openPlanning()
      await user.click(screen.getByRole("tab", { name: "Details" }))
      expect(screen.getByDisplayValue("POL")).toBeInTheDocument()
      const tabs = screen.getByRole("tablist")
      expect(within(tabs).getAllByRole("tab")).toHaveLength(3)
    })
  })
})
