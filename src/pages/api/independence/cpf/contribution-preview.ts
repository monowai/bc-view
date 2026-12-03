import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"
import { CPF_CURRENCY } from "@utils/independence/cpf"

// svc-retire takes the owner's age from their stored date of birth, so no
// age is forwarded.
export default createApiHandler({
  url: (req) => {
    const monthlySalary = asScalar(req.query.monthlySalary)
    const currency = asScalar(req.query.currency) || CPF_CURRENCY
    return getRetireUrl(
      `/cpf/contribution-preview?monthlySalary=${encodeURIComponent(monthlySalary)}&currency=${encodeURIComponent(currency)}`,
    )
  },
  methods: ["GET"],
})
