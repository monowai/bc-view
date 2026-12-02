import { schema, defaultValues, defaultStatusFor } from "./tradeFormConfig"

const trade = (type: string, quantity: number): Record<string, unknown> => ({
  ...defaultValues,
  type: { value: type, label: type },
  asset: "ABC",
  market: "US",
  tradeCurrency: { value: "USD", label: "USD" },
  quantity,
  price: 10,
})

describe("trade schema: quantity", () => {
  test.each(["BUY", "SELL", "ADD", "REDUCE"])(
    "a %s of zero shares is refused",
    async (type) => {
      await expect(schema.validate(trade(type, 0))).rejects.toThrow(
        "Quantity must be more than 0",
      )
    },
  )

  test.each(["BUY", "SELL"])("a %s of one share is accepted", async (type) => {
    await expect(schema.validate(trade(type, 1))).resolves.toBeTruthy()
  })

  test.each(["INCOME", "EXPENSE", "DIVI"])(
    "a %s needs no quantity",
    async (type) => {
      await expect(schema.validate(trade(type, 0))).resolves.toBeTruthy()
    },
  )
})

describe("defaultStatusFor", () => {
  test.each(["ADD", "REDUCE", "INCOME", "EXPENSE"])(
    "%s has already happened, so it opens Settled",
    (type) => {
      expect(defaultStatusFor(type).value).toBe("SETTLED")
    },
  )

  test.each(["BUY", "SELL", "SPLIT"])("%s opens Proposed", (type) => {
    expect(defaultStatusFor(type).value).toBe("PROPOSED")
  })
})
