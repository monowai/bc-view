import {
  currentItem,
  ACCOUNT_SECTIONS,
  PLACE_SECTIONS,
  RECORD_SECTION,
  filterNavItems,
  placeSectionsFor,
  type NavItem,
  type NavSection,
} from "../headerMenu"
import { PANEL_LINKS } from "@lib/home/homeState"

interface Viewer {
  isAdmin: boolean
  canRunAi: boolean
  zenMode: boolean
}

const EVERYONE: Viewer = { isAdmin: false, canRunAi: false, zenMode: false }

const allSections = (zenCode: string | null = null): NavSection[] => [
  ...placeSectionsFor(zenCode),
  RECORD_SECTION,
  ...ACCOUNT_SECTIONS,
]

/** Every entry the bar, the Record list and the account menu offer a viewer. */
function offered(viewer: Viewer, zenCode: string | null = null): NavItem[] {
  return allSections(zenCode).flatMap((section) =>
    filterNavItems(section.items, viewer),
  )
}

const hrefs = (items: NavItem[]): string[] => items.map((item) => item.href)
const labels = (section: NavSection, viewer: Viewer = EVERYONE): string[] =>
  filterNavItems(section.items, viewer).map((item) => item.label)

const section = (title: string): NavSection => {
  const found = allSections().find((s) => s.title === title)
  if (!found) throw new Error(`No ${title} section`)
  return found
}

// The routes the four-list menu offered before the rework. None may be lost.
const ROUTES_FOR_EVERYONE = [
  "/wealth",
  "/portfolios",
  "/trns/proposed",
  "/watchlist",
  "/brokers/import",
  "/allocation",
  "/independence",
  "/records",
  "/rebalance/models",
  "/accounts",
  "/assets/lookup",
  "/news",
  "/brokers",
  "/tools/cost-stack",
  "/fx",
  "/fx/calculator",
  "/tax-rates",
]
const ROUTES_FOR_AI = ["/chat"]
const ROUTES_FOR_ADMIN = [
  "/admin",
  "/admin/services",
  "/admin/tasks",
  "/admin/ai-quota",
  "/admin/metrics",
  "/admin/loggers",
  "/admin/assets",
  "/admin/accounting-types",
  "/admin/scenarios",
]
const DIALOGS_FOR_EVERYONE = ["payslip", "payslipSetup", "spend", "budget"]

describe("header menu", () => {
  it("names three lists of places, in order", () => {
    expect(PLACE_SECTIONS.map((s) => s.title)).toEqual([
      "Wealth",
      "Plan",
      "Invest",
    ])
  })

  it("lists Wealth in plain words", () => {
    expect(labels(section("Wealth"))).toEqual([
      "Net worth",
      "Portfolios",
      "Holdings and income",
      "How it is spread",
      "To review",
      "Brokerage accounts",
    ])
  })

  it("lists Plan in plain words", () => {
    expect(labels(section("Plan"))).toEqual([
      "Your plan",
      "Your path",
      "Payslips and spending",
      "Budget",
      "Payslip template",
    ])
  })

  it("lists Invest in plain words", () => {
    expect(labels(section("Invest"))).toEqual([
      "Models",
      "Rebalance",
      "Watchlist",
      "Custom assets",
      "Asset lookup",
      "News",
    ])
  })

  it("lists what can be recorded", () => {
    expect(labels(RECORD_SECTION)).toEqual([
      "A payslip",
      "This month's spending",
      "A card statement",
      "A broker statement",
    ])
    expect(
      RECORD_SECTION.items.map((item) => item.action ?? item.href),
    ).toEqual(["payslip", "spend", "statement", "/brokers/import"])
  })

  it("moves Tools and Admin to the account menu", () => {
    expect(ACCOUNT_SECTIONS.map((s) => s.title)).toEqual(["Tools", "Admin"])
    expect(labels(section("Tools"), { ...EVERYONE, canRunAi: true })).toEqual([
      "FX rates",
      "FX calculator",
      "Tax rates",
      "Cost stack",
      "Chat",
    ])
  })

  it("sends Rebalance to the rebalance plans, not to Models again", () => {
    const menu = offered(EVERYONE)
    expect(menu.find((i) => i.label === "Rebalance")?.href).toBe("/rebalance")
    expect(menu.filter((i) => i.href === "/rebalance/models")).toHaveLength(1)
  })

  it("marks only Models as current on the models page", () => {
    const invest = section("Invest").items
    expect(currentItem("/rebalance/models", invest)?.label).toBe("Models")
    expect(currentItem("/rebalance", invest)?.label).toBe("Rebalance")
  })

  it("goes where the home page goes for the links it shares", () => {
    const home = [...PANEL_LINKS.wealth, ...PANEL_LINKS.independence]
    const menu = offered(EVERYONE)
    for (const label of ["Holdings and income", "Your path"]) {
      const homeLink = home.find((link) => link.label === label)
      const menuItem = menu.find((item) => item.label === label)
      expect(homeLink).toBeDefined()
      expect(menuItem?.href).toBe(homeLink?.href)
    }
    expect(menu.find((i) => i.label === "Payslips and spending")?.href).toBe(
      home.find((l) => l.label === "Payslips and spending")?.href,
    )
  })

  it("keeps zen-hidden entries out of the account menu, which ignores zen mode", () => {
    const account = ACCOUNT_SECTIONS.flatMap((s) => s.items)
    expect(account.filter((item) => item.zenHidden)).toEqual([])
  })

  it.each([null, "ZEN"])(
    "gives every entry of a list its own href (zen %s)",
    (zenCode) => {
      for (const s of allSections(zenCode)) {
        const own = hrefs(s.items)
        expect(new Set(own).size).toBe(own.length)
      }
    },
  )

  it.each(ROUTES_FOR_EVERYONE)("still offers %s to every user", (href) => {
    expect(hrefs(offered(EVERYONE))).toContain(href)
  })

  it.each(DIALOGS_FOR_EVERYONE)(
    "still opens the %s dialog for every user",
    (action) => {
      expect(offered(EVERYONE).map((item) => item.action)).toContain(action)
    },
  )

  it.each(ROUTES_FOR_AI)("offers %s to a user with AI access only", (href) => {
    expect(hrefs(offered({ ...EVERYONE, canRunAi: true }))).toContain(href)
    expect(hrefs(offered(EVERYONE))).not.toContain(href)
    expect(hrefs(offered({ ...EVERYONE, isAdmin: true }))).not.toContain(href)
  })

  it.each(ROUTES_FOR_ADMIN)("offers %s to an admin only", (href) => {
    expect(hrefs(offered({ ...EVERYONE, isAdmin: true }))).toContain(href)
    expect(hrefs(offered(EVERYONE))).not.toContain(href)
    expect(hrefs(offered({ ...EVERYONE, canRunAi: true }))).not.toContain(href)
  })

  it("swaps Portfolios for the sole portfolio's holdings in zen mode", () => {
    const zen = offered({ ...EVERYONE, zenMode: true }, "MY PF")
    expect(hrefs(zen)).not.toContain("/portfolios")
    expect(zen.find((item) => item.label === "Holdings")?.href).toBe(
      "/holdings/MY%20PF",
    )
  })

  it("gives every entry of a list its own label", () => {
    for (const s of allSections()) {
      const names = s.items.map((item) => item.label)
      expect(new Set(names).size).toBe(names.length)
    }
  })
})
