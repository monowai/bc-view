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
import { useProposedCount } from "@hooks/useProposedCount"
import CountBadge from "@components/ui/CountBadge"
import { useHeaderDialogs } from "./HeaderDialogs"
import {
  ACCOUNT_SECTIONS,
  RECORD_SECTION,
  filterNavItems,
  currentItem,
  isActiveRoute,
  placeSectionsFor,
  type NavAction,
  type NavBadge,
  type NavItem,
  type NavSection,
  type NavViewer,
} from "./headerMenu"

// Active-item colors. Text uses the 700 tier so it clears 4.5:1 on the matching
// -50 background (600 fails for independence/invest). No left-stripe accent —
// the tinted background + colored text carry the active state (see DESIGN.md:
// no border-left > 1px as a colored stripe).
const sectionColors: Record<string, { bg: string; text: string }> = {
  Wealth: { bg: "bg-wealth-50", text: "text-wealth-700" },
  Invest: { bg: "bg-invest-50", text: "text-invest-700" },
  Plan: { bg: "bg-independence-50", text: "text-independence-700" },
}

const defaultSectionColor = {
  bg: "bg-gray-50",
  text: "text-gray-700",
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
        {pending > 0 && <CountBadge count={pending} className="ml-auto" />}
      </Link>
    </>
  )
}

// The bar's two looks for a dropdown trigger: a list of places is quiet text
// that marks the list the current page is in; Record is the bar's one Action
// Blue control (DESIGN.md: one per region) and marks nothing.
type DropdownLook = "place" | "record"

const BAR_FOCUS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"

// A bar entry for a place: white once it is the current one, or open.
function barEntryClass(lit: boolean, current: boolean): string {
  return `relative flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors duration-150 ${BAR_FOCUS} ${
    lit ? "text-white" : "text-gray-400 hover:text-white"
  } ${
    current
      ? "after:absolute after:inset-x-3 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-blue-400 after:content-['']"
      : ""
  }`
}

// Desktop dropdown — opens on hover with a close delay, click also toggles.
// `items` are the entries this user is offered; with none, nothing renders.
function DesktopDropdown({
  title,
  items,
  look = "place",
  pathname,
  countOf,
  onAction,
}: {
  title: string
  items: NavItem[]
  look?: DropdownLook
  pathname: string
  countOf: (item: NavItem) => number
  onAction: (action: NavAction) => void
}): React.ReactElement | null {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null)
  // A mouse over the list has already opened it: a click on the name must
  // not close what the user is reaching for.
  const mouseOverRef = useRef(false)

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

  const isActive =
    look === "place" && items.some((item) => isActiveRoute(pathname, item.href))

  const pending = items.reduce((sum, item) => sum + countOf(item), 0)

  if (items.length === 0) return null

  return (
    <div
      className="relative"
      ref={dropdownRef}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") {
          mouseOverRef.current = true
          cancelClose()
          setIsOpen(true)
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          mouseOverRef.current = false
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
        onClick={() => setIsOpen(mouseOverRef.current || !isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={
          look === "record"
            ? `btn-primary btn-primary--sm gap-1.5 ${BAR_FOCUS} focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800`
            : `${barEntryClass(isActive || isOpen, isActive)} ${
                isOpen ? "bg-white/10" : "hover:bg-white/[0.06]"
              }`
        }
      >
        {look === "record" && (
          <i aria-hidden="true" className="fas fa-plus text-[11px]"></i>
        )}
        {title}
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
        <div
          className={`absolute top-full z-50 pt-1.5 ${look === "record" ? "right-0" : "left-0"}`}
        >
          <div
            className={`menu-panel w-56 animate-menu-in ${look === "record" ? "origin-top-right" : "origin-top-left"}`}
          >
            {items.map((item) => (
              <NavItemRow
                key={item.href}
                item={item}
                active={currentItem(pathname, items) === item}
                colors={sectionColors[title] || defaultSectionColor}
                dense
                pending={countOf(item)}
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

// Who is looking, and the lists of places they are offered.
function useNavViewer(): { viewer: NavViewer; places: NavSection[] } {
  const { admin: isAdmin, canUseAi: canRunAi } = usePermissions()
  const { portfolios } = usePortfolios()
  const { preferences } = useUserPreferences()
  // Zen mode (single portfolio) drops portfolio-list nav entries — nothing to
  // browse. Shared helper so it tracks the rest of bc-view's zen behaviour.
  const zenMode = deriveZenModeFromPreferences(portfolios.length, preferences)
  const places = placeSectionsFor(
    zenSolePortfolio(portfolios, preferences)?.code ?? null,
  )
  return { viewer: { isAdmin, canRunAi, zenMode }, places }
}

const noCount = (): number => 0

/**
 * The bar's Record button: one list of things to enter, with the dropdown
 * mechanics of the lists of places. Below `lg` it is a group of the drawer.
 */
export function HeaderRecord(): React.ReactElement | null {
  const { pathname } = useRouter()
  const { user } = useUser()
  const openAction = useHeaderDialogs()
  if (!user) return null
  return (
    <div className="hidden lg:block">
      <DesktopDropdown
        title={RECORD_SECTION.title}
        items={RECORD_SECTION.items}
        look="record"
        pathname={pathname}
        countOf={noCount}
        onAction={openAction}
      />
    </div>
  )
}

function HeaderBrand(): React.ReactElement {
  const router = useRouter()
  const { user } = useUser()
  const { viewer, places } = useNavViewer()
  const offered = (section: NavSection): NavItem[] =>
    filterNavItems(section.items, viewer)
  const proposedCount = useProposedCount()
  const badgeCounts: Record<NavBadge, number> = { proposed: proposedCount }
  const countOf = (item: NavItem): number =>
    item.badge ? badgeCounts[item.badge] : 0
  const onHome = router.pathname === "/"
  const openAction = useHeaderDialogs()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const isAuthed = !!user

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
                <Link
                  href="/"
                  onClick={closeMobileMenu}
                  aria-current={onHome ? "page" : undefined}
                  className={`menu-row mt-2 py-2.5 ${onHome ? "bg-gray-50 font-medium text-gray-900" : ""}`}
                >
                  <i aria-hidden="true" className="fas fa-house menu-icon"></i>
                  Home
                </Link>
                {/* The bar's lists, then Record, then the account menu's groups. */}
                {[...places, RECORD_SECTION, ...ACCOUNT_SECTIONS].map(
                  (section) => {
                    const items = offered(section)
                    if (items.length === 0) return null
                    return (
                      <div key={section.title}>
                        <p className="px-2.5 pb-1 pt-4 text-xs font-semibold text-gray-500">
                          {section.title}
                        </p>
                        {items.map((item) => (
                          <NavItemRow
                            key={item.href}
                            item={item}
                            active={
                              currentItem(router.pathname, items) === item
                            }
                            colors={
                              sectionColors[section.title] ||
                              defaultSectionColor
                            }
                            pending={countOf(item)}
                            onNavigate={closeMobileMenu}
                            onAction={openAction}
                          />
                        ))}
                      </div>
                    )
                  },
                )}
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
          <Link
            href="/"
            aria-current={onHome ? "page" : undefined}
            className={`${barEntryClass(onHome, onHome)} hover:bg-white/[0.06]`}
          >
            Home
          </Link>
          {places.map((section) => (
            <DesktopDropdown
              key={section.title}
              title={section.title}
              items={offered(section)}
              pathname={router.pathname}
              countOf={countOf}
              onAction={openAction}
            />
          ))}
        </nav>
      )}
    </div>
  )
}

export default HeaderBrand
