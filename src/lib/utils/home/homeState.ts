/**
 * What the signed-in home page says: a four-step path while the user sets up,
 * then two questions, each with what it needs from them. The rules of the
 * path and of what needs the user are here, as pure functions of
 * {@link HomeFacts}; the components only draw the answer.
 */
import type {
  RecordedStatement,
  SpendMonthSummary,
  StatementKind,
} from "types/independence"
import type { Payslip } from "types/beancounter"
import { countOf, formatDate, formatMoney } from "@utils/formatters"
import { monthLabel } from "@lib/independence/spendSummary"
import { AGGREGATED_HOLDINGS_PATH } from "@lib/holdings/aggregatedPath"
import { IMAGE_IMPORT_PATH } from "@lib/holdings/importPath"
import { PLAN_PATH, PLAN_VIEW_PATH } from "@lib/independence/planPath"
import {
  NEW_PORTFOLIO_LABEL,
  NEW_PORTFOLIO_PATH,
} from "@lib/portfolio/newPortfolioPath"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"
import { UPDATE_VALUES_PATH } from "@lib/assets/updateValuesPath"
import {
  INSTITUTIONS_PATH,
  needsInstitutionTitle,
} from "@lib/assets/institutions"

/** A recorded statement, as far as the home page reads it. */
export type HomeStatement = Pick<
  RecordedStatement,
  "id" | "kind" | "issuer" | "statementDate" | "lines" | "unconfirmed"
>

/** A payslip waiting for its owner, as far as the home page reads it. */
export type ProposedPayslip = Pick<
  Payslip,
  | "batch"
  | "payDate"
  | "portfolioCode"
  | "currency"
  | "grossSalary"
  | "tax"
  | "netPay"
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
  /** Proposed transactions waiting for review, payslip legs left out. */
  proposedCount: number
  /** See {@link proposedPayslips}. */
  proposedPayslips: ProposedPayslip[]
  /** Privacy mode: no amount is put into words. */
  hideValues: boolean
  /** Bank accounts and funds svc-data says are due a fresh value. */
  valuationsDue: number
  /** Assets svc-data says take an institution and have none. */
  needsInstitution: number
}

/**
 * How many assets are due a fresh value, as svc-data counted them. The home
 * page goes without the count, and so without its item, when it could not be
 * loaded: unlike the other facts, no step or total depends on it.
 */
export function valuationsDueCount(
  valuations: { dueCount: number } | undefined,
): number {
  return valuations?.dueCount ?? 0
}

/**
 * How many assets still need an institution, as svc-data counted them. Like
 * {@link valuationsDueCount}, the page goes without it when it did not load.
 */
export function needsInstitutionCount(
  valuations: { needsInstitutionCount: number } | undefined,
): number {
  return valuations?.needsInstitutionCount ?? 0
}

/** The current work scenario's payslip template; null without one. */
export function currentPayslipTemplate(
  scenarios: {
    isCurrent: boolean
    payslipTemplate?: { payDate: string } | null
  }[],
): { payDate: string } | null {
  return scenarios.find((s) => s.isCurrent)?.payslipTemplate ?? null
}

/** A recurring payslip is set when the service holds one, whatever its day. */
export function payslipRecurs(recurring: object | null): boolean {
  return recurring !== null
}

/**
 * The payslips recorded for the owner and still waiting for them, the oldest
 * pay date first. svc-data says which: nothing is worked out from dates here.
 */
