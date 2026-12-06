import type { GetServerSidePropsResult } from "next"

// A trade needs a portfolio, and is entered from that portfolio's holdings.
// The bare route has none, so it sends the user to pick one.
export const getServerSideProps = (): GetServerSidePropsResult<
  Record<string, never>
> => ({
  redirect: { destination: "/portfolios", permanent: false },
})

export default function TradeRedirect(): null {
  return null
}
