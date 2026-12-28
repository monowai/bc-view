import useSwr from "swr"
import type { StatementAccountSetting } from "types/independence"
import { statementAccountsKey } from "@utils/api/client/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"

/** How the statements of each of the user's accounts are recorded in it; undefined while that is not known. */
export function useStatementAccounts(): {
  settings: StatementAccountSetting[] | undefined
  /** Of one account; svc-retire does not list one that has neither a statement nor a choice. */
  settingOf: (cashAssetId: string) => StatementAccountSetting
  unavailable: boolean
} {
  const { data, error } = useSwr<{ data: StatementAccountSetting[] }>(
    statementAccountsKey,
    simpleFetcher(statementAccountsKey),
  )
  return {
    settings: data?.data,
    settingOf: (cashAssetId) =>
      data?.data.find((s) => s.cashAssetId === cashAssetId) ?? {
        cashAssetId,
        everyLine: false,
        statements: 0,
        withoutBalance: 0,
      },
    unavailable: Boolean(error) && !data,
  }
}
