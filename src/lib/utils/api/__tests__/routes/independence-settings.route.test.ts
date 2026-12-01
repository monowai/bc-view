import settingsHandler from "@pages/api/independence/settings"

jest.mock("@lib/auth0", () => ({
  auth0: {
    getSession: jest.fn().mockResolvedValue({ user: { sub: "test-user" } }),
    getAccessToken: jest.fn().mockResolvedValue({ token: "test-token" }),
  },
}))

jest.mock("@utils/api/fetchHelper", () => ({
  requestInit: jest.fn(
    (token: string, method: string) =>
      ({
        method,
        headers: { Authorization: `Bearer ${token}` },
      }) as unknown,
  ),
}))

jest.mock("@utils/api/responseWriter", () => {
  const handleResponse = jest
    .fn()
    .mockImplementation(
      (_response: Response, res: { status: jest.Mock; json: jest.Mock }) => {
        res.status(200).json({})
      },
    )
  return {
    __esModule: true,
    default: handleResponse,
    handleResponse,
    fetchError: jest.fn(),
  }
})

jest.mock("@utils/api/bcConfig", () => ({
  getRetireUrl: (path: string): string => `http://retire.test${path}`,
}))

const mockFetch = jest
  .fn()
  .mockResolvedValue({ status: 200, ok: true, json: () => Promise.resolve({}) })
global.fetch = mockFetch as unknown as typeof fetch

type Req = Parameters<typeof settingsHandler>[0]
type Res = Parameters<typeof settingsHandler>[1]

const makeRes = (): Record<string, jest.Mock> => ({
  status: jest.fn().mockReturnThis(),
  end: jest.fn(),
  json: jest.fn(),
  setHeader: jest.fn(),
})

beforeEach(() => {
  jest.clearAllMocks()
})

describe("/api/independence/settings route", () => {
  it("forwards a spend account PATCH to svc-retire /settings", async () => {
    const spendAccount = { portfolioId: "p1", cashAssetId: "dbs" }
    await settingsHandler(
      {
        method: "PATCH",
        query: {},
        headers: {},
        body: { spendAccount },
      } as unknown as Req,
      makeRes() as unknown as Res,
    )

    expect(mockFetch).toHaveBeenCalledWith(
      "http://retire.test/settings",
      expect.objectContaining({ method: "PATCH" }),
    )
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      spendAccount,
    })
  })
})
