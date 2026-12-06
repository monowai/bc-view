import { getServerSideProps } from "@pages/trns/trade"

// A trade needs a portfolio, so the bare route sends the user to pick one.
describe("/trns/trade", () => {
  it("redirects to the portfolio list instead of rendering without a portfolio", () => {
    expect(getServerSideProps()).toEqual({
      redirect: { destination: "/portfolios", permanent: false },
    })
  })
})
