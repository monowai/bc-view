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

    expect(said).toEqual({
      message: expect.stringMatching(/used this week's AI questions/i),
    })
  })

  it("names AI turned off by an administrator", async () => {
    const said = await statementRefusal(
      refusal(403, { code: "ai-disabled", message: "AI disabled" }),
    )

    expect(said).toEqual({
      message: expect.stringMatching(/AI is turned off for your account/i),
    })
  })

  it("asks an unverified user to confirm their email", async () => {
    const said = await statementRefusal(
      refusal(403, { code: "email-unverified", message: "Email unverified" }),
    )

    expect(said).toEqual({
      message: expect.stringMatching(/Confirm your email/i),
    })
  })

  it("falls back to the access copy for a 403 with no known code", async () => {
    const said = await statementRefusal(refusal(403, { message: "Forbidden" }))

    expect(said).toEqual({
      message: expect.stringMatching(/cannot read statements/i),
    })
  })

  it("waits on the user's consent to send an image whole", async () => {
    const said = await statementRefusal(
      refusal(422, {
        code: "image-consent-required",
        message: "An image of a statement is sent whole",
      }),
    )

    expect(said).toEqual({ imageConsent: true })
  })

  it("says why a 422 without that code was not read", async () => {
    const said = await statementRefusal(
      refusal(422, { message: "No card transactions were found" }),
    )

    expect(said).toEqual({
      message: expect.stringMatching(/No card transactions were found/),
    })
  })
})
