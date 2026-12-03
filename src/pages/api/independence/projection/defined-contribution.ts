import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"
import { CPF_CURRENCY } from "@utils/independence/cpf"

// A plan estimate: svc-retire takes the owner's age today from their stored
// date of birth, so no age is forwarded.
export default createApiHandler({
  url: (req) => {
    const salary = asScalar(req.query.salary)
    const currency = asScalar(req.query.currency) || CPF_CURRENCY
    return getRetireUrl(
      `/projection/defined-contribution?salary=${encodeURIComponent(salary)}&currency=${encodeURIComponent(currency)}`,
    )
  },
  methods: ["GET"],
})
