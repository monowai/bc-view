import React, { useEffect } from "react"
import { useRouter } from "next/router"
import Spinner from "@components/ui/Spinner"
import { INSTITUTIONS_PATH } from "@lib/assets/institutions"

/** Institutions are a tab of Custom Assets now: old bookmarks go there. */
export default function InstitutionsRedirect(): React.ReactElement {
  const router = useRouter()
  useEffect(() => {
    void router.replace(INSTITUTIONS_PATH)
  }, [router])
  return (
    <p role="status" className="py-8 text-center text-gray-600">
      <Spinner label="Opening institutions…" />
    </p>
  )
}
