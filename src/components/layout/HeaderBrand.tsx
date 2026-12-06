import React, { useState, useRef, useEffect, useCallback } from "react"
import { useRouter } from "next/router"
import Link from "next/link"
import { useUser } from "@auth0/nextjs-auth0/client"
import { usePermissions } from "@hooks/usePermissions"
import { usePortfolios } from "@hooks/usePortfolios"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import {
  deriveZenModeFromPreferences,
  zenSolePortfolio,
} from "@lib/user/zenMode"
import { holdingsHref } from "@lib/holdings/holdingsHref"
import { IMAGE_IMPORT_PATH } from "@lib/holdings/importPath"
import { PROPOSED_PATH } from "@lib/trns/proposedPath"
import { useProposedCount } from "@hooks/useProposedCount"
import PayslipModal from "@components/features/independence/PayslipModal"
import PayslipTemplateDialog from "@components/features/independence/PayslipTemplateDialog"
import BudgetDialog from "@components/features/independence/BudgetDialog"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"
import { badgeCount } from "@lib/ui/badgeCount"

// Sentinel `action` values for nav items that open a modal instead of
// navigating. The href is kept (as a hash) so existing rendering still works.
type NavAction = "payslip" | "payslipSetup" | "spend" | "budget"

interface NavItem {
  href: string
  label: string
  icon: string
  description?: string
  adminOnly?: boolean
  aiOnly?: boolean
  // Hidden in zen mode (single portfolio) — there's no list to browse.
  zenHidden?: boolean
  action?: NavAction
  // Set apart from the entries above it by a divider.
  dividerBefore?: boolean
}

interface NavSection {
  title: string
  items: NavItem[]
}

// Main nav: core domain actions only.
// Settings and Admin live in the user menu (HeaderUserControls).
// Brokers (incl. Open Brokerage, reachable from /brokers) lives under Tools.
const navSections: NavSection[] = [
  {
    title: "Wealth",
    items: [
      { href: "/wealth", label: "Net Worth", icon: "fa-coins" },
      {
        href: "/portfolios",
        label: "Portfolios",
        icon: "fa-chart-pie",
        zenHidden: true,
      },
      // Proposals (corporate actions, rebalance trades, planned spends) change
      // holdings once settled, so their review sits beside the portfolios.
      { href: PROPOSED_PATH, label: "To Review", icon: "fa-inbox" },
      { href: "/watchlist", label: "Watchlist", icon: "fa-eye" },
      { href: IMAGE_IMPORT_PATH, label: "Import", icon: "fa-file-import" },
      { href: "/allocation", label: "Allocation", icon: "fa-chart-bar" },
    ],
  },
  {
    title: "Plan",
    items: [
      {
        href: "/independence",
        label: "Independence",
        icon: "fa-umbrella-beach",
      },
      {
        href: "#enter-payslip",
        label: "Enter Payslip",
        icon: "fa-money-check-dollar",
        action: "payslip",
      },
      {
        href: "#enter-spend",
        label: "Enter Spend",
        icon: "fa-basket-shopping",
        action: "spend",
      },
      {
        href: "/records",
        label: "Payslips & Expenses",
        icon: "fa-folder-open",
      },
      {
        href: "#set-up-payslip",
        label: "Payslip",
        icon: "fa-sliders",
        action: "payslipSetup",
        dividerBefore: true,
      },
      {
        href: "#budget",
        label: "Budget",
        icon: "fa-wallet",
        action: "budget",
      },
    ],
  },
  {
    title: "Invest",
    items: [
      { href: "/rebalance/models", label: "Models", icon: "fa-balance-scale" },
      { href: "/accounts", label: "Assets", icon: "fa-gem" },
      { href: "/assets/lookup", label: "Asset Lookup", icon: "fa-search" },
      { href: "/news", label: "News", icon: "fa-newspaper" },
    ],
  },
  {
    title: "Tools",
    items: [
      { href: "/chat", label: "Chat", icon: "fa-comments", aiOnly: true },
      { href: "/brokers", label: "Brokerage Accounts", icon: "fa-building" },
      {
        href: "/tools/cost-stack",
        label: "Cost Stack",
        icon: "fa-layer-group",
      },
      { href: "/fx", label: "FX Rates", icon: "fa-exchange-alt" },
      { href: "/fx/calculator", label: "FX Calculator", icon: "fa-calculator" },
      { href: "/tax-rates", label: "Tax Rates", icon: "fa-percent" },
    ],
  },
  // Admin is a top-level section; every item is adminOnly so the whole
  // section hides for non-admins (NavDropdown returns null on no items).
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
        label: "AI Reviews",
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
function sectionsFor(zenCode: string | null): NavSection[] {
  if (zenCode === null) return navSections
  const holdings: NavItem = {
    href: holdingsHref(zenCode),
    label: "Holdings",
    icon: "fa-table-list",
  }
  return navSections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.href === "/portfolios" ? holdings : item,
    ),
  }))
}

