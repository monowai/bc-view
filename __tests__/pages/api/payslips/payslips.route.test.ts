import { NextApiHandler } from "next"
import payslipsHandler from "@pages/api/payslips"
import payslipHandler from "@pages/api/payslips/[batch]/[payDate]"
import payslipSettleHandler from "@pages/api/payslips/[batch]/[payDate]/settle"
import payslipCpfHandler from "@pages/api/payslips/cpf"

jest.mock("@lib/auth0", () => ({
  auth0: {
    getSession: jest.fn().mockResolvedValue({ user: { sub: "u" } }),
    getAccessToken: jest.fn().mockResolvedValue({ token: "t" }),
  },
}))

jest.mock("@utils/api/fetchHelper", () => ({
  requestInit: (_token: string, method: string) => ({ method }),
}))

jest.mock("@utils/api/bcConfig", () => ({
  getDataUrl: (path = "") => `http://data.test${path}`,
  getRetireUrl: (path = "") => `http://retire.test${path}`,
}))

interface Res {
  status: jest.Mock
  setHeader: jest.Mock
  json: jest.Mock
  end: jest.Mock
}

function makeRes(): Res {
  return {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn(),
  }
}

const mockFetch = jest.fn()

async function call(
  handler: NextApiHandler,
  method: string,
  query: Record<string, string | string[]> = {},
  body?: unknown,
): Promise<Res> {
  const res = makeRes()
  await handler({ method, query, headers: {}, body } as never, res as never)
  return res
}

const ok = (data: unknown): unknown => ({
  status: 200,
  ok: true,
  json: () => Promise.resolve({ data }),
})

const request = {
  portfolioId: "pf-1",
  cashAssetId: "cash-sgd",
  tradeDate: "2026-11-25",
  grossSalary: 6000,
  tax: 0,
  cpfAssetId: "cpf-1",
  employeeContribution: 990,
}

beforeEach(() => {
  mockFetch.mockReset()
  mockFetch.mockResolvedValue(ok([]))
  global.fetch = mockFetch
  jest.spyOn(console, "error").mockImplementation(() => {})
})

describe("/api/payslips", () => {
  it("lists payslips from svc-data", async () => {
    const res = await call(payslipsHandler, "GET")
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/payslips",
      expect.objectContaining({ method: "GET" }),
    )
    expect(res.json).toHaveBeenCalledWith({ data: [] })
  })

  it("records a new payslip through svc-retire, which sets its CPF", async () => {
    await call(payslipsHandler, "POST", {}, request)
    expect(mockFetch).toHaveBeenCalledWith(
      "http://retire.test/payslips",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(request),
      }),
    )
  })

  it("rejects other methods", async () => {
    const res = await call(payslipsHandler, "DELETE")
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/payslips/[batch]/[payDate]", () => {
  const query = { batch: "rp-1", payDate: "2026-11-25" }

  it.each(["GET", "DELETE"])(
    "forwards %s to the payslip's batch and pay date",
    async (method) => {
      await call(payslipHandler, method, query)
      expect(mockFetch).toHaveBeenCalledWith(
        "http://data.test/payslips/rp-1/2026-11-25",
        expect.objectContaining({ method }),
      )
    },
  )

  it("amends through svc-retire, which sets the CPF again", async () => {
    await call(payslipHandler, "PUT", query, request)
    expect(mockFetch).toHaveBeenCalledWith(
      "http://retire.test/payslips/rp-1/2026-11-25",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify(request),
      }),
    )
  })

  it("refuses a path-traversing batch", async () => {
    const res = await call(payslipHandler, "GET", {
      batch: "..",
      payDate: "2026-11-25",
    })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it("rejects POST", async () => {
    const res = await call(payslipHandler, "POST", query, request)
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/payslips/[batch]/[payDate]/settle", () => {
  const query = { batch: "rp-1", payDate: "2026-11-25" }

  it("settles the payslip in svc-data and answers with it", async () => {
    const settled = { ...query, status: "SETTLED" }
    mockFetch.mockResolvedValue(ok(settled))

    const res = await call(payslipSettleHandler, "POST", query)

    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/payslips/rp-1/2026-11-25/settle",
      { method: "POST" },
    )
    expect(res.json).toHaveBeenCalledWith({ data: settled })
  })

  it("passes on svc-data's refusal with its status and message", async () => {
    mockFetch.mockResolvedValue({
      status: 404,
      ok: false,
      json: () => Promise.resolve({ message: "Payslip not found" }),
      text: () => Promise.resolve('{"message":"Payslip not found"}'),
    })

    const res = await call(payslipSettleHandler, "POST", query)

    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Payslip not found" }),
    )
  })

  it("refuses a path-traversing batch", async () => {
    const res = await call(payslipSettleHandler, "POST", {
      batch: "..",
      payDate: "2026-11-25",
    })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it.each(["GET", "PUT", "DELETE"])("rejects %s", async (method) => {
    const res = await call(payslipSettleHandler, method, query)
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/payslips/cpf", () => {
  it("previews from gross, pay date and currency, dropping any age", async () => {
    await call(payslipCpfHandler, "GET", {
      grossSalary: "6000",
      payDate: "2026-11-25",
      currency: "SGD",
      age: "40",
    })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://retire.test/payslips/cpf?grossSalary=6000&payDate=2026-11-25&currency=SGD",
      expect.objectContaining({ method: "GET" }),
    )
  })

  it("defaults the currency to SGD", async () => {
    await call(payslipCpfHandler, "GET", {
      grossSalary: "6000",
      payDate: "2026-11-25",
    })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://retire.test/payslips/cpf?grossSalary=6000&payDate=2026-11-25&currency=SGD",
      expect.anything(),
    )
  })
})
