import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { useAssetEditor } from "@components/features/holdings/useAssetEditor"
import { makeAsset } from "@test-fixtures/beancounter"

jest.mock("swr", () => ({
  __esModule: true,
  ...jest.requireActual("swr"),
  default: () => ({ data: undefined }),
  mutate: jest.fn(),
}))
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ admin: false }),
}))
jest.mock("@hooks/useCountries", () => ({
  useCountries: () => ({ countries: [], ownCode: "SG" }),
}))
jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({ preferences: {} }),
}))

const Editor = ({ rate }: { rate?: number }): React.ReactElement => {
  const { handleEditAsset, assetEditDialogs } = useAssetEditor(async () => {})
  const savings = makeAsset({
    id: "a1",
    code: "SAVE",
    displayCode: "SAVE",
    name: "Savings",
    market: { code: "PRIVATE" } as never,
    assetCategory: { id: "ACCOUNT", name: "Bank Account" },
    expectedReturnRate: rate,
  })
  return (
    <>
      <button onClick={() => handleEditAsset(savings)}>open</button>
      {assetEditDialogs}
    </>
  )
}

/** The return rate in the request that saves an account, by what the box was left at. */
async function sentRate(
  stored: number | undefined,
  typed?: string,
): Promise<unknown> {
  const user = userEvent.setup()
  const { unmount } = render(<Editor rate={stored} />)
  await user.click(screen.getByText("open"))
  const box = await screen.findByPlaceholderText("3.0")
  if (typed !== undefined) {
    await user.clear(box)
    if (typed) await user.type(box, typed)
  }
  await user.click(screen.getByRole("button", { name: "Save" }))
  const patch = (): [string, RequestInit] | undefined =>
    (global.fetch as jest.Mock).mock.calls.find(
      ([, init]) => init?.method === "PATCH",
    )
  await waitFor(() => expect(patch()).toBeDefined())
  const [url, init] = patch()!
  expect(url).toBe("/api/assets/a1")
  unmount()
  const body = JSON.parse(init.body as string)
  return "expectedReturnRate" in body ? body.expectedReturnRate : "absent"
}

describe("the return rate that is sent when an account is saved", () => {
  const realFetch = global.fetch
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: null }),
    })
  })
  afterEach(() => {
    global.fetch = realFetch
  })

  it.each<[string, number | undefined, string | undefined, unknown]>([
    ["is null for an emptied box, which clears it", 0.045, "", null],
    ["is the stored one for an untouched box", 0.045, undefined, 0.045],
    ["is a rate of 0 for 0", 0.045, "0", 0],
    ["is a stored rate of 0 again, untouched", 0, undefined, 0],
    // The dialog may not know of a stored one, so it does not clear it.
    ["is not in it for a box that was empty", undefined, undefined, "absent"],
  ])("%s", async (_what, stored, typed, sent) => {
    expect(await sentRate(stored, typed)).toBe(sent)
  })
})