function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/")
}

// Active-item colors. Text uses the 700 tier so it clears 4.5:1 on the matching
// -50 background (600 fails for independence/invest). No left-stripe accent —
// the tinted background + colored text carry the active state (see DESIGN.md:
// no border-left > 1px as a colored stripe).
const sectionColors: Record<string, { bg: string; text: string }> = {
  Wealth: { bg: "bg-wealth-50", text: "text-wealth-700" },
  Invest: { bg: "bg-invest-50", text: "text-invest-700" },
  Plan: { bg: "bg-independence-50", text: "text-independence-700" },
  Tools: { bg: "bg-gray-50", text: "text-gray-700" },
  Admin: { bg: "bg-gray-50", text: "text-gray-700" },
}

const defaultSectionColor = {
  bg: "bg-gray-50",
  text: "text-gray-700",
}

function filterNavItems(
  items: NavItem[],
  isAdmin: boolean,
  canRunAi: boolean,
  zenMode: boolean,
): NavItem[] {
  return items.filter(
    (item) =>
      (!item.adminOnly || isAdmin) &&
      (!item.aiOnly || canRunAi) &&
      (!item.zenHidden || !zenMode),
  )
}

// One nav entry — shared by the desktop dropdowns and the mobile drawer so
// both surfaces keep the same vocabulary. `dense` is the desktop dropdown
// sizing; the drawer gets roomier tap targets.
function NavItemRow({
  item,
  active,
  colors,
  dense = false,
  pending = 0,
  onNavigate,
  onAction,
}: {
  item: NavItem
  active: boolean
  pending?: number
  colors: { bg: string; text: string }
  dense?: boolean
  onNavigate: () => void
  onAction: (action: NavAction) => void
}): React.ReactElement {
  // Items waiting on the user: a count at the row's trailing edge, set in the
  // data face so it reads as a figure, not a decoration.
  const count = pending > 0 && (
    <span className="ml-auto min-w-[1.25rem] rounded-full bg-red-600 px-1.5 text-center font-mono text-xs font-semibold leading-5 tabular-nums text-white">
      {badgeCount(pending)}
    </span>
  )
  // Shared .menu-row vocabulary (globals.css). The drawer only adds a taller
  // tap target; the active state is the section's tint, which as a utility
  // outranks the row's hover.
  const rowClass = `menu-row ${dense ? "" : "py-2.5"} ${
    active ? `${colors.bg} ${colors.text} font-medium` : ""
  }`
  const icon = (
    <i
      aria-hidden="true"
      className={`fas ${item.icon} menu-icon ${active ? colors.text : ""}`}
    ></i>
  )
  const divider = item.dividerBefore && (
    <div role="separator" className="menu-sep" />
  )
  if (item.action) {
    const action = item.action
    return (
      <>
        {divider}
        <button
          type="button"
          onClick={() => {
            onNavigate()
            onAction(action)
          }}
          className={rowClass}
        >
          {icon}
          {item.label}
        </button>
      </>
    )
  }
  return (
    <>
      {divider}
      <Link href={item.href} onClick={onNavigate} className={rowClass}>
        {icon}
        {item.label}
        {count}
      </Link>
    </>
  )
}

