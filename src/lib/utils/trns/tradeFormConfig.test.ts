import { schema, defaultValues, defaultStatusFor } from "./tradeFormConfig"

const trade = (
  type: string,
  quantity: number | undefined,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  ...defaultValues,
  type: { value: type, label: type },
  asset: "ABC",
  market: "US",
  tradeCurrency: { value: "USD", label: "USD" },
  quantity,
  price: 10,
  tradeAmount: 100,
  ...overrides,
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

describe("trade schema: required amounts", () => {
  test("a cleared quantity is refused, not saved as 0", async () => {
    await expect(schema.validate(trade("BUY", undefined))).rejects.toThrow(
      "Quantity must be more than 0",
    )
  })

  test.each(["BUY", "SELL"])("a %s needs a price above 0", async (type) => {
    await expect(schema.validate(trade(type, 1, { price: 0 }))).rejects.toThrow(
      "Price must be more than 0",
    )
    await expect(
      schema.validate(trade(type, 1, { price: undefined })),
    ).rejects.toThrow("Price must be more than 0")
  })

  test.each(["ADD", "REDUCE", "DIVI", "SPLIT"])(
    "a %s may carry a zero price",
    async (type) => {
      await expect(
        schema.validate(trade(type, 1, { price: 0 })),
      ).resolves.toBeTruthy()
    },
  )

  test("a split needs a ratio above 0", async () => {
    await expect(schema.validate(trade("SPLIT", 0))).rejects.toThrow(
      "Split ratio must be more than 0",
    )
  })

  test("a dividend needs an amount above 0", async () => {
    await expect(
      schema.validate(trade("DIVI", 100, { tradeAmount: 0 })),
    ).rejects.toThrow("Dividend amount must be more than 0")
  })

  test.each(["INCOME", "EXPENSE"])(
    "a %s needs an amount above 0",
    async (type) => {
      await expect(
        schema.validate(trade(type, 0, { tradeAmount: undefined })),
      ).rejects.toThrow("Amount must be more than 0")
    },
  )

  test("blank fees and tax count as 0", async () => {
    const valid = await schema.validate(
      trade("BUY", 1, { fees: undefined, tax: undefined }),
    )
    expect(valid.fees).toBe(0)
    expect(valid.tax).toBe(0)
  })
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