export function proposedPayslips(payslips: Payslip[]): ProposedPayslip[] {
  return payslips
    .filter((p) => p.status === "PROPOSED")
    .sort((a, b) => a.payDate.localeCompare(b.payDate))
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

/** A recorded statement to open: its id, and what it is a statement of. */
export interface StatementRef {
  id: string
  kind: StatementKind
}

/** Where an action goes: a route, or a dialog the page opens. */
export type HomeTarget =
  | { kind: "link"; href: string }
  | { kind: "payslip" }
  /**
   * Done in place, no dialog: the payslip is settled where it is listed.
   * `portfolioCode` is the portfolio whose totals it then moves.
   */
  | {
      kind: "settlePayslip"
      batch: string
      payDate: string
      portfolioCode: string
    }
  /**
   * The spend dialog; `tab` opens it on that view, not its first, and
   * `statement` on that recorded statement's review.
   */
  | { kind: "spend"; tab?: "statement"; statement?: StatementRef }

export interface HomeLink {
  label: string
  target: HomeTarget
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
  /**
   * None for a step after the current one. The current step's first is the
   * page's one primary button.
   */
  actions: HomeLink[]
}

/** The two questions the page asks once set up; each has a panel. */
export type HomeArea = "wealth" | "independence"

/** One thing a panel needs from the user; its first is the panel's primary. */
export interface PanelItem {
  id: string
  title: string
  text: string
  action: HomeLink
  /** A second, quieter way to deal with the item; most have none. */
  secondary?: HomeLink
}

/** Said in a panel in place of its items when it has none. */
export const NOTHING_NEEDED = "Nothing needed here."

export type HomeView =
  | { kind: "path"; heading: string; progressLabel: string; steps: HomeStep[] }
  | { kind: "questions"; items: Record<HomeArea, PanelItem[]> }

const link = (href: string): HomeTarget => ({ kind: "link", href })

/** Where a recorded payslip is read, amended or deleted. */
const RECORDS_PATH = "/records"

export const ADD_PORTFOLIO: HomeLink = {
  label: NEW_PORTFOLIO_LABEL,
  target: link(NEW_PORTFOLIO_PATH),
}

/** A Set up section of the independence page, by its `?view=` value. */
function planSection(view: "profile" | "work" | "stages"): string {
  return `${PLAN_PATH}?view=${view}`
}

/** A way on from a panel: where it goes, and a hint of what is there. */
export interface PanelLink {
  label: string
  hint: string
  href: string
}

export const PANEL_LINKS: Record<HomeArea, readonly PanelLink[]> = {
  wealth: [
    {
      label: "Holdings and income",
      hint: "what you own, what it pays",
      href: AGGREGATED_HOLDINGS_PATH,
    },
    {
      label: "Add or import",
      hint: "a broker statement",
      href: IMAGE_IMPORT_PATH,
    },
    {
      label: "Rebalance",
      hint: "back to the mix you chose",
      href: "/rebalance/models",
    },
  ],
  independence: [
    {
      label: "Your path",
      hint: "wealth year by year, by stage",
      href: PLAN_VIEW_PATH,
    },
    {
      label: "Payslips and spending",
      hint: "what you earn, what you spend",
      href: RECORDS_PATH,
    },
    {
      label: "Change your retirement age",
      hint: "retire earlier or later",
      href: planSection("profile"),
    },
  ],
}

/** The third capability, under the two questions. */
export const INVEST_STRIP: {
  question: string
  text: string
  action: HomeLink
} = {
  question: "Am I invested the way I meant to be?",
  text: "Your models, and rebalancing back to them.",
  action: { label: "Open Invest", target: link("/rebalance/models") },
}

/** A step before its status is known: what it holds, and whether it is done. */
interface StepDraft {
  title: string
  done: boolean
  description: string
  /** Said once the step is done; a step that is never done has none. */
  summary?: string
  outcome: string | null
  /** None when the step has one part only. */
  parts?: StepPart[]
  /** Offered while the step is the current one; the first is the primary. */
  currentLinks?: HomeLink[]
  /** Offered once the step is done. */
  doneLinks?: HomeLink[]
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
    outcome: null,
  }
}

/** The steps as shown; `current` is the index of the first one not done. */
function pathSteps(drafts: StepDraft[], current: number): HomeStep[] {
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
      text: draft.done ? (draft.summary ?? "") : draft.description,
      outcome: draft.outcome,
      parts: draft.parts ?? [],
      actions:
        (status === "current"
          ? draft.currentLinks
          : status === "done"
            ? draft.doneLinks
            : undefined) ?? [],
    }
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

/** How a panel item names a pay date: "25 December". */
const payDay = (payDate: string): string =>
  formatDate(payDate, { day: "numeric", month: "long" })

/**
 * What was worked out for a payslip, in its own currency; in privacy mode,
 * only that it was.
 */
