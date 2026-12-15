import {
  homeView,
  INVEST_STRIP,
  loggedSpendMonths,
  PANEL_LINKS,
  type HomeFacts,
  type HomeStep,
  type HomeView,
  type TodayItem,
} from "./homeState"

/** A user who signed up and has done nothing yet. */
const NEW_USER: HomeFacts = {
  portfolioCount: 0,
  payslipDates: [],
  payslipTemplate: null,
  hasRecurringPayslip: false,
  spendMonthCount: 0,
  profileComplete: false,
  workScenarioCount: 0,
  journeyPhased: false,
  statements: [],
  proposedCount: 0,
}

/** Steps 1 to 3 done, nothing waiting. */
const SET_UP: HomeFacts = {
  ...NEW_USER,
  portfolioCount: 2,
  payslipDates: ["2026-11-25"],
  spendMonthCount: 3,
  profileComplete: true,
  workScenarioCount: 1,
  journeyPhased: true,
}

const facts = (overrides: Partial<HomeFacts>, from = NEW_USER): HomeFacts => ({
  ...from,
  ...overrides,
})

function pathOf(view: HomeView): Extract<HomeView, { kind: "path" }> {
  if (view.kind !== "path") throw new Error("expected the path")
  return view
}

function todayOf(view: HomeView): Extract<HomeView, { kind: "today" }> {
  if (view.kind !== "today") throw new Error("expected today's list")
  return view
}

const stepsOf = (overrides: Partial<HomeFacts>, from = NEW_USER): HomeStep[] =>
  pathOf(homeView(facts(overrides, from))).steps

const needsOf = (
  overrides: Partial<HomeFacts>,
): Extract<HomeView, { kind: "today" }>["needs"] =>
  todayOf(homeView(facts(overrides, SET_UP))).needs

/** Everything that needs the user, the wealth panel's items first. */
const itemsOf = (overrides: Partial<HomeFacts>): TodayItem[] => {
  const needs = needsOf(overrides)
  return [...needs.wealth.items, ...needs.independence.items]
}

const statement = {
  id: "st-1",
  kind: "CARD" as const,
  issuer: "DBS",
  statementDate: "2026-11-30",
  lines: 48,
  unconfirmed: 12,
}

