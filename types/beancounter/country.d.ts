// A country a picker offers, as svc-data GET /countries lists it. svc-data
// orders the list: the caller's own country first (`own`), when they have one,
// then the rest by continent A-Z, each continent's countries ranked by market
// importance; the own country is not repeated.
export interface CountryOption {
  code: string // ISO 3166-1 alpha-2
  name: string
  continent: string
  own: boolean
}

// svc-data GET /countries
export interface CountriesResponse {
  data: CountryOption[]
}