function payslipFigures(p: ProposedPayslip, hideValues: boolean): string {
  if (hideValues) return "its gross, tax and net pay"
  const money = (amount: number): string => formatMoney(amount, p.currency)
  return `${money(p.grossSalary)} gross, ${money(p.tax)} tax and ${money(p.netPay)} net pay`
}

/** A payslip recorded for the owner, for them to accept as it stands. */
function confirmPayslip(p: ProposedPayslip, hideValues: boolean): PanelItem {
  return {
    id: `payslip:${p.batch}:${p.payDate}`,
    title: `Confirm your payslip for ${payDay(p.payDate)}`,
    text: `We worked out ${payslipFigures(p, hideValues)}. It stays out of your totals until you accept it.`,
    action: {
      label: "Accept",
      target: {
        kind: "settlePayslip",
        batch: p.batch,
        payDate: p.payDate,
        portfolioCode: p.portfolioCode,
      },
    },
    secondary: { label: "Review", target: link(RECORDS_PATH) },
  }
}

/** A payslip is due when one is expected and nothing will, or did, record it. */
function payslipDue(facts: HomeFacts): string | null {
  const payDate = facts.payslipTemplate?.payDate
  if (!payDate || facts.hasRecurringPayslip) return null
  return facts.payslipDates.includes(payDate) ? null : payDate
}

/** What each panel needs from the user, in the order it is shown. */
function panelItems(facts: HomeFacts): Record<HomeArea, PanelItem[]> {
  const independence: PanelItem[] = facts.statements
    .filter((s) => s.unconfirmed > 0)
    .map((s) => ({
      id: `statement:${s.id}`,
      title: `Finish confirming your ${statementName(s)}`,
      text: `${s.lines - s.unconfirmed} of ${s.lines} lines confirmed. None of its spend counts in your plan until the last line is confirmed.`,
      action: {
        label: "Continue",
        target: {
          kind: "spend",
          tab: "statement",
          statement: { id: s.id, kind: s.kind },
        },
      },
    }))
  independence.push(
    ...facts.proposedPayslips.map((p) => confirmPayslip(p, facts.hideValues)),
  )
  const payDate = payslipDue(facts)
  if (payDate)
    independence.push({
      id: "payslip",
      title: `Enter your payslip for ${payDay(payDate)}`,
      text: "Payslips set the savings your plan assumes.",
      action: { label: "Enter payslip", target: { kind: "payslip" } },
    })
  const wealth: PanelItem[] =
    facts.proposedCount > 0
      ? [
          {
            id: "proposed",
            title: `Review ${countOf(facts.proposedCount, "transaction")} we found for you`,
            text: "They stay out of your totals until you accept them.",
            action: { label: "Review", target: link(PROPOSED_PATH) },
          },
        ]
      : []
  if (facts.valuationsDue > 0)
    wealth.push({
      id: "valuations",
      title: "Update asset values",
      text:
        facts.valuationsDue === 1
          ? "1 account or fund needs a fresh value."
          : `${facts.valuationsDue} accounts and funds need a fresh value.`,
      action: { label: "Update values", target: link(UPDATE_VALUES_PATH) },
    })
  if (facts.needsInstitution > 0)
    wealth.push({
      id: "institutions",
      title: needsInstitutionTitle(facts.needsInstitution),
      text: "Update values groups your accounts and funds by institution.",
      action: { label: "Choose institutions", target: link(INSTITUTIONS_PATH) },
    })
  return { wealth, independence }
}

/**
 * The path until steps 1 to 3 are done, then the two questions. Step 4 is
 * never done, so it does not hold them back.
 */
export function homeView(facts: HomeFacts): HomeView {
  const setUp = [
    portfoliosStep(facts),
    earnAndSpendStep(facts),
    planStep(facts),
  ]
  if (setUp.every((step) => step.done))
    return { kind: "questions", items: panelItems(facts) }
  const drafts = [...setUp, stressTestStep()]
  const current = drafts.findIndex((d) => !d.done)
  const done = drafts.filter((d) => d.done).length
  return {
    kind: "path",
    heading: `You are on step ${current + 1} of ${drafts.length}`,
    progressLabel: `${done} of ${drafts.length} steps done`,
    steps: pathSteps(drafts, current),
  }
}
