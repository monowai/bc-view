import { formatDate, formatMoney } from "@utils/formatters"
import { makePayslip } from "@test-fixtures/payslip"
import {
  currentPayslipTemplate,
  homeView,
  INVEST_STRIP,
  loggedSpendMonths,
  NOTHING_NEEDED,
  PANEL_LINKS,
  payslipRecurs,
  proposedPayslips,
  needsInstitutionCount,
  valuationsDueCount,
  type HomeFacts,
  type HomeStep,
  type HomeView,
  type PanelItem,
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
  proposedPayslips: [],
  hideValues: false,
  valuationsDue: 0,
  needsInstitution: 0,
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

function questionsOf(view: HomeView): Extract<HomeView, { kind: "questions" }> {
  if (view.kind !== "questions") throw new Error("expected the two questions")
  return view
}

const stepsOf = (overrides: Partial<HomeFacts>, from = NEW_USER): HomeStep[] =>
  pathOf(homeView(facts(overrides, from))).steps

const panelsOf = (
  overrides: Partial<HomeFacts>,
): Extract<HomeView, { kind: "questions" }>["items"] =>
  questionsOf(homeView(facts(overrides, SET_UP))).items

/** Everything that needs the user, the wealth panel's items first. */
const itemsOf = (overrides: Partial<HomeFacts>): PanelItem[] => {
  const panels = panelsOf(overrides)
  return [...panels.wealth, ...panels.independence]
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

    it("offers both dialogs with nothing recorded, the payslip first", () => {
      expect(step2({}).actions).toEqual([
        {
          label: "Enter a payslip",
          target: { kind: "payslip" },
        },
        {
          label: "Log this month's spending",
          target: { kind: "spend" },
        },
      ])
    })

    it("offers only the missing part", () => {
      expect(step2({ hasRecurringPayslip: true }).actions).toEqual([
        {
          label: "Log this month's spending",
          target: { kind: "spend" },
        },
      ])
      expect(step2({ spendMonthCount: 1 }).actions).toEqual([
        {
          label: "Enter a payslip",
          target: { kind: "payslip" },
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
          { label, target: { kind: "link", href } },
          {
            label: "Use the guided setup",
            target: { kind: "link", href: "/independence/setup" },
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

  it("gives step 1 its four ways in, guided setup first", () => {
    expect(stepsOf({})[0].actions).toEqual([
      {
        label: "Start guided setup",
        target: { kind: "link", href: "/onboarding" },
      },
      {
        label: "Add a portfolio",
        target: { kind: "link", href: "/portfolios/__NEW__" },
      },
      {
        label: "Import a broker statement",
        target: { kind: "link", href: "/brokers/import" },
      },
      {
        label: "Open a brokerage account",
        target: { kind: "link", href: "/tools/open-brokerage" },
      },
    ])
  })

  it("offers a done step its own links, and the current step its own", () => {
    const [done, current] = stepsOf({ portfolioCount: 1 })
    expect(done.actions.map((a) => a.label)).toEqual([
      "Open net worth",
      "Add a portfolio",
    ])
    expect(current.actions.map((a) => a.label)).toEqual([
      "Enter a payslip",
      "Log this month's spending",
    ])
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

describe("homeView: the two questions", () => {
  it("replaces the path once steps 1, 2 and 3 are done", () => {
    expect(homeView(SET_UP).kind).toBe("questions")
    expect(homeView(facts({ journeyPhased: false }, SET_UP)).kind).toBe("path")
  })

  it("gives a panel with nothing waiting no items", () => {
    expect(panelsOf({})).toEqual({ wealth: [], independence: [] })
  })

  it("words the line a panel shows in place of its items", () => {
    expect(NOTHING_NEEDED).toBe("Nothing needed here.")
  })

  describe("card statements", () => {
    it("lists a statement with lines left to confirm", () => {
      expect(itemsOf({ statements: [statement] })).toEqual([
        {
          id: "statement:st-1",
          title: "Finish confirming your DBS November 2026 card statement",
          text: "36 of 48 lines confirmed. None of its spend counts in your plan until the last line is confirmed.",
          action: {
            label: "Continue",
            target: {
              kind: "spend",
              tab: "statement",
              statement: { id: "st-1", kind: "CARD" },
            },
          },
        },
      ])
    })

    it("continues a bank statement as a bank statement", () => {
      const [item] = itemsOf({
        statements: [{ ...statement, id: "st-9", kind: "BANK" }],
      })
      expect(item.action.target).toEqual({
        kind: "spend",
        tab: "statement",
        statement: { id: "st-9", kind: "BANK" },
      })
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
          title: "Review 4 transactions we found for you",
          text: "They stay out of your totals until you accept them.",
          action: {
            label: "Review",
            target: { kind: "link", href: "/trns/proposed" },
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

  describe("assets with no institution", () => {
    it("points to the institutions page when svc-data counts some", () => {
      expect(itemsOf({ needsInstitution: 3 })).toEqual([
        {
          id: "institutions",
          title: "3 assets need an institution",
          text: "Update values groups your accounts and funds by institution.",
          action: {
            label: "Choose institutions",
            target: { kind: "link", href: "/accounts/institutions" },
          },
        },
      ])
    })

    it("uses the singular for one", () => {
      expect(itemsOf({ needsInstitution: 1 })[0].title).toBe(
        "1 asset needs an institution",
      )
    })

    it("says nothing when none do", () => {
      expect(itemsOf({ needsInstitution: 0 })).toEqual([])
    })
  })

  describe("asset values due", () => {
    it("asks for fresh values when svc-data says some are due", () => {
      expect(itemsOf({ valuationsDue: 3 })).toEqual([
        {
          id: "valuations",
          title: "Update asset values",
          text: "3 accounts and funds need a fresh value.",
          action: {
            label: "Update values",
            target: { kind: "link", href: "/accounts/update-values" },
          },
        },
      ])
    })

    it("uses the singular for one", () => {
      expect(itemsOf({ valuationsDue: 1 })[0].text).toBe(
        "1 account or fund needs a fresh value.",
      )
    })

    it("says nothing when none are due", () => {
      expect(itemsOf({ valuationsDue: 0 })).toEqual([])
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
          title: `Enter your payslip for ${formatDate("2026-12-25", { day: "numeric", month: "long" })}`,
          text: "Payslips set the savings your plan assumes.",
          action: {
            label: "Enter payslip",
            target: { kind: "payslip" },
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
    valuationsDue: 2,
    needsInstitution: 2,
    payslipTemplate: { payDate: "2026-12-25" },
  }

  describe("proposed payslips", () => {
    const december = makePayslip({
      batch: "rp-1",
      payDate: "2026-12-25",
      currency: "SGD",
      grossSalary: 6000,
      tax: 500,
      netPay: 4300,
      status: "PROPOSED",
    })
    const november = makePayslip({
      batch: "rp-1",
      payDate: "2026-11-25",
      currency: "USD",
      grossSalary: 5000,
      tax: 0,
      netPay: 5000,
      status: "PROPOSED",
    })
    const recurringUser: Partial<HomeFacts> = {
      payslipTemplate: { payDate: "2026-12-25" },
      hasRecurringPayslip: true,
      payslipDates: ["2026-12-25", "2026-11-25"],
    }

    it("asks the owner to confirm a payslip recorded for them", () => {
      expect(
        itemsOf({ ...recurringUser, proposedPayslips: [december] }),
      ).toEqual([
        {
          id: "payslip:rp-1:2026-12-25",
          title: `Confirm your payslip for ${formatDate("2026-12-25", { day: "numeric", month: "long" })}`,
          text: `We worked out ${formatMoney(6000, "SGD")} gross, ${formatMoney(500, "SGD")} tax and ${formatMoney(4300, "SGD")} net pay. It stays out of your totals until you accept it.`,
          action: {
            label: "Accept",
            target: {
              kind: "settlePayslip",
              batch: "rp-1",
              payDate: "2026-12-25",
              portfolioCode: "MAIN",
            },
          },
          secondary: {
            label: "Review",
            target: { kind: "link", href: "/records" },
          },
        },
      ])
    })

    it("states each payslip in its own currency, a zero tax included", () => {
      const [item] = itemsOf({ ...recurringUser, proposedPayslips: [november] })
      expect(item.text).toContain(
        `${formatMoney(5000, "USD")} gross, ${formatMoney(0, "USD")} tax and ${formatMoney(5000, "USD")} net pay`,
      )
    })

    it("keeps the amounts out of the text in privacy mode", () => {
      const [item] = itemsOf({
        ...recurringUser,
        proposedPayslips: [december],
        hideValues: true,
      })
      expect(item.text).toBe(
        "We worked out its gross, tax and net pay. It stays out of your totals until you accept it.",
      )
    })

    it("asks nothing of a recurring user with no payslip waiting", () => {
      expect(itemsOf(recurringUser)).toEqual([])
    })

    it("comes after the statements and before a payslip to enter", () => {
      expect(
        panelsOf({
          ...everything,
          proposedPayslips: [december],
        }).independence.map((i) => i.id),
      ).toEqual([
        "statement:st-1",
        "statement:st-2",
        "payslip:rp-1:2026-12-25",
        "payslip",
      ])
    })

    describe("proposedPayslips", () => {
      it("keeps the payslips waiting for the owner, oldest pay date first", () => {
        expect(
          proposedPayslips([
            december,
            makePayslip({ payDate: "2026-10-25", status: "SETTLED" }),
            november,
          ]).map((p) => p.payDate),
        ).toEqual(["2026-11-25", "2026-12-25"])
      })

      it("is empty once every payslip is settled", () => {
        expect(proposedPayslips([makePayslip({ status: "SETTLED" })])).toEqual(
          [],
        )
      })
    })
  })

  it("puts proposed transactions, then asset values, then institutions, under wealth", () => {
    expect(panelsOf(everything).wealth.map((i) => i.id)).toEqual([
      "proposed",
      "valuations",
      "institutions",
    ])
  })

  it("puts statements, then the payslip, under independence", () => {
    expect(panelsOf(everything).independence.map((i) => i.id)).toEqual([
      "statement:st-1",
      "statement:st-2",
      "payslip",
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
      target: { kind: "link", href: "/rebalance/models" },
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

describe("currentPayslipTemplate", () => {
  const template = { payDate: "2026-12-25" }

  it("is the current work scenario's template", () => {
    expect(
      currentPayslipTemplate([
        { isCurrent: false, payslipTemplate: { payDate: "2026-11-25" } },
        { isCurrent: true, payslipTemplate: template },
      ]),
    ).toBe(template)
  })

  it("ignores a template on a scenario that is not the current one", () => {
    expect(
      currentPayslipTemplate([{ isCurrent: false, payslipTemplate: template }]),
    ).toBeNull()
  })

  it("is null when the current scenario has none, or there is no scenario", () => {
    expect(currentPayslipTemplate([{ isCurrent: true }])).toBeNull()
    expect(
      currentPayslipTemplate([{ isCurrent: true, payslipTemplate: null }]),
    ).toBeNull()
    expect(currentPayslipTemplate([])).toBeNull()
  })
})

describe("payslipRecurs", () => {
  it("is true once a recurring payslip is set, whatever it holds", () => {
    expect(payslipRecurs({ nextPayDate: "2026-12-25" })).toBe(true)
  })

  it("is false when the service has none", () => {
    expect(payslipRecurs(null)).toBe(false)
  })
})

describe("needsInstitutionCount", () => {
  it("is the count svc-data sent", () => {
    expect(needsInstitutionCount({ needsInstitutionCount: 4 })).toBe(4)
    expect(needsInstitutionCount({ needsInstitutionCount: 0 })).toBe(0)
  })

  it("is none when the valuations could not be loaded", () => {
    expect(needsInstitutionCount(undefined)).toBe(0)
  })
})

describe("valuationsDueCount", () => {
  it("is the count svc-data sent", () => {
    expect(valuationsDueCount({ dueCount: 4 })).toBe(4)
    expect(valuationsDueCount({ dueCount: 0 })).toBe(0)
  })

  it("is none when the valuations could not be loaded", () => {
    expect(valuationsDueCount(undefined)).toBe(0)
  })
})
