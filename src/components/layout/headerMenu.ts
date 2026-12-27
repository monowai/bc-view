import { AGGREGATED_HOLDINGS_PATH } from "@lib/holdings/aggregatedPath"
import { holdingsHref } from "@lib/holdings/holdingsHref"
import { IMAGE_IMPORT_PATH } from "@lib/holdings/importPath"
import { PLAN_PATH, PLAN_VIEW_PATH } from "@lib/independence/planPath"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"

// Nav entries that show a count of items waiting on the user.
export type NavBadge = "proposed"

// The dialogs a nav entry can open instead of navigating.
export type NavAction =
  | "trade"
  | "cash"
  | "payslip"
  | "payslipSetup"
  | "spend"
  | "statement"
  | "budget"

interface NavEntry {
  label: string
  icon: string
  adminOnly?: boolean
  aiOnly?: boolean
  // Set apart from the entries above it by a divider.
  dividerBefore?: boolean
}

/** An entry that goes to a page. */
export interface NavLink extends NavEntry {
  href: string
  action?: never
  badge?: NavBadge
  // In zen mode (single portfolio) this entry gives way to the one built here
  // from the sole portfolio's code, or to nothing when there is no such
  // portfolio.
  zenSwap?: (portfolioCode: string) => NavLink
}

/** An entry that opens a dialog. */
export interface NavActionItem extends NavEntry {
  action: NavAction
  href?: never
  badge?: never
  zenSwap?: never
}

export type NavItem = NavLink | NavActionItem

// The colour family a list's current entry is tinted with.
export type NavTone = "wealth" | "independence" | "invest"

export interface NavSection<T extends NavItem = NavItem> {
  title: string
  tone?: NavTone
  items: T[]
}

/** Who is looking at the menu; decides which entries they are offered. */
export interface NavViewer {
  isAdmin: boolean
  canRunAi: boolean
}

// The bar's three lists: places to look, in the home page's words. Links the
// home page also offers share its path constants, so the two cannot drift.
export const PLACE_SECTIONS: NavSection[] = [
  {
    title: "Wealth",
    tone: "wealth",
    items: [
      { href: "/wealth", label: "Net worth", icon: "fa-coins" },
      {
        href: "/portfolios",
        label: "Portfolios",
        icon: "fa-chart-pie",
        zenSwap: (portfolioCode) => ({
          href: holdingsHref(portfolioCode),
          label: "Holdings",
          icon: "fa-table-list",
        }),
      },
      {
        href: AGGREGATED_HOLDINGS_PATH,
        label: "Holdings and income",
        icon: "fa-sack-dollar",
      },
      { href: "/allocation", label: "How it is spread", icon: "fa-chart-bar" },
      // Proposals (corporate actions, rebalance trades, planned spends) change
      // holdings once settled, so their review sits beside the portfolios.
      {
        href: PROPOSED_PATH,
        label: "To review",
        icon: "fa-inbox",
        badge: "proposed",
      },
      { href: "/brokers", label: "Brokerage accounts", icon: "fa-building" },
      { href: IMAGE_IMPORT_PATH, label: "Import", icon: "fa-file-import" },
    ],
  },
  {
    title: "Plan",
    tone: "independence",
    items: [
      { href: PLAN_PATH, label: "Your plan", icon: "fa-umbrella-beach" },
      {
        href: PLAN_VIEW_PATH,
        label: "Your path",
        icon: "fa-route",
      },
      {
        href: "/records",
        label: "Payslips and spending",
        icon: "fa-folder-open",
      },
      // What the plan is measured against: set up once, not a place to read.
      {
        label: "Budget",
        icon: "fa-wallet",
        action: "budget",
        dividerBefore: true,
      },
      {
        label: "Payslip template",
        icon: "fa-sliders",
        action: "payslipSetup",
      },
    ],
  },
  {
    title: "Invest",
    tone: "invest",
    items: [
      { href: "/rebalance/models", label: "Models", icon: "fa-balance-scale" },
      {
        href: "/rebalance",
        label: "Rebalance",
        icon: "fa-arrows-rotate",
      },
      { href: "/watchlist", label: "Watchlist", icon: "fa-eye" },
      { href: "/accounts", label: "Custom assets", icon: "fa-gem" },
      { href: "/assets/lookup", label: "Asset lookup", icon: "fa-search" },
      { href: "/news", label: "News", icon: "fa-newspaper" },
    ],
  },
]

// The Record button's list: things to enter, each read after "Record".
export const RECORD_SECTION: NavSection = {
  title: "Record",
  items: [
    // Both ask which portfolio first, when there is more than one to choose.
    { label: "A trade", icon: "fa-right-left", action: "trade" },
    {
      label: "A cash movement",
      icon: "fa-money-bill-transfer",
      action: "cash",
    },
    {
      label: "A payslip",
      icon: "fa-money-check-dollar",
      action: "payslip",
    },
    {
      label: "This month's spending",
      icon: "fa-basket-shopping",
      action: "spend",
    },
    {
      label: "A card or bank statement",
      icon: "fa-credit-card",
      action: "statement",
    },
    {
      href: IMAGE_IMPORT_PATH,
      label: "A broker statement",
      icon: "fa-file-import",
    },
  ],
}

