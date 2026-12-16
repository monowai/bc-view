import React from "react"
import { useRouter } from "next/router"
import { useUser } from "@auth0/nextjs-auth0/client"
import { useHeaderDialogs } from "./HeaderDialogs"
import HeaderDropdown, { BAR_FOCUS } from "./HeaderDropdown"
import { RECORD_SECTION } from "./headerMenu"

// The bar's one Action Blue control (DESIGN.md: one per region). It looks the
// same on every page: it marks no current page.
const recordTriggerClass = (): string =>
  `btn-primary btn-primary--sm gap-1.5 ${BAR_FOCUS} focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800`

/**
 * The bar's Record button: one list of things to enter, with the dropdown
 * mechanics of the lists of places. Below `lg` it is a group of the drawer.
 */
export default function HeaderRecord(): React.ReactElement | null {
  const { pathname } = useRouter()
  const { user } = useUser()
  const openAction = useHeaderDialogs()
  if (!user) return null
  return (
    <div className="hidden lg:block">
      <HeaderDropdown
        title={RECORD_SECTION.title}
        items={RECORD_SECTION.items}
        pathname={pathname}
        triggerClass={recordTriggerClass}
        leadingIcon={
          <i aria-hidden="true" className="fas fa-plus text-[11px]"></i>
        }
        align="right"
        onAction={openAction}
      />
    </div>
  )
}
