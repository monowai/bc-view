import React from "react"
import { CpfSource } from "types/beancounter"

const LABELS: Partial<Record<CpfSource, string>> = {
  CALCULATED: "Calculated",
  KEYED: "Keyed",
}

/** How a recorded payslip's CPF was set; nothing when it carries none. */
export default function CpfSourceNote({
  source,
  className = "ml-1",
}: {
  source: CpfSource
  /** Spacing from the text it sits beside; a figure column puts it before. */
  className?: string
}): React.ReactElement | null {
  const label = LABELS[source]
  if (!label) return null
  return (
    <span className={`${className} text-xs font-normal text-gray-500`}>
      {label}
    </span>
  )
}
