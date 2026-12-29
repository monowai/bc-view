import React from "react"
import Link from "next/link"
import { ApiError } from "@utils/api/client/request"

/** svc-retire's code for a plan with pay whose owner set no retirement age. */
const RETIREMENT_AGE_MISSING = "RETIREMENT_AGE_MISSING"

/**
 * Why a projection could not be had, in the server's words. When it needs the
 * owner's retirement age, the owner is led to where that is set.
 */
export default function ProjectionFailure({
  error,
  message = error.message,
  isSharedPlan = false,
}: {
  error: Error
  /** The reason as the caller words it; the server's own by default. */
  message?: string
  /** The plan is someone else's: the reader cannot change its owner's settings. */
  isSharedPlan?: boolean
}): React.ReactElement {
  const needsAge =
    error instanceof ApiError && error.code === RETIREMENT_AGE_MISSING
  if (!needsAge || isSharedPlan) return <>{message}</>
  return (
    <>
      {message}.{" "}
      <Link href="/independence?view=profile" className="font-medium underline">
        Set it on your profile
      </Link>
    </>
  )
}
