import {
  currentItem,
  ACCOUNT_SECTIONS,
  PLACE_SECTIONS,
  RECORD_SECTION,
  filterNavItems,
  navKey,
  pagesFor,
  pagesMatching,
  pendingOf,
  placeSectionsFor,
  type NavItem,
  type NavSection,
} from "../headerMenu"
import { PANEL_LINKS } from "@lib/home/homeState"

interface Viewer {
  isAdmin: boolean
  canRunAi: boolean
}

const EVERYONE: Viewer = { isAdmin: false, canRunAi: false }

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

/** Where the links among these entries go; a dialog entry goes nowhere. */
const hrefs = (items: NavItem[]): string[] =>
  items.flatMap((item) => item.href ?? [])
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
      "Import",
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
      "A trade",
      "A cash movement",
      "A payslip",
      "This month's spending",
      "A card or bank statement",
      "A broker statement",
    ])
    expect(
      RECORD_SECTION.items.map((item) => item.action ?? item.href),
    ).toEqual([
      "trade",
      "cash",
      "payslip",
      "spend",
      "statement",
      "/brokers/import",
    ])
  })

  it("gives each entry of Record its own key and an icon", () => {
    const keys = RECORD_SECTION.items.map(navKey)
    expect(new Set(keys).size).toBe(keys.length)
    for (const item of RECORD_SECTION.items)
      expect(item.icon).toMatch(/^fa-[a-z-]+$/)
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

  it("tells the plan's two links apart by the view they name", () => {
    const plan = section("Plan").items
    expect(currentItem("/independence?view=plan", plan)?.label).toBe(
      "Your path",
    )
    expect(currentItem("/independence", plan)?.label).toBe("Your plan")
    expect(currentItem("/independence?view=setup", plan)?.label).toBe(
      "Your plan",
    )
  })

  it("matches a page by its path, whatever query or fragment it carries", () => {
    const wealth = section("Wealth").items
    expect(currentItem("/wealth?tab=x", wealth)?.label).toBe("Net worth")
    expect(currentItem("/brokers#top", wealth)?.label).toBe(
      "Brokerage accounts",
    )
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

  it("keeps zen swaps out of the account menu, which is the same in zen mode", () => {
    const account = ACCOUNT_SECTIONS.flatMap((s) => s.items)
    expect(account.filter((item) => item.zenSwap)).toEqual([])
  })

  it.each([null, "ZEN"])(
    "gives every entry of a list its own key (zen %s)",
    (zenCode) => {
      for (const s of allSections(zenCode)) {
        const own = s.items.map(navKey)
        expect(new Set(own).size).toBe(own.length)
      }
    },
  )

  describe("the pages a search can answer", () => {
    const ADMIN: Viewer = { ...EVERYONE, isAdmin: true }
    const labelsOf = (
      viewer: Viewer,
      zenCode: string | null = null,
    ): string[] =>
      pagesFor(viewer, placeSectionsFor(zenCode)).map((page) => page.label)

    it("starts with Home, which belongs to no list", () => {
      expect(pagesFor(EVERYONE)[0]).toEqual({
        label: "Home",
        href: "/",
        list: null,
      })
    })

    it("says which list each page belongs to", () => {
      const pages = pagesFor(EVERYONE)
      const page = (label: string): unknown =>
        pages.find((p) => p.label === label)
      expect(page("FX rates")).toEqual({
        label: "FX rates",
        href: "/fx",
        list: "Tools",
      })
      expect(page("Net worth")).toMatchObject({ list: "Wealth" })
      expect(page("Your path")).toMatchObject({ list: "Plan" })
      expect(page("Watchlist")).toMatchObject({ list: "Invest" })
      expect(page("A broker statement")).toEqual({
        label: "A broker statement",
        href: "/brokers/import",
        list: "Record",
      })
    })

    it("holds every link the menus offer the viewer, and no dialog", () => {
      for (const viewer of [EVERYONE, ADMIN, { ...EVERYONE, canRunAi: true }]) {
        const pages = pagesFor(viewer)
        expect(pages.map((p) => p.href)).toEqual([
          "/",
          ...hrefs(offered(viewer)),
        ])
        expect(pages.map((p) => p.label)).toEqual([
          "Home",
          ...offered(viewer)
            .filter((item) => item.href !== undefined)
            .map((item) => item.label),
        ])
      }
      const everyone = labelsOf(EVERYONE)
      for (const dialog of [
        "Budget",
        "Payslip template",
        "A trade",
        "A payslip",
      ])
        expect(everyone).not.toContain(dialog)
    })

    it("holds the admin pages for an admin only", () => {
      expect(labelsOf(EVERYONE)).not.toContain("Loggers")
      expect(pagesFor(ADMIN)).toContainEqual({
        label: "Loggers",
        href: "/admin/loggers",
        list: "Admin",
      })
    })

    it("holds Chat for a viewer with AI access only", () => {
      expect(labelsOf(EVERYONE)).not.toContain("Chat")
      expect(labelsOf({ ...EVERYONE, canRunAi: true })).toContain("Chat")
    })

    it("swaps Portfolios for the sole portfolio's holdings, as the bar does", () => {
      expect(labelsOf(EVERYONE)).toContain("Portfolios")
      const zen = pagesFor(EVERYONE, placeSectionsFor("ZEN"))
      expect(zen.map((p) => p.label)).not.toContain("Portfolios")
      expect(zen.find((p) => p.label === "Holdings")).toMatchObject({
        list: "Wealth",
      })
    })
  })

  it("makes every entry a link or a dialog, never both", () => {
    for (const item of allSections("ZEN").flatMap((s) => s.items)) {
      expect([typeof item.href, typeof item.action].sort()).toEqual([
        "string",
        "undefined",
      ])
      expect(navKey(item)).toBe(item.href ?? item.action)
    }
  })

  it("never marks a dialog entry as the current page", () => {
    const plan = section("Plan").items
    expect(currentItem("/independence", plan)?.label).toBe("Your plan")
    for (const pathname of ["/", "budget", "#budget", "/budget"]) {
      expect(currentItem(pathname, plan)).toBeUndefined()
    }
  })

  it("tints the three lists of places and nothing else", () => {
    expect(allSections().map((s) => [s.title, s.tone])).toEqual([
      ["Wealth", "wealth"],
      ["Plan", "independence"],
      ["Invest", "invest"],
      ["Record", undefined],
      ["Tools", undefined],
      ["Admin", undefined],
    ])
  })

  it("counts what waits behind a badged entry, and nothing elsewhere", () => {
    const wealth = section("Wealth").items
    const pending = (counts?: { proposed: number }): [string, number][] =>
      wealth
        .map((item): [string, number] => [item.label, pendingOf(item, counts)])
        .filter(([, count]) => count > 0)
    expect(pending({ proposed: 3 })).toEqual([["To review", 3]])
    expect(pending({ proposed: 0 })).toEqual([])
    expect(pending()).toEqual([])
    expect(pendingOf(RECORD_SECTION.items[0], { proposed: 3 })).toBe(0)
  })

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
    const zen = offered(EVERYONE, "MY PF")
    expect(hrefs(zen)).not.toContain("/portfolios")
    expect(zen.find((item) => item.label === "Holdings")?.href).toBe(
      "/holdings/MY%20PF",
    )
    const wealth = placeSectionsFor("MY PF")[0].items.map((i) => i.label)
    expect(wealth.slice(0, 3)).toEqual([
      "Net worth",
      "Holdings",
      "Holdings and income",
    ])
  })

  it("drops Portfolios in zen mode when no sole portfolio stands in", () => {
    const wealth = placeSectionsFor(null, true)[0].items.map((i) => i.label)
    expect(wealth).toEqual([
      "Net worth",
      "Holdings and income",
      "How it is spread",
      "To review",
      "Brokerage accounts",
      "Import",
    ])
  })

  it("changes only the Portfolios entry in zen mode", () => {
    const labelsOf = (sections: NavSection[]): string[] =>
      sections.flatMap((s) => s.items.map((item) => item.label))
    const master = labelsOf(PLACE_SECTIONS)
    expect(placeSectionsFor(null)).toBe(PLACE_SECTIONS)
    expect(labelsOf(placeSectionsFor("ZEN"))).toEqual(
      master.map((label) => (label === "Portfolios" ? "Holdings" : label)),
    )
    expect(labelsOf(placeSectionsFor(null, true))).toEqual(
      master.filter((label) => label !== "Portfolios"),
    )
  })

  it("gives every entry of a list its own label", () => {
    for (const s of allSections()) {
      const names = s.items.map((item) => item.label)
      expect(new Set(names).size).toBe(names.length)
    }
  })
})

describe("pagesMatching", () => {
  const pages = [
    { label: "FX rates", href: "/fx", list: "Tools" },
    { label: "Wealth", href: "/wealth", list: null },
  ]

  it("should find a page by part of its name, whatever the case typed", () => {
    expect(pagesMatching(pages, " fx ")).toEqual([pages[0]])
    expect(pagesMatching(pages, "EALT")).toEqual([pages[1]])
  })

  it("should find nothing when nothing is typed, or no name holds it", () => {
    expect(pagesMatching(pages, "  ")).toEqual([])
    expect(pagesMatching(pages, "zzz")).toEqual([])
  })
})
