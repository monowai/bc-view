import React from "react"
import HeaderAssetSearch from "@components/layout/HeaderAssetSearch"
import HeaderBrand from "@components/layout/HeaderBrand"
import { HeaderDialogsProvider } from "@components/layout/HeaderDialogs"
import HeaderChatButton from "@components/layout/HeaderChatButton"
import HeaderRecord from "@components/layout/HeaderRecord"
import HeaderUserControls from "@components/layout/HeaderUserControls"
import ProposedBadge from "@components/layout/ProposedBadge"
import SharesBadge from "@components/layout/SharesBadge"
import WatchlistAlertsBadge from "@components/layout/WatchlistAlertsBadge"

export default function Header(): React.ReactElement {
  return (
    <header className="relative">
      {/* DEBUG: Responsive breakpoint indicator - only in development */}
      {process.env.NODE_ENV === "development" && (
        <div
          className="fixed top-2 left-2 bg-blue-600 text-white text-xs px-2 py-1 rounded font-mono z-50 shadow-lg"
          style={{ fontSize: "10px" }}
        >
          <span className="md:hidden">Mobile</span>
          <span className="hidden md:inline xl:hidden">Tablet</span>
          <span className="hidden xl:inline">Desktop</span>
        </div>
      )}
      <nav className="flex items-center justify-between gap-3 px-2 py-2 sm:px-3 bg-gray-800 text-white">
        <HeaderDialogsProvider>
          <HeaderBrand />
          <div className="flex min-w-0 items-center justify-center md:flex-1">
            <HeaderRecord />
            <HeaderAssetSearch />
          </div>
          <div className="flex items-center gap-2">
            <SharesBadge />
            <WatchlistAlertsBadge />
            <ProposedBadge />
            <HeaderChatButton />
            <HeaderUserControls />
          </div>
        </HeaderDialogsProvider>
      </nav>
    </header>
  )
}
