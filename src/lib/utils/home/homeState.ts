/**
 * What the signed-in home page says: a four-step path while the user sets up,
 * then the list of what needs them today. Every rule is here, as pure
 * functions of {@link HomeFacts}; the components only draw the answer.
 */
import type { RecordedStatement, SpendMonthSummary } from "types/independence"
import { countOf } from "@utils/formatters"
import { monthLabel } from "@lib/independence/spendSummary"
import { IMAGE_IMPORT_PATH } from "@lib/holdings/importPath"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"

/** A recorded statement, as far as the home page reads it. */
export type HomeStatement = Pick<
  RecordedStatement,
  "id" | "kind" | "issuer" | "statementDate" | "lines" | "unconfirmed"
>

/** What is known about the user, each fact as its service returned it. */
export interface HomeFacts {
  portfolioCount: number
  /** `yyyy-MM-dd` pay date of every recorded payslip. */
  payslipDates: string[]
  /** The current work scenario's payslip template; null without one. */
  payslipTemplate: { payDate: string } | null
  /** A recurring payslip posts itself on its pay day. */
  hasRecurringPayslip: boolean
  /** Months of spend the user logged: see {@link loggedSpendMonths}. */
  spendMonthCount: number
  profileComplete: boolean
  workScenarioCount: number
  /** The journey that stands for the user carries a timeline of stages. */
  journeyPhased: boolean
  statements: HomeStatement[]
  /** Proposed transactions waiting for review. */
  proposedCount: number
}

/**
 * The months the user logged spend in. A month svc-retire filled in from the
 * budget alone is its estimate, not something the user told it.
 */
export function loggedSpendMonths(
  sheets: Pick<SpendMonthSummary, "estimated">[],
): number {
  return sheets.filter((sheet) => !sheet.estimated).length
}

/** Where an action goes: a route, or a dialog the page opens. */
export type HomeTarget =
  | { kind: "link"; href: string }
  | { kind: "payslip" }
  | { kind: "spend" }
  /** The spend dialog, on its Statement view. */
  | { kind: "statement" }

export interface HomeLink {
  label: string
  target: HomeTarget
}

export interface HomeAction extends HomeLink {
  /** The page's one primary button. */
  primary: boolean
}

export interface StepPart {
  label: string
  done: boolean
}

/** `next` is a step after the current one: not started, never locked. */
export type StepStatus = "done" | "current" | "next"

export interface HomeStep {
  number: number
  title: string
  status: StepStatus
  /** What the step is for; once done, what the user has. */
  text: string
  /** What finishing the step gives the user; null for the last step. */
  outcome: string | null
  /** The step's checklist; empty when it has one part only. */
  parts: StepPart[]
  /** None for a step after the current one. */
  actions: HomeAction[]
}

export interface TodayItem {
  id: string
  title: string
  text: string
  action: HomeAction
}

export type HomeView =
  | { kind: "path"; heading: string; progressLabel: string; steps: HomeStep[] }
  | { kind: "today"; heading: string; items: TodayItem[] }

const link = (href: string): HomeTarget => ({ kind: "link", href })

const ADD_PORTFOLIO: HomeLink = {
  label: "Add a portfolio",
  target: link("/portfolios/__NEW__"),
}

const PLAN_PATH = "/independence"
/** The plan as read, where its stress test (Monte Carlo) runs. */
const PLAN_VIEW_PATH = `${PLAN_PATH}?view=plan`

/** A Set up section of the independence page, by its `?view=` value. */
function planSection(view: "profile" | "work" | "stages"): string {
  return `${PLAN_PATH}?view=${view}`
}

export const WHERE_YOU_STAND: readonly HomeLink[] = [
  { label: "Open net worth", target: link("/wealth") },
  { label: "Open your plan", target: link(PLAN_PATH) },
  {
    label: "Test your plan against bad markets",
    target: link(PLAN_VIEW_PATH),
  },
]

