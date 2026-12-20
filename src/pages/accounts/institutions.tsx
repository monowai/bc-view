import React, { useEffect } from "react"
import { useRouter } from "next/router"
import { Loading } from "@components/features/accounts/ManageInstitutions"
import { INSTITUTIONS_PATH } from "@lib/assets/institutions"

/** Institutions are a tab of Custom Assets now: old bookmarks go there. */
export default function InstitutionsRedirect(): React.ReactElement {
  const router = useRouter()
  useEffect(() => {
    void router.replace(INSTITUTIONS_PATH)
  }, [router])
  return <Loading label="Opening institutions…" />
}
