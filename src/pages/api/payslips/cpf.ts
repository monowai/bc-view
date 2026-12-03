import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"
import { CPF_CURRENCY } from "@utils/independence/cpf"

// svc-retire previews a payslip's CPF from the gross and pay date; it takes
// the owner's age at the pay date itself.
export default createApiHandler({
  url: (req) => {
    const params = new URLSearchParams({
      grossSalary: asScalar(req.query.grossSalary),
      payDate: asScalar(req.query.payDate),
      currency: asScalar(req.query.currency) || CPF_CURRENCY,
    })
    return getRetireUrl(`/payslips/cpf?${params}`)
  },
  methods: ["GET"],
})