/** Everything the menus hold, by what the user wants to do. */
export const SOMETHING_ELSE: readonly {
  title: string
  links: readonly HomeLink[]
}[] = [
  {
    title: "Record what happened",
    links: [
      { label: "A trade or cash movement", target: link("/portfolios") },
      { label: "A payslip", target: { kind: "payslip" } },
      { label: "This month's spending", target: { kind: "spend" } },
      { label: "A card statement", target: { kind: "statement" } },
      { label: "A broker statement", target: link(IMAGE_IMPORT_PATH) },
    ],
  },
  {
    title: "Look something up",
    links: [
      { label: "Holdings and income", target: link("/holdings/aggregated") },
      { label: "How your wealth is spread", target: link("/allocation") },
      { label: "Your path, year by year", target: link(PLAN_VIEW_PATH) },
    ],
  },
  {
    title: "Change the plan",
    links: [
      {
        label: "Change your retirement age",
        target: link(planSection("profile")),
      },
      { label: "Rebalance to your model", target: link("/rebalance/models") },
    ],
  },
]

/** A step before its status is known: what it holds, and whether it is done. */
interface StepDraft {
  title: string
  done: boolean
  description: string
  summary: string
  outcome: string | null
  parts: StepPart[]
  /** Offered while the step is the current one; the first is the primary. */
  currentLinks: HomeLink[]
  /** Offered once the step is done. */
  doneLinks: HomeLink[]
}

const allDone = (parts: StepPart[]): boolean => parts.every((p) => p.done)

function portfoliosStep(facts: HomeFacts): StepDraft {
  return {
    title: "Put everything in one place",
    done: facts.portfolioCount > 0,
    description:
      "Shares, property, bank accounts and pensions, across currencies, valued together. Start with one; add the rest when you are ready.",
    summary: `You have ${countOf(facts.portfolioCount, "portfolio")}.`,
    outcome: "One total for everything you own, in one currency.",
    parts: [],
    currentLinks: [
      { label: "Start guided setup", target: link("/onboarding") },
      ADD_PORTFOLIO,
      { label: "Import a broker statement", target: link(IMAGE_IMPORT_PATH) },
      {
        label: "Open a brokerage account",
        target: link("/tools/open-brokerage"),
      },
    ],
    doneLinks: [
      { label: "Open net worth", target: link("/wealth") },
      ADD_PORTFOLIO,
    ],
  }
}

/** How the user's earnings are known, the standing arrangements first. */
function earningsSummary(facts: HomeFacts): string {
  if (facts.payslipTemplate) return "Payslip template set"
  if (facts.hasRecurringPayslip) return "Recurring payslip set"
  return `${countOf(facts.payslipDates.length, "payslip")} recorded`
}

function earnAndSpendStep(facts: HomeFacts): StepDraft {
  const enterPayslip: HomeLink = {
    label: "Enter a payslip",
    target: { kind: "payslip" },
  }
  const logSpend: HomeLink = {
    label: "Log this month's spending",
    target: { kind: "spend" },
  }
  const earns =
    facts.payslipDates.length > 0 ||
    facts.payslipTemplate !== null ||
    facts.hasRecurringPayslip
  const spends = facts.spendMonthCount > 0
  const parts = [
    { label: "What you earn", done: earns },
    { label: "What you spend", done: spends },
  ]
  return {
    title: "Tell it what you earn and spend",
    done: allDone(parts),
    description:
      "A payslip and a month of spending tie the plan to what actually happens, so its projection follows your real income and outgoings.",
    summary: `${earningsSummary(facts)}, ${countOf(facts.spendMonthCount, "month")} of spending logged.`,
    outcome: "A plan built on what you really earn and spend, not on a guess.",
    parts,
    currentLinks: [
      ...(earns ? [] : [enterPayslip]),
      ...(spends ? [] : [logSpend]),
    ],
    doneLinks: [enterPayslip, logSpend],
  }
}

function planStep(facts: HomeFacts): StepDraft {
  const sections = [
    { label: "About you", view: "profile", done: facts.profileComplete },
    { label: "Work", view: "work", done: facts.workScenarioCount > 0 },
    { label: "Stages", view: "stages", done: facts.journeyPhased },
  ] as const
  const unfinished = sections.find((s) => !s.done)
  return {
    title: "Build your independence plan",
    done: unfinished === undefined,
    description:
      "A plan is a run of life stages: working, then active years, then slower ones. Each has its own spending.",
    summary: "About you, work and stages are set.",
    outcome:
      "The year your wealth would cover the rest of your life, and how it changes stage by stage.",
    parts: sections.map(({ label, done }) => ({ label, done })),
    currentLinks: unfinished
      ? [
          {
            label: `Continue with ${unfinished.label.toLowerCase()}`,
            target: link(planSection(unfinished.view)),
          },
          {
            label: "Use the guided setup",
            target: link("/independence/setup"),
          },
        ]
      : [],
    doneLinks: [{ label: "Open your plan", target: link(PLAN_VIEW_PATH) }],
  }
}

