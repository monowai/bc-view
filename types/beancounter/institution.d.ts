// A bank, fund house or other provider the user holds accounts and funds with
// (svc-data Institution). Owned by the user who made it.
export interface Institution {
  id: string
  name: string
}

// svc-data GET /institutions
export interface InstitutionsResponse {
  data: Institution[]
}

// svc-data POST /institutions and PATCH /institutions/{id}
export interface InstitutionResponse {
  data: Institution
}

// One bank account or private mutual fund and when its value was last checked.
// `due` is svc-data's decision; never work it out from `valuedAt` here.
export interface AssetValuation {
  assetId: string
  code: string
  name: string
  category: string // "ACCOUNT" | "MUTUAL FUND"
  currency: string
  institutionId?: string // Absent when the asset has no institution
  institutionName?: string
  valuedAt?: string // ISO date; absent when the asset was never valued
  due: boolean
  portfolioIds: string[] // The caller's own active portfolios that hold it; never a managed one
}

// What svc-data says needs a fresh value: `dueCount` assets, by a window of
// `staleDays` days (the user's preference, or the server default).
export interface AssetValuations {
  staleDays: number
  dueCount: number
  assets: AssetValuation[]
}

// svc-data GET /assets/valuations and POST /assets/valuations/confirm
export interface AssetValuationsResponse {
  data: AssetValuations
}