describe("homeView: the path", () => {
  it("shows four steps, in order, to a new user", () => {
    const steps = stepsOf({})
    expect(steps.map((s) => s.title)).toEqual([
      "Put everything in one place",
      "Tell it what you earn and spend",
      "Build your independence plan",
      "Test it against bad markets",
    ])
    expect(steps.map((s) => s.status)).toEqual([
      "current",
      "next",
      "next",
      "next",
    ])
  })

  it("marks step 1 done once the user has a portfolio", () => {
    expect(stepsOf({ portfolioCount: 1 })[0].status).toBe("done")
    expect(stepsOf({ portfolioCount: 0 })[0].status).toBe("current")
  })

  it("summarises a done step 1 by its portfolios", () => {
    expect(stepsOf({ portfolioCount: 1 })[0].text).toBe("You have 1 portfolio.")
    expect(stepsOf({ portfolioCount: 3 })[0].text).toBe(
      "You have 3 portfolios.",
    )
  })

  describe("step 2: earnings and spending", () => {
    const step2 = (overrides: Partial<HomeFacts>): HomeStep =>
      stepsOf({ portfolioCount: 1, ...overrides })[1]
    const part = (step: HomeStep, label: string): boolean | undefined =>
      step.parts.find((p) => p.label === label)?.done

    it("counts earnings from a recorded payslip", () => {
      expect(
        part(step2({ payslipDates: ["2026-11-25"] }), "What you earn"),
      ).toBe(true)
    })

    it("counts earnings from the current work scenario's payslip template", () => {
      expect(
        part(
          step2({ payslipTemplate: { payDate: "2026-12-25" } }),
          "What you earn",
        ),
      ).toBe(true)
    })

    it("counts earnings from a recurring payslip", () => {
      expect(part(step2({ hasRecurringPayslip: true }), "What you earn")).toBe(
        true,
      )
    })

    it("has no earnings with no payslip, template or recurring payslip", () => {
      expect(part(step2({}), "What you earn")).toBe(false)
    })

    it("counts spending once a month is logged", () => {
      expect(part(step2({ spendMonthCount: 1 }), "What you spend")).toBe(true)
      expect(part(step2({ spendMonthCount: 0 }), "What you spend")).toBe(false)
    })

    it("is done only when both parts are", () => {
      expect(step2({ payslipDates: ["2026-11-25"] }).status).toBe("current")
      expect(step2({ spendMonthCount: 2 }).status).toBe("current")
      expect(
        step2({ payslipDates: ["2026-11-25"], spendMonthCount: 2 }).status,
      ).toBe("done")
    })

    it("offers both dialogs with nothing recorded, the payslip as primary", () => {
      expect(step2({}).actions).toEqual([
        {
          label: "Enter a payslip",
          target: { kind: "payslip" },
          primary: true,
        },
        {
          label: "Log this month's spending",
          target: { kind: "spend" },
          primary: false,
        },
      ])
    })

    it("offers only the missing part, as primary", () => {
      expect(step2({ hasRecurringPayslip: true }).actions).toEqual([
        {
          label: "Log this month's spending",
          target: { kind: "spend" },
          primary: true,
        },
      ])
      expect(step2({ spendMonthCount: 1 }).actions).toEqual([
        {
          label: "Enter a payslip",
          target: { kind: "payslip" },
          primary: true,
        },
      ])
    })

    it.each([
      [
        { payslipTemplate: { payDate: "2026-12-25" }, spendMonthCount: 3 },
        "Payslip template set, 3 months of spending logged.",
      ],
      [
        { hasRecurringPayslip: true, spendMonthCount: 1 },
        "Recurring payslip set, 1 month of spending logged.",
      ],
      [
        { payslipDates: ["2026-10-25", "2026-11-25"], spendMonthCount: 2 },
        "2 payslips recorded, 2 months of spending logged.",
      ],
    ])("summarises a done step 2 (%#)", (overrides, text) => {
      expect(step2(overrides).text).toBe(text)
    })
  })

  describe("step 3: the independence plan", () => {
    const step3 = (overrides: Partial<HomeFacts>): HomeStep =>
      stepsOf({
        portfolioCount: 1,
        hasRecurringPayslip: true,
        spendMonthCount: 1,
        ...overrides,
      })[2]

    it("lists about you, work and stages as its checklist", () => {
      expect(
        step3({ profileComplete: true, workScenarioCount: 1 }).parts,
      ).toEqual([
        { label: "About you", done: true },
        { label: "Work", done: true },
        { label: "Stages", done: false },
      ])
    })

    it("needs a complete profile for About you", () => {
      expect(step3({ profileComplete: false }).parts[0].done).toBe(false)
    })

    it("needs a work scenario for Work", () => {
      expect(step3({ workScenarioCount: 0 }).parts[1].done).toBe(false)
    })

    it("needs a phased journey for Stages", () => {
      expect(step3({ journeyPhased: true }).parts[2].done).toBe(true)
    })

    it.each([
      [{}, "Continue with about you", "/independence?view=profile"],
      [
        { profileComplete: true },
        "Continue with work",
        "/independence?view=work",
      ],
      [
        { profileComplete: true, workScenarioCount: 1 },
        "Continue with stages",
        "/independence?view=stages",
      ],
    ])(
      "continues with the first unfinished part (%#)",
      (overrides, label, href) => {
        expect(step3(overrides).actions).toEqual([
          { label, target: { kind: "link", href }, primary: true },
          {
            label: "Use the guided setup",
            target: { kind: "link", href: "/independence/setup" },
            primary: false,
          },
        ])
      },
    )

    it("is done, out of order, while an earlier step is still open", () => {
      const steps = stepsOf({
        portfolioCount: 1,
        profileComplete: true,
        workScenarioCount: 1,
        journeyPhased: true,
      })
      expect(steps.map((s) => s.status)).toEqual([
        "done",
        "current",
        "done",
        "next",
      ])
    })
  })

  it("never marks step 4 done, and calls it next rather than locked", () => {
    const step4 = stepsOf({ portfolioCount: 1 })[3]
    expect(step4.status).toBe("next")
    expect(step4.actions).toEqual([])
  })

  it("makes the first step not done the current one", () => {
    expect(
      stepsOf({ spendMonthCount: 1, hasRecurringPayslip: true }).map(
        (s) => s.status,
      ),
    ).toEqual(["current", "done", "next", "next"])
  })

  it("gives step 1 its four ways in, guided setup as primary", () => {
    expect(stepsOf({})[0].actions).toEqual([
      {
        label: "Start guided setup",
        target: { kind: "link", href: "/onboarding" },
        primary: true,
      },
      {
        label: "Add a portfolio",
        target: { kind: "link", href: "/portfolios/__NEW__" },
        primary: false,
      },
      {
        label: "Import a broker statement",
        target: { kind: "link", href: "/brokers/import" },
        primary: false,
      },
      {
        label: "Open a brokerage account",
        target: { kind: "link", href: "/tools/open-brokerage" },
        primary: false,
      },
    ])
  })

  it("has exactly one primary action on the whole path", () => {
    const cases: Partial<HomeFacts>[] = [
      {},
      { portfolioCount: 1 },
      { portfolioCount: 1, spendMonthCount: 1 },
      { portfolioCount: 1, spendMonthCount: 1, hasRecurringPayslip: true },
    ]
    for (const overrides of cases) {
      const primaries = stepsOf(overrides)
        .flatMap((s) => s.actions)
        .filter((a) => a.primary)
      expect(primaries).toHaveLength(1)
    }
  })

  it("gives steps after the current one no actions", () => {
    const steps = stepsOf({})
    expect(steps.slice(1).flatMap((s) => s.actions)).toEqual([])
  })

  it("heads the page with the current step's number", () => {
    expect(pathOf(homeView(NEW_USER)).heading).toBe("You are on step 1 of 4")
    expect(pathOf(homeView(facts({ portfolioCount: 1 }))).heading).toBe(
      "You are on step 2 of 4",
    )
    expect(
      pathOf(
        homeView(
          facts({
            portfolioCount: 1,
            hasRecurringPayslip: true,
            spendMonthCount: 1,
          }),
        ),
      ).heading,
    ).toBe("You are on step 3 of 4")
  })

  it("labels the progress bar with the steps done", () => {
    expect(pathOf(homeView(NEW_USER)).progressLabel).toBe("0 of 4 steps done")
    expect(pathOf(homeView(facts({ portfolioCount: 1 }))).progressLabel).toBe(
      "1 of 4 steps done",
    )
  })
})

