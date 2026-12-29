import React from "react"
import { render } from "@testing-library/react"
import PensionProjectionPanel from "@components/features/independence/scenarios/PensionProjectionPanel"
import type { PolicyAssumptions } from "@lib/independence/policyAssumptions"

const mockKeys: (string | null)[] = []
jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => {
    mockKeys.push(key)
    return { data: undefined, error: undefined, isLoading: false }
  },
}))

let mockAssumptions: PolicyAssumptions | undefined
jest.mock("@components/features/independence/usePolicyAssumptions", () => ({
  usePolicyAssumptions: () => mockAssumptions,
}))

const policyKeys = (): (string | null)[] =>
  mockKeys.filter((k) => k?.includes("/cpf/policy-balance-series"))

const renderPolicy = (): void => {
  render(
    <PensionProjectionPanel
      policyType="GENERIC"
      currency="NZD"
      currentAge={50}
      payoutAge={65}
      monthlyContribution={100}
      expectedReturnRate={0.05}
    />,
  )
}

describe("PensionProjectionPanel", () => {
  beforeEach(() => {
    mockKeys.length = 0
    mockAssumptions = { inflationRate: 0.03, retirementAge: 60 }
  })

  it("asks for the CPF balance series in the asset's currency", () => {
    // Balances and pay are in the asset's currency; svc-retire restates CPF's
    // SGD limits in it (svc-retire #348).
    render(
      <PensionProjectionPanel
        policyType="CPF"
        currency="NZD"
        currentAge={50}
        subAccounts={[{ code: "OA", balance: 1000 }]}
      />,
    )

    const cpfKey = mockKeys.find((k) => k?.includes("/cpf/balance-series"))
    expect(cpfKey).toContain("&currency=NZD")
  })

  it("has the premiums rise and stop as in the plan", () => {
    renderPolicy()
    expect(policyKeys()[0]).toContain("&inflationRate=0.03&retirementAge=60")
  })

  it("leaves out what no plan says", () => {
    mockAssumptions = {}
    renderPolicy()
    expect(policyKeys()[0]).toMatch(/&expectedReturnRate=0.05$/)
  })

  it("waits for the plan before asking for a policy's balances", () => {
    mockAssumptions = undefined
    renderPolicy()
    expect(policyKeys()).toEqual([])
  })
})
