import React from "react"
import { CpfSource } from "types/beancounter"

const LABELS: Partial<Record<CpfSource, string>> = {
  CALCULATED: "Calculated",
  KEYED: "Keyed",
}

/** How a recorded payslip's CPF was set; nothing when it carries none. */
export default function CpfSourceNote({
  source,
}: {
  source: CpfSource
}): React.ReactElement | null {
  const label = LABELS[source]
  if (!label) return null
  return <span className="ml-1 text-xs font-normal text-gray-500">{label}</span>
}
