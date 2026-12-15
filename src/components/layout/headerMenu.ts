import { holdingsHref } from "@lib/holdings/holdingsHref"
import { IMAGE_IMPORT_PATH } from "@lib/holdings/importPath"
import { PANEL_LINKS, type HomeArea } from "@lib/home/homeState"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"

// Nav entries that show a count of items waiting on the user.
export type NavBadge = "proposed"

// Sentinel `action` values for nav items that open a dialog instead of
// navigating. The href is kept (as a hash) so existing rendering still works.
export type NavAction =
  "payslip" | "payslipSetup" | "spend" | "statement" | "budget"

export interface NavItem {
  href: string
  label: string
  icon: string
  adminOnly?: boolean
  aiOnly?: boolean
  // Hidden in zen mode (single portfolio) — there's no list to browse.
  zenHidden?: boolean
  action?: NavAction
  // Set apart from the entries above it by a divider.
  dividerBefore?: boolean
  badge?: NavBadge
}

export interface NavSection {
  title: string
  items: NavItem[]
}

/** Who is looking at the menu; decides which entries they are offered. */
export interface NavViewer {
  isAdmin: boolean
  canRunAi: boolean
  zenMode: boolean
}

// Where the home page sends a link of this name, so the menu and the home
// page cannot drift apart.
function homeHref(area: HomeArea, label: string): string {
  const found = PANEL_LINKS[area].find((link) => link.label === label)
  if (!found) throw new Error(`The home page has no "${label}" link`)
  return found.href
}

// The bar's three lists: places to look, in the home page's words.
export const PLACE_SECTIONS: NavSection[] = [
  {
    title: "Wealth",
    items: [
      { href: "/wealth", label: "Net worth", icon: "fa-coins" },
      {
        href: "/portfolios",
        label: "Portfolios",
        icon: "fa-chart-pie",
        zenHidden: true,
      },
      {
        href: homeHref("wealth", "Holdings and income"),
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
    ],
  },
  {
    title: "Plan",
    items: [
      { href: "/independence", label: "Your plan", icon: "fa-umbrella-beach" },
      {
        href: homeHref("independence", "Your path"),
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
        href: "#budget",
        label: "Budget",
        icon: "fa-wallet",
        action: "budget",
        dividerBefore: true,
      },
      {
        href: "#set-up-payslip",
        label: "Payslip template",
        icon: "fa-sliders",
        action: "payslipSetup",
      },
    ],
  },
  {
    title: "Invest",
    items: [
      { href: "/rebalance/models", label: "Models", icon: "fa-balance-scale" },
      {
        href: homeHref("wealth", "Rebalance"),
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
    {
      href: "#enter-payslip",
      label: "A payslip",
      icon: "fa-money-check-dollar",
      action: "payslip",
    },
    {
      href: "#enter-spend",
      label: "This month's spending",
      icon: "fa-basket-shopping",
      action: "spend",
    },
    {
      href: "#enter-statement",
      label: "A card statement",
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
export const ACCOUNT_SECTIONS: NavSection[] = [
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

// In zen mode the sole portfolio's holdings take the Portfolios entry's place.
export function placeSectionsFor(zenCode: string | null): NavSection[] {
  if (zenCode === null) return PLACE_SECTIONS
  const holdings: NavItem = {
    href: holdingsHref(zenCode),
    label: "Holdings",
    icon: "fa-table-list",
  }
  return PLACE_SECTIONS.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.href === "/portfolios" ? holdings : item,
    ),
  }))
}

export function filterNavItems(items: NavItem[], viewer: NavViewer): NavItem[] {
  return items.filter(
    (item) =>
      (!item.adminOnly || viewer.isAdmin) &&
      (!item.aiOnly || viewer.canRunAi) &&
      (!item.zenHidden || !viewer.zenMode),
  )
}

// An entry is active on the page it names and on any page under it.
export function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/")
}

/** The one entry of a list that is the current page: its closest match. */
export function currentItem(
  pathname: string,
  items: NavItem[],
): NavItem | undefined {
  return items
    .filter((item) => isActiveRoute(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]
}