describe("homeView: today's list", () => {
  it("replaces the path once steps 1, 2 and 3 are done", () => {
    expect(homeView(SET_UP).kind).toBe("today")
    expect(homeView(facts({ journeyPhased: false }, SET_UP)).kind).toBe("path")
  })

  it("says nothing is needed in a panel with nothing waiting", () => {
    expect(needsOf({})).toEqual({
      wealth: { items: [], quiet: "Nothing needed here." },
      independence: { items: [], quiet: "Nothing needed here." },
    })
  })

  it("drops the quiet line from a panel that has an item", () => {
    const needs = needsOf({ proposedCount: 2 })
    expect(needs.wealth.quiet).toBeNull()
    expect(needs.independence.quiet).toBe("Nothing needed here.")
  })

  describe("card statements", () => {
    it("lists a statement with lines left to confirm", () => {
      expect(itemsOf({ statements: [statement] })).toEqual([
        {
          id: "statement:st-1",
          area: "independence",
          title: "Finish confirming your DBS November 2026 card statement",
          text: "36 of 48 lines confirmed. None of its spend counts in your plan until the last line is confirmed.",
          action: {
            label: "Continue",
            target: { kind: "statement" },
            primary: true,
          },
        },
      ])
    })

    it("leaves out a statement whose lines are all confirmed", () => {
      expect(
        itemsOf({ statements: [{ ...statement, unconfirmed: 0 }] }),
      ).toEqual([])
    })

    it("lists one item per unconfirmed statement", () => {
      const items = itemsOf({
        statements: [
          statement,
          { ...statement, id: "st-2", unconfirmed: 0 },
          { ...statement, id: "st-3", statementDate: "2026-10-31" },
        ],
      })
      expect(items.map((i) => i.id)).toEqual([
        "statement:st-1",
        "statement:st-3",
      ])
    })

    it("names a statement without an issuer or a date by what is known", () => {
      expect(
        itemsOf({ statements: [{ ...statement, issuer: null }] })[0].title,
      ).toBe("Finish confirming your November 2026 card statement")
      expect(
        itemsOf({
          statements: [{ ...statement, statementDate: null, kind: "BANK" }],
        })[0].title,
      ).toBe("Finish confirming your DBS bank statement")
    })
  })

  describe("proposed transactions", () => {
    it("asks for a review when any are waiting", () => {
      expect(itemsOf({ proposedCount: 4 })).toEqual([
        {
          id: "proposed",
          area: "wealth",
          title: "Review 4 transactions we found for you",
          text: "They stay out of your totals until you accept them.",
          action: {
            label: "Review",
            target: { kind: "link", href: "/trns/proposed" },
            primary: true,
          },
        },
      ])
    })

    it("uses the singular for one", () => {
      expect(itemsOf({ proposedCount: 1 })[0].title).toBe(
        "Review 1 transaction we found for you",
      )
    })

    it("says nothing when none are waiting", () => {
      expect(itemsOf({ proposedCount: 0 })).toEqual([])
    })
  })

  describe("payslip due", () => {
    const due: Partial<HomeFacts> = {
      payslipTemplate: { payDate: "2026-12-25" },
      hasRecurringPayslip: false,
      payslipDates: ["2026-11-25"],
    }

    it("asks for the payslip of the template's pay date", () => {
      expect(itemsOf(due)).toEqual([
        {
          id: "payslip",
          area: "independence",
          title: "Enter your payslip for 25 December",
          text: "Payslips set the savings your plan assumes.",
          action: {
            label: "Enter payslip",
            target: { kind: "payslip" },
            primary: true,
          },
        },
      ])
    })

    it("is not due without a payslip template", () => {
      expect(itemsOf({ ...due, payslipTemplate: null })).toEqual([])
    })

    it("is not due when a recurring payslip posts it", () => {
      expect(itemsOf({ ...due, hasRecurringPayslip: true })).toEqual([])
    })

    it("is not due once a payslip is recorded for that pay date", () => {
      expect(
        itemsOf({ ...due, payslipDates: ["2026-12-25", "2026-11-25"] }),
      ).toEqual([])
    })
  })

  const everything: Partial<HomeFacts> = {
    statements: [statement, { ...statement, id: "st-2" }],
    proposedCount: 2,
    payslipTemplate: { payDate: "2026-12-25" },
  }

  it("puts proposed transactions under wealth", () => {
    expect(needsOf(everything).wealth.items.map((i) => i.id)).toEqual([
      "proposed",
    ])
  })

  it("puts statements, then the payslip, under independence", () => {
    expect(needsOf(everything).independence.items.map((i) => i.id)).toEqual([
      "statement:st-1",
      "statement:st-2",
      "payslip",
    ])
  })

  it("gives every item the area of the panel it is in", () => {
    const needs = needsOf(everything)
    expect(needs.wealth.items.every((i) => i.area === "wealth")).toBe(true)
    expect(
      needs.independence.items.every((i) => i.area === "independence"),
    ).toBe(true)
  })

  it("makes only the first item's action primary, in each panel", () => {
    const needs = needsOf(everything)
    expect(needs.wealth.items.map((i) => i.action.primary)).toEqual([true])
    expect(needs.independence.items.map((i) => i.action.primary)).toEqual([
      true,
      false,
      false,
    ])
  })
})

