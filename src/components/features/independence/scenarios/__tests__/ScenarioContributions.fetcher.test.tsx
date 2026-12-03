import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import ScenarioContributions from "@components/features/independence/scenarios/ScenarioContributions"

// Regression for DEMO-ISSUES #4 — "No pension or policy assets configured"
// even though the user has a CPF asset with isPension=true. Root cause was
// that ScenarioContributions passed the simpleFetcher *factory* to useSWR
// instead of invoking it with the key (`simpleFetcher(url)`). SWR then
// treated the factory function as the resolved data, the component read
// `configsResp?.data || []` (undefined → []), and the empty-state path
// was the only one ever rendered.
//
// We do NOT mock `swr` here — we want the real SWR runtime to resolve the
// fetcher exactly as it does in production. `simpleFetcher` is mocked to
// return a key-driven async result, and we assert that the rendered output
// contains the pension assets. A regressed wiring (passing the factory)
// would render the "No pension or policy assets configured" message.

const previewResponse: {
  data: { age: number | null } & Record<string, number | null>
} = {
  data: {
    age: 52,
    annualContribution: 12000,
    monthlyContribution: 1000,
    annualOa: 0,
    annualSa: 0,
    annualMa: 0,
    employeeRate: 0,
    employerRate: 0,
    cappedSalary: 0,
    wageCeiling: 0,
  },
}

const configsResponse = {
  data: [
    {
      assetId: "cpf-1",
      isPension: true,
      contributionFrequency: "MONTHLY",
      policyType: "CPF",
    },
  ],
  assetNames: { "cpf-1": "Mary's CPF" },
}

const contributionsResponse = { data: [] }

jest.mock("@utils/api/fetchHelper", () => {
  const simpleFetcher = jest.fn((url: string) => () => {
    if (url === "/api/assets/config") return Promise.resolve(configsResponse)
    if (url.startsWith("/api/independence/work-scenarios/"))
      return Promise.resolve(contributionsResponse)
    if (url.startsWith("/api/independence/cpf/contribution-preview"))
      return Promise.resolve(previewResponse)
    return Promise.resolve({ data: [] })
  })
  return {
    __esModule: true,
    simpleFetcher,
    ccyKey: "/api/currencies",
    holdingKey: () => "",
    portfoliosKey: "/api/portfolios",
  }
})

import { simpleFetcher } from "@utils/api/fetchHelper"

function renderInFreshSwrCache(currentAge: number | undefined = 45): void {
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ScenarioContributions
        scenarioId="scn-1"
        currency="SGD"
        monthlySalary={6250}
        currentAge={currentAge}
      />
    </SWRConfig>,
  )
}

describe("ScenarioContributions — SWR fetcher wiring", () => {
  beforeEach(() => {
    ;(simpleFetcher as jest.Mock).mockClear()
  })

  it("invokes simpleFetcher with each SWR key (not the factory itself)", async () => {
    renderInFreshSwrCache()
    await waitFor(() => {
      expect((simpleFetcher as jest.Mock).mock.calls.map((c) => c[0])).toEqual(
        expect.arrayContaining([
          "/api/assets/config",
          "/api/independence/work-scenarios/scn-1/contributions",
          expect.stringContaining("/api/independence/cpf/contribution-preview"),
        ]),
      )
    })
  })

  it("asks for the CPF preview in the scenario's currency", async () => {
    // svc-retire restates CPF's SGD limits in the salary's currency (svc-retire #348).
    renderInFreshSwrCache()
    await waitFor(() => {
      expect(
        (simpleFetcher as jest.Mock).mock.calls.map((c) => c[0]),
      ).toContain(
        "/api/independence/cpf/contribution-preview?monthlySalary=6250&currency=SGD",
      )
    })
  })

  it("asks for the CPF preview without an age, even when the browser knows none", async () => {
    renderInFreshSwrCache(undefined)
    await waitFor(() => {
      expect(
        (simpleFetcher as jest.Mock).mock.calls.map((c) => c[0]),
      ).toContain(
        "/api/independence/cpf/contribution-preview?monthlySalary=6250&currency=SGD",
      )
    })
  })

  it("shows the CPF figure at the age band svc-retire used", async () => {
    renderInFreshSwrCache()
    const figure = await screen.findByText("SGD 1,000")
    expect(figure).toHaveAttribute(
      "title",
      expect.stringContaining("age-52 band"),
    )
  })

  it("shows no CPF figure when svc-retire knows no age", async () => {
    previewResponse.data.age = null
    try {
      renderInFreshSwrCache()
      await screen.findByText("Mary's CPF")
      await waitFor(() => {
        expect(
          (simpleFetcher as jest.Mock).mock.calls.map((c) => c[0]),
        ).toContain(
          "/api/independence/cpf/contribution-preview?monthlySalary=6250&currency=SGD",
        )
      })
      const auto = screen.getByText("Auto from salary")
      expect(auto).toHaveAttribute(
        "title",
        expect.stringContaining("year of birth"),
      )
      expect(auto.getAttribute("title")).not.toContain("age-null")
      expect(screen.queryByText("SGD 1,000")).not.toBeInTheDocument()
    } finally {
      previewResponse.data.age = 52
    }
  })

  it("renders the pension asset when the configs SWR resolves with isPension=true", async () => {
    renderInFreshSwrCache()
    await waitFor(() => {
      expect(screen.getByText("Mary's CPF")).toBeInTheDocument()
    })
    expect(
      screen.queryByText(/No pension or policy assets configured/i),
    ).not.toBeInTheDocument()
  })
})