// Groups of the account menu (HeaderUserControls), under its own links, and
// the trailing groups of the mobile drawer. Every Admin item is adminOnly, so
// the whole group hides for anyone else.
export const ACCOUNT_SECTIONS: NavSection<NavLink>[] = [
  {
    title: "Tools",
    items: [
      { href: "/fx", label: "FX rates", icon: "fa-exchange-alt" },
      { href: "/fx/calculator", label: "FX calculator", icon: "fa-calculator" },
      { href: "/tax-rates", label: "Tax rates", icon: "fa-percent" },
      {
        href: "/tools/cost-stack",
        label: "Cost stack",
        icon: "fa-layer-group",
      },
      // The bar's chat button opens the docked panel; this is the full page.
      { href: "/chat", label: "Chat", icon: "fa-comments", aiOnly: true },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/admin", label: "Overview", icon: "fa-gauge", adminOnly: true },
      {
        href: "/admin/services",
        label: "Services",
        icon: "fa-server",
        adminOnly: true,
      },
      {
        href: "/admin/tasks",
        label: "Tasks",
        icon: "fa-list-check",
        adminOnly: true,
      },
      {
        href: "/admin/ai-quota",
        label: "Reviews and Briefings",
        icon: "fa-robot",
        adminOnly: true,
      },
      {
        href: "/admin/metrics",
        label: "Metrics",
        icon: "fa-chart-line",
        adminOnly: true,
      },
      {
        href: "/admin/loggers",
        label: "Loggers",
        icon: "fa-file-lines",
        adminOnly: true,
      },
      {
        href: "/admin/assets",
        label: "Assets",
        icon: "fa-gem",
        adminOnly: true,
      },
      {
        href: "/admin/accounting-types",
        label: "Accounting Types",
        icon: "fa-list",
        adminOnly: true,
      },
      {
        href: "/admin/scenarios",
        label: "Scenarios",
        icon: "fa-diagram-project",
        adminOnly: true,
      },
    ],
  },
]

/**
 * The bar's lists for this user. In zen mode an entry with a `zenSwap` gives
 * way to the sole portfolio's version of it, or is dropped when there is no
 * sole portfolio to stand in.
 */
export function placeSectionsFor(
  zenCode: string | null,
  zenMode: boolean = zenCode !== null,
): NavSection[] {
  if (!zenMode) return PLACE_SECTIONS
  return PLACE_SECTIONS.map((section) => ({
    ...section,
    items: section.items.flatMap((item) => {
      if (!item.zenSwap) return [item]
      return zenCode === null ? [] : [item.zenSwap(zenCode)]
    }),
  }))
}

const isLink = (item: NavItem): item is NavLink => item.href !== undefined

export function filterNavItems<T extends NavItem>(
  items: T[],
  viewer: NavViewer,
): T[] {
  return items.filter(
    (item) =>
      (!item.adminOnly || viewer.isAdmin) && (!item.aiOnly || viewer.canRunAi),
  )
}

/** A page a search can answer with: its name, where it is, and the list it is in. */
export interface NavPage {
  label: string
  href: string
  /** The title of the list it belongs to; null for Home, which is in none. */
  list: string | null
}

const HOME_PAGE: NavPage = { label: "Home", href: "/", list: null }

/**
 * Every page the menus offer this viewer, Home first: the links of their
 * lists of places (as {@link placeSectionsFor} gave them), of Record and of
 * the account menu. An entry that opens a dialog is not a page.
 */
export function pagesFor(
  viewer: NavViewer,
  places: NavSection[] = PLACE_SECTIONS,
): NavPage[] {
  const sections: NavSection[] = [
    ...places,
    RECORD_SECTION,
    ...ACCOUNT_SECTIONS,
  ]
  return [
    HOME_PAGE,
    ...sections.flatMap((section) =>
      filterNavItems(section.items, viewer)
        .filter(isLink)
        .map(({ label, href }) => ({ label, href, list: section.title })),
    ),
  ]
}

/** What tells one entry of a list from the others: where it goes or what it opens. */
export function navKey(item: NavItem): string {
  return item.href ?? item.action
}

/** What each badge counts right now. */
export type BadgeCounts = Record<NavBadge, number>

/** How many items wait behind an entry: its badge's count, or none. */
export function pendingOf(item: NavItem, counts?: BadgeCounts): number {
  return (item.badge && counts?.[item.badge]) || 0
}

// A link is active on the page it names and on any page under it. `here` is
// the browser's path (router.asPath), query included: a link that names a
// query, such as a view of a page, is active only where that query holds.
export function isActiveRoute(here: string, href: string): boolean {
  const at = new URL(here, "http://nav")
  const to = new URL(href, "http://nav")
  const onPath =
    at.pathname === to.pathname || at.pathname.startsWith(to.pathname + "/")
  return (
    onPath &&
    [...to.searchParams].every(
      ([key, value]) => at.searchParams.get(key) === value,
    )
  )
}

/** The one link of a list that is the current page: its closest match. */
export function currentItem(
  here: string,
  items: NavItem[],
): NavLink | undefined {
  return items
    .filter(isLink)
    .filter((item) => isActiveRoute(here, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]
}

/** The pages whose name holds what was typed, whatever its case. */
export function pagesMatching(pages: NavPage[], input: string): NavPage[] {
  const typed = input.trim().toLowerCase()
  if (!typed) return []
  return pages.filter((page) => page.label.toLowerCase().includes(typed))
}
