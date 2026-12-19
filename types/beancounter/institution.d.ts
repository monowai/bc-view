// A bank, fund house or other provider the user holds accounts and funds with,
// as the caller sees it (svc-data InstitutionView). svc-data orders the list:
// the caller's used ones first, most recently valued leading, then by name.
export interface Institution {
  id: string
  name: string
  shared: boolean // In the catalogue every user picks from; false for the caller's own
  editable: boolean // The caller may rename or delete it
  used: boolean // One of the caller's assets names it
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
