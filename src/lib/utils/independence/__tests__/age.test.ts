import {
  currentAgeFromSettings,
  isProfileIncomplete,
  planningHorizon,
  planRetirementAge,
  resolveDisplayAges,
} from "../age"

describe("currentAgeFromSettings", () => {
  it("returns undefined when yearOfBirth is missing", () => {
    expect(currentAgeFromSettings(undefined)).toBeUndefined()
    expect(currentAgeFromSettings({})).toBeUndefined()
  })

  it("computes age from yearOfBirth alone", () => {
    const thisYear = new Date().getFullYear()
    expect(currentAgeFromSettings({ yearOfBirth: thisYear - 40 })).toBe(40)
  })
})

describe("resolveDisplayAges", () => {
  // bc-view #1144: svc-retire echoes the demographics it actually used
  // (RetirementProjection.planInputs) — the backend is authoritative, so
  // the echo must win over any client-derived value whenever a projection
  // has landed, for every plan (not just shared ones).
  const local = { currentAge: 46, retirementAge: 65, lifeExpectancy: 90 }

  it("prefers the projection echo over the locally-derived values", () => {
    const result = resolveDisplayAges(
      { currentAge: 47, retirementAge: 62, lifeExpectancy: 92 },
      local,
    )
    expect(result).toEqual({
      currentAge: 47,
      retirementAge: 62,
      lifeExpectancy: 92,
    })
  })

  it("falls back to local values field-by-field when the echo is partial", () => {
    const result = resolveDisplayAges({ currentAge: 47 }, local)
    expect(result).toEqual({
      currentAge: 47,
      retirementAge: 65,
      lifeExpectancy: 90,
    })
  })

  it("falls back to local values entirely when no projection has landed yet", () => {
    const result = resolveDisplayAges(undefined, local)
    expect(result).toEqual(local)
  })

  it("knows no age that neither the echo nor the reader's settings carry", () => {
    expect(resolveDisplayAges(undefined, {})).toEqual({})
  })
})

describe("planRetirementAge", () => {
  it("is the age at retiredOn when the user has retired", () => {
    expect(
      planRetirementAge({
        yearOfBirth: 1960,
        monthOfBirth: 1,
        targetIndependenceAge: 70,
        retiredOn: "2024-03-01",
      }),
    ).toBe(64)
  })

  it("applies the birth-month rule at the retirement date", () => {
    const base = { yearOfBirth: 1960, targetIndependenceAge: 70 }
    // Retired in March: born in March has turned 64, born in April has not.
    expect(
      planRetirementAge({ ...base, monthOfBirth: 3, retiredOn: "2024-03-01" }),
    ).toBe(64)
    expect(
      planRetirementAge({ ...base, monthOfBirth: 4, retiredOn: "2024-03-01" }),
    ).toBe(63)
  })

  it("falls back to the target age when yearOfBirth is missing", () => {
    expect(
      planRetirementAge({ targetIndependenceAge: 62, retiredOn: "2024-03-01" }),
    ).toBe(62)
  })

  it("uses a stored retiredOn without reading the clock, as svc-retire does", () => {
    expect(
      planRetirementAge({
        yearOfBirth: 1960,
        monthOfBirth: 1,
        targetIndependenceAge: 70,
        retiredOn: "2099-01-01",
      }),
    ).toBe(139)
  })

  it("is the target age when the user has not retired", () => {
    expect(
      planRetirementAge({
        yearOfBirth: 1980,
        targetIndependenceAge: 60,
        retiredOn: null,
      }),
    ).toBe(60)
    expect(planRetirementAge(undefined)).toBeUndefined()
  })

  it("is not known when svc-retire sends null for a target never set", () => {
    const settings = JSON.parse(
      '{"yearOfBirth":1980,"targetIndependenceAge":null,"retiredOn":null}',
    )
    expect(planRetirementAge(settings)).toBeUndefined()
  })
})

describe("planningHorizon", () => {
  it("runs from the retirement age to the life expectancy", () => {
    expect(
      planningHorizon({ targetIndependenceAge: 60, lifeExpectancy: 92 }),
    ).toBe(32)
  })

  it("is not known when either age is not set", () => {
    expect(planningHorizon({ lifeExpectancy: 92 })).toBeUndefined()
    expect(planningHorizon({ targetIndependenceAge: 60 })).toBeUndefined()
    expect(planningHorizon(undefined)).toBeUndefined()
  })
})

describe("isProfileIncomplete", () => {
  const complete = {
    yearOfBirth: 1980,
    monthOfBirth: 6,
    targetIndependenceAge: 60,
    lifeExpectancy: 90,
  }

  it("is complete with a birth year and month, a retirement age and a life expectancy", () => {
    expect(isProfileIncomplete(complete)).toBe(false)
  })

  it.each(["yearOfBirth", "monthOfBirth", "lifeExpectancy"] as const)(
    "is incomplete without %s",
    (field) => {
      expect(isProfileIncomplete({ ...complete, [field]: undefined })).toBe(
        true,
      )
    },
  )

  it("is incomplete with neither a target age nor a retired date", () => {
    expect(
      isProfileIncomplete({ ...complete, targetIndependenceAge: undefined }),
    ).toBe(true)
  })

  it("takes the retirement age from the date a retired user stopped", () => {
    expect(
      isProfileIncomplete({
        ...complete,
        targetIndependenceAge: undefined,
        retiredOn: "2024-01-31",
      }),
    ).toBe(false)
  })
})