/** Never done: no stress-test result is saved anywhere to tell by. */
function stressTestStep(): StepDraft {
  return {
    title: "Test it against bad markets",
    done: false,
    description:
      "Runs your plan through many possible futures and says how often the money lasts.",
    summary: "",
    outcome: null,
    parts: [],
    currentLinks: [],
    doneLinks: [],
  }
}

function stepActions(draft: StepDraft, status: StepStatus): HomeAction[] {
  if (status === "current")
    return draft.currentLinks.map((l, i) => ({ ...l, primary: i === 0 }))
  if (status === "done")
    return draft.doneLinks.map((l) => ({ ...l, primary: false }))
  return []
}

function pathSteps(drafts: StepDraft[]): HomeStep[] {
  const current = drafts.findIndex((d) => !d.done)
  return drafts.map((draft, i) => {
    const status: StepStatus = draft.done
      ? "done"
      : i === current
        ? "current"
        : "next"
    return {
      number: i + 1,
      title: draft.title,
      status,
      text: draft.done ? draft.summary : draft.description,
      outcome: draft.outcome,
      parts: draft.parts,
      actions: stepActions(draft, status),
    }
  })
}

/** "25 December" for a `yyyy-MM-dd` date, whatever the browser's zone. */
function dayAndMonth(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  })
}

/** "DBS November 2026 card statement": its issuer and month, as far as known. */
function statementName(s: HomeStatement): string {
  return [
    s.issuer,
    s.statementDate ? monthLabel(s.statementDate.slice(0, 7)) : null,
    s.kind === "BANK" ? "bank" : "card",
    "statement",
  ]
    .filter(Boolean)
    .join(" ")
}

/** A payslip is due when one is expected and nothing will, or did, record it. */
function payslipDue(facts: HomeFacts): string | null {
  const payDate = facts.payslipTemplate?.payDate
  if (!payDate || facts.hasRecurringPayslip) return null
  return facts.payslipDates.includes(payDate) ? null : payDate
}

function todayItems(facts: HomeFacts): TodayItem[] {
  const items: Array<Omit<TodayItem, "action"> & { action: HomeLink }> =
    facts.statements
      .filter((s) => s.unconfirmed > 0)
      .map((s) => ({
        id: `statement:${s.id}`,
        title: `Finish confirming your ${statementName(s)}`,
        text: `${s.lines - s.unconfirmed} of ${s.lines} lines confirmed. None of its spend counts in your plan until the last line is confirmed.`,
        action: { label: "Continue", target: { kind: "statement" } },
      }))
  if (facts.proposedCount > 0)
    items.push({
      id: "proposed",
      title: `Review ${countOf(facts.proposedCount, "transaction")} we found for you`,
      text: "They stay out of your totals until you accept them.",
      action: { label: "Review", target: link(PROPOSED_PATH) },
    })
  const payDate = payslipDue(facts)
  if (payDate)
    items.push({
      id: "payslip",
      title: `Enter your payslip for ${dayAndMonth(payDate)}`,
      text: "Payslips set the savings your plan assumes.",
      action: { label: "Enter payslip", target: { kind: "payslip" } },
    })
  return items.map((item, i) => ({
    ...item,
    action: { ...item.action, primary: i === 0 },
  }))
}

function todayHeading(count: number): string {
  if (count === 0) return "You're up to date"
  return count === 1 ? "1 thing needs you" : `${count} things need you`
}

/**
 * The path until steps 1 to 3 are done, then today's list. Step 4 is never
 * done, so it does not hold the list back.
 */
export function homeView(facts: HomeFacts): HomeView {
  const setUp = [
    portfoliosStep(facts),
    earnAndSpendStep(facts),
    planStep(facts),
  ]
  if (setUp.every((step) => step.done)) {
    const items = todayItems(facts)
    return { kind: "today", heading: todayHeading(items.length), items }
  }
  const steps = pathSteps([...setUp, stressTestStep()])
  const current = steps.findIndex((s) => s.status === "current") + 1
  const done = steps.filter((s) => s.status === "done").length
  return {
    kind: "path",
    heading: `You are on step ${current} of ${steps.length}`,
    progressLabel: `${done} of ${steps.length} steps done`,
    steps,
  }
}
