import { statementRefusal } from "@utils/agent/statementRefusal"

const refusal = (status: number, body: unknown): Response =>
  ({
    status,
    ok: false,
    json: () => Promise.resolve(body),
  }) as unknown as Response

describe("statementRefusal", () => {
  it("names a spent weekly AI allowance, not a busy service", async () => {
    const said = await statementRefusal(
      refusal(429, { code: "ai-quota", message: "Weekly AI limit reached" }),
    )

    expect(said).toMatch(/used this week's AI questions/i)
  })

  it("names AI turned off by an administrator", async () => {
    const said = await statementRefusal(
      refusal(403, { code: "ai-disabled", message: "AI disabled" }),
    )

    expect(said).toMatch(/AI is turned off for your account/i)
  })

  it("asks an unverified user to confirm their email", async () => {
    const said = await statementRefusal(
      refusal(403, { code: "email-unverified", message: "Email unverified" }),
    )

    expect(said).toMatch(/Confirm your email/i)
  })

  it("falls back to the access copy for a 403 with no known code", async () => {
    const said = await statementRefusal(refusal(403, { message: "Forbidden" }))

    expect(said).toMatch(/cannot read statements/i)
  })
})