describe("the fixed links", () => {
  it("leads from the wealth panel to holdings, import and rebalance", () => {
    expect(PANEL_LINKS.wealth.map((l) => [l.label, l.href])).toEqual([
      ["Holdings and income", "/holdings/aggregated"],
      ["Add or import", "/brokers/import"],
      ["Rebalance", "/rebalance/models"],
    ])
  })

  it("leads from the independence panel to the path, records and the profile", () => {
    expect(PANEL_LINKS.independence.map((l) => [l.label, l.href])).toEqual([
      ["Your path", "/independence?view=plan"],
      ["Payslips and spending", "/records"],
      ["Change your retirement age", "/independence?view=profile"],
    ])
  })

  it("gives every link a hint of what is behind it", () => {
    const links = [...PANEL_LINKS.wealth, ...PANEL_LINKS.independence]
    expect(links.every((l) => l.hint.length > 0)).toBe(true)
  })

  it("opens Invest on the models", () => {
    expect(INVEST_STRIP.action).toEqual({
      label: "Open Invest",
      href: "/rebalance/models",
    })
  })
})

describe("loggedSpendMonths", () => {
  it("counts the months the user recorded, not those estimated for them", () => {
    expect(
      loggedSpendMonths([
        { estimated: false },
        { estimated: true },
        { estimated: false },
      ]),
    ).toBe(2)
    expect(loggedSpendMonths([{ estimated: true }])).toBe(0)
    expect(loggedSpendMonths([])).toBe(0)
  })
})