// Desktop dropdown — opens on hover with a close delay, click also toggles
function DesktopDropdown({
  section,
  isAdmin,
  canRunAi,
  zenMode,
  router,
  pendingFor,
  onAction,
}: {
  section: NavSection
  isAdmin: boolean
  canRunAi: boolean
  zenMode: boolean
  router: ReturnType<typeof useRouter>
  pendingFor: (href: string) => number
  onAction: (action: NavAction) => void
}): React.ReactElement | null {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null)

  const cancelClose = useCallback((): void => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const scheduleClose = useCallback((): void => {
    cancelClose()
    closeTimerRef.current = setTimeout(() => setIsOpen(false), 200)
  }, [cancelClose])

  useEffect(() => {
    return () => cancelClose()
  }, [cancelClose])

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return () => {}
    function handleClickOutside(event: MouseEvent): void {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [isOpen])

  const filteredItems = filterNavItems(
    section.items,
    isAdmin,
    canRunAi,
    zenMode,
  )
  const isActive = filteredItems.some((item) =>
    isActiveRoute(router.pathname, item.href),
  )

  const pending = filteredItems.reduce(
    (sum, item) => sum + pendingFor(item.href),
    0,
  )

  // Hide a section with nothing visible (e.g. the Admin section for
  // non-admins) so we don't render an empty dropdown button.
  if (filteredItems.length === 0) return null

  return (
    <div
      className="relative"
      ref={dropdownRef}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") {
          cancelClose()
          setIsOpen(true)
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          scheduleClose()
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && isOpen) {
          setIsOpen(false)
        }
      }}
    >
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`relative flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
          isActive || isOpen ? "text-white" : "text-gray-400 hover:text-white"
        } ${isOpen ? "bg-white/10" : "hover:bg-white/[0.06]"} ${
          isActive
            ? "after:absolute after:inset-x-3 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-blue-400 after:content-['']"
            : ""
        }`}
      >
        {section.title}
        {pending > 0 && (
          <>
            <span className="sr-only">{`, ${pending} to review`}</span>
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-gray-800"
            />
          </>
        )}
        <i
          aria-hidden="true"
          className={`fas fa-chevron-down text-[9px] opacity-60 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
        ></i>
      </button>

      {isOpen && (
        // pt-1.5 instead of a margin: the gap stays inside the hover region,
        // so crossing from trigger to panel never starts the close timer.
        <div className="absolute left-0 top-full z-50 pt-1.5">
          <div className="menu-panel w-56 origin-top-left animate-menu-in">
            {filteredItems.map((item) => (
              <NavItemRow
                key={item.href}
                item={item}
                active={isActiveRoute(router.pathname, item.href)}
                colors={sectionColors[section.title] || defaultSectionColor}
                dense
                pending={pendingFor(item.href)}
                onNavigate={() => setIsOpen(false)}
                onAction={onAction}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function HeaderBrand(): React.ReactElement {
  const router = useRouter()
  const { user } = useUser()
  const { admin: isAdmin, canUseAi: canRunAi } = usePermissions()
  const { portfolios } = usePortfolios()
  const { preferences } = useUserPreferences()
  // Zen mode (single portfolio) drops portfolio-list nav entries — nothing to
  // browse. Shared helper so it tracks the rest of bc-view's zen behaviour.
  const zenMode = deriveZenModeFromPreferences(portfolios.length, preferences)
  const sections = sectionsFor(
    zenSolePortfolio(portfolios, preferences)?.code ?? null,
  )
  const proposedCount = useProposedCount()
  const pendingFor = (href: string): number =>
    href === PROPOSED_PATH ? proposedCount : 0
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [payslipOpen, setPayslipOpen] = useState(false)
  const [payslipSetupOpen, setPayslipSetupOpen] = useState(false)
  const [spendOpen, setSpendOpen] = useState(false)
  const [budgetOpen, setBudgetOpen] = useState(false)
  const isAuthed = !!user

  const openAction = useCallback(
    (action: NavAction): void => {
      if (action === "payslip") setPayslipOpen(true)
      if (action === "payslipSetup") setPayslipSetupOpen(true)
      if (action === "spend") setSpendOpen(true)
      if (action === "budget") setBudgetOpen(true)
    },
    [setPayslipOpen, setPayslipSetupOpen, setSpendOpen, setBudgetOpen],
  )

  const closeMobileMenu = useCallback((): void => {
    setMobileMenuOpen(false)
  }, [setMobileMenuOpen])

  // Close mobile menu on Escape — document-level so it works regardless of
  // which element inside the drawer holds focus.
  useEffect(() => {
    if (!mobileMenuOpen) return () => {}
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape") setMobileMenuOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [mobileMenuOpen])

  // Close mobile menu on route change. Subscribe to the router event rather
  // than calling setState synchronously inside an effect body — the event
  // callback runs only when the route actually changes.
  useEffect(() => {
    const close = (): void => setMobileMenuOpen(false)
    router.events.on("routeChangeStart", close)
    return () => router.events.off("routeChangeStart", close)
  }, [router.events])

  // Lock background scroll while the mobile menu is open. Plain
  // `overflow: hidden` on body is ignored by iOS Safari for touch scrolling,
  // so freeze the body with `position: fixed` (offset by the current scroll)
  // and restore the scroll position on close — the only reliable cross-browser
  // lock.
  useEffect(() => {
    if (!mobileMenuOpen) return () => {}
    const { body } = document
    const scrollY = window.scrollY
    const prev = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    }
    body.style.position = "fixed"
    body.style.top = `-${scrollY}px`
    body.style.width = "100%"
    body.style.overflow = "hidden"
    return () => {
      body.style.position = prev.position
      body.style.top = prev.top
      body.style.width = prev.width
      body.style.overflow = prev.overflow
      window.scrollTo(0, scrollY)
    }
  }, [mobileMenuOpen])

  return (
    <div className="flex items-center">
      {/* Mobile Menu Button — hidden when unauthenticated */}
      {isAuthed && (
        <div className="lg:hidden mr-3">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-md hover:bg-gray-700 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-400"
            aria-expanded={mobileMenuOpen}
            aria-haspopup="dialog"
            aria-label="Navigation menu"
          >
            {mobileMenuOpen ? (
              <i className="fas fa-times text-white text-lg w-5"></i>
            ) : (
              <i className="fas fa-bars text-white text-lg w-5"></i>
            )}
          </button>

          {/* Backdrop — tap anywhere outside the drawer to dismiss */}
          {mobileMenuOpen && (
            <div
              data-testid="mobile-nav-backdrop"
              className="fixed inset-0 z-40 bg-black/50 lg:hidden"
              onClick={closeMobileMenu}
            />
          )}

          {/* Mobile drawer — slides in from the left edge on open; unmounted
              while closed so its links stay out of the tab order. */}
          {mobileMenuOpen && (
            <div
              role="dialog"
              aria-label="Navigation"
              className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white shadow-[0_2px_10px_rgb(0_0_0/0.1)] lg:hidden animate-drawer-in"
            >
              <div className="flex items-center justify-between bg-gray-800 px-4 py-3 text-white">
                <span className="text-lg font-bold">
                  Holds<i>worth</i>
                </span>
                <button
                  onClick={closeMobileMenu}
                  aria-label="Close menu"
                  className="rounded p-1 text-gray-300 transition-colors hover:bg-gray-700 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <i className="fas fa-times w-5 text-center text-lg"></i>
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto overscroll-contain px-2 pb-4 pt-1">
                {sections.map((section) => {
                  const filteredItems = filterNavItems(
                    section.items,
                    isAdmin,
                    canRunAi,
                    zenMode,
                  )
                  if (filteredItems.length === 0) return null
                  return (
                    <div key={section.title}>
                      <p className="px-2.5 pb-1 pt-4 text-xs font-semibold text-gray-500">
                        {section.title}
                      </p>
                      {filteredItems.map((item) => (
                        <NavItemRow
                          key={item.href}
                          item={item}
                          active={isActiveRoute(router.pathname, item.href)}
                          colors={
                            sectionColors[section.title] || defaultSectionColor
                          }
                          pending={pendingFor(item.href)}
                          onNavigate={closeMobileMenu}
                          onAction={openAction}
                        />
                      ))}
                    </div>
                  )
                })}
              </nav>
            </div>
          )}
        </div>
      )}

      {/* Brand */}
      <Link
        href="/"
        className="text-xl font-bold text-white hover:text-gray-200 transition-colors rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        Holds<i>worth</i>
      </Link>

      {/* In-development badge — visible to everyone (incl. unauthenticated
          visitors) so it's clear the app is a work in progress. Links to the
          repo where feedback and contributions are welcome. */}
      <a
        href="https://github.com/monowai/bc-view"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="In active development — feedback and contributions welcome"
        title="In active development — feedback & contributions welcome"
        className="ml-2 hidden sm:inline-flex items-center rounded-full bg-amber-400/90 px-2 py-0.5 text-micro font-semibold uppercase tracking-wide text-gray-900 transition-colors hover:bg-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        Beta
      </a>

      {/* Desktop Navigation — hidden when unauthenticated */}
      {isAuthed && (
        <nav className="hidden lg:flex items-center ml-8 space-x-1">
          {sections.map((section) => (
            <DesktopDropdown
              key={section.title}
              section={section}
              isAdmin={isAdmin}
              canRunAi={canRunAi}
              zenMode={zenMode}
              router={router}
              pendingFor={pendingFor}
              onAction={openAction}
            />
          ))}
        </nav>
      )}

      {/* Plan → Enter Payslip, Set Up Payslip, Enter Spend and Budget, rendered once for the whole header. */}
      {isAuthed && (
        <PayslipModal
          modalOpen={payslipOpen}
          onClose={() => setPayslipOpen(false)}
        />
      )}
      {isAuthed && payslipSetupOpen && (
        <PayslipTemplateDialog onClose={() => setPayslipSetupOpen(false)} />
      )}
      {isAuthed && spendOpen && (
        <SpendLogDialog onClose={() => setSpendOpen(false)} />
      )}
      {isAuthed && budgetOpen && (
        <BudgetDialog onClose={() => setBudgetOpen(false)} />
      )}
    </div>
  )
}

export default HeaderBrand
