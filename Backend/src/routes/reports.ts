import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../prisma.js'
import { ok, wrap, ApiError } from '../http.js'
import { requireAuth, requireRole } from '../auth.js'
import { toCsv, toDocx, toPdf, toXlsx, type ReportTable } from '../services/exporters.js'
import { daysBetween } from '../services/schedule.js'

const router = Router()
router.use(requireAuth(), requireRole('LOAN_ADMIN', 'SECURITY_ADMIN'))

const rangeSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  preset: z.enum(['TODAY', 'THIS_WEEK', 'THIS_MONTH', 'LAST_MONTH', 'CUSTOM']).optional(),
})

/** Ranges are resolved server-side so a client cannot widen its own access. */
export function resolveRange(input: { from?: Date; to?: Date; preset?: string }): { from: Date; to: Date } {
  const now = new Date()
  if (input.from && input.to) return { from: input.from, to: input.to }

  switch (input.preset) {
    case 'TODAY': {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      return { from: start, to: now }
    }
    case 'THIS_WEEK': {
      const start = new Date(now)
      start.setDate(now.getDate() - ((now.getDay() + 6) % 7))
      start.setHours(0, 0, 0, 0)
      return { from: start, to: now }
    }
    case 'THIS_MONTH':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: now }
    case 'LAST_MONTH':
      return {
        from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
        to: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59),
      }
    default:
      return { from: new Date(Date.UTC(2000, 0, 1)), to: now }
  }
}

const francs = (v: bigint | number | null | undefined) => Number(v ?? 0)

async function portfolioRows(range: { from: Date; to: Date }) {
  const loans = await prisma.loan.findMany({
    where: { createdAt: { gte: range.from, lte: range.to } },
    include: { client: { select: { fullName: true, email: true, phone: true } }, schedules: true },
    orderBy: { createdAt: 'asc' },
  })

  return loans.map((loan) => {
    const overdue = loan.schedules.filter((s) => s.status === 'OVERDUE')
    const worst = overdue.reduce((min, s) => (s.dueDate < min ? s.dueDate : min), overdue[0]?.dueDate ?? loan.startDate)
    return {
      loanNumber: loan.loanNumber,
      client: loan.client.fullName ?? '—',
      email: loan.client.email ?? '',
      phone: loan.client.phone ?? '',
      principal: francs(loan.principalAmount),
      interestRate: loan.interestRate,
      interest: francs(loan.totalInterest),
      penalties: francs(loan.totalPenalties),
      paid: francs(loan.totalPaid),
      outstanding: francs(loan.outstandingBalance),
      status: loan.status,
      startDate: loan.startDate.toISOString().slice(0, 10),
      endDate: loan.endDate.toISOString().slice(0, 10),
      daysOverdue: overdue.length ? daysBetween(worst, new Date()) : 0,
      installments: loan.schedules.length,
    }
  })
}

async function paymentRows(range: { from: Date; to: Date }) {
  const rows = await prisma.loanTransaction.findMany({
    where: { createdAt: { gte: range.from, lte: range.to }, type: { in: ['REPAYMENT', 'PENALTY', 'ADJUSTMENT', 'REVERSAL'] } },
    include: { loan: { include: { client: { select: { fullName: true } } } }, schedule: { select: { installmentNumber: true } } },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map((t) => ({
    date: t.createdAt.toISOString().slice(0, 10),
    loanNumber: t.loan.loanNumber,
    client: t.loan.client.fullName ?? '—',
    type: t.type,
    installment: t.schedule?.installmentNumber ?? '—',
    amount: francs(t.amount),
    reference: t.reference ?? '',
    reason: t.reason ?? '',
  }))
}

async function overdueRows() {
  const rows = await prisma.loanSchedule.findMany({
    where: { status: 'OVERDUE', remainingBalance: { gt: 0n } },
    include: { loan: { include: { client: { select: { fullName: true, email: true, phone: true } } } } },
    orderBy: { dueDate: 'asc' },
  })
  const now = new Date()
  return rows.map((s) => ({
    loanNumber: s.loan.loanNumber,
    client: s.loan.client.fullName ?? '—',
    email: s.loan.client.email ?? '',
    phone: s.loan.client.phone ?? '',
    installment: s.installmentNumber,
    dueDate: s.dueDate.toISOString().slice(0, 10),
    daysOverdue: daysBetween(s.dueDate, now),
    amountDue: francs(s.amountDue),
    outstanding: francs(s.remainingBalance),
    penalty: francs(s.penaltyAmount),
    bucket: agingBucket(daysBetween(s.dueDate, now)),
  }))
}

async function customerRows(range: { from: Date; to: Date }) {
  const clients = await prisma.user.findMany({
    where: { role: 'CLIENT', createdAt: { gte: range.from, lte: range.to } },
    include: { loans: true, paymentSubmissions: { where: { status: 'APPROVED' } } },
    orderBy: { createdAt: 'asc' },
  })
  return clients.map((c) => ({
    name: c.fullName ?? '—',
    email: c.email ?? '',
    phone: c.phone ?? '',
    nationalId: c.nationalId ?? '',
    status: c.status,
    loans: c.loans.length,
    borrowed: c.loans.reduce((acc, l) => acc + francs(l.principalAmount), 0),
    repaid: c.loans.reduce((acc, l) => acc + francs(l.totalPaid), 0),
    outstanding: c.loans.reduce((acc, l) => acc + francs(l.outstandingBalance), 0),
    joined: c.createdAt.toISOString().slice(0, 10),
  }))
}

function agingBucket(days: number): string {
  if (days <= 30) return '1-30'
  if (days <= 60) return '31-60'
  if (days <= 90) return '61-90'
  return '90+'
}

type DatasetKey = 'portfolio' | 'payments' | 'overdue' | 'customers'

const datasetSpecs: Record<DatasetKey, { title: string; columns: { key: string; label: string }[] }> = {
  portfolio: {
    title: 'Loan Portfolio Report',
    columns: [
      { key: 'loanNumber', label: 'Loan #' }, { key: 'client', label: 'Client' },
      { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
      { key: 'principal', label: 'Principal (RWF)' }, { key: 'interestRate', label: 'Rate %' },
      { key: 'interest', label: 'Interest (RWF)' }, { key: 'penalties', label: 'Penalties (RWF)' },
      { key: 'paid', label: 'Paid (RWF)' }, { key: 'outstanding', label: 'Outstanding (RWF)' },
      { key: 'status', label: 'Status' }, { key: 'daysOverdue', label: 'Days Overdue' },
      { key: 'startDate', label: 'Start' }, { key: 'endDate', label: 'End' },
    ],
  },
  payments: {
    title: 'Payments Report',
    columns: [
      { key: 'date', label: 'Date' }, { key: 'loanNumber', label: 'Loan #' },
      { key: 'client', label: 'Client' }, { key: 'type', label: 'Type' },
      { key: 'installment', label: 'Installment' }, { key: 'amount', label: 'Amount (RWF)' },
      { key: 'reference', label: 'Reference' }, { key: 'reason', label: 'Reason' },
    ],
  },
  overdue: {
    title: 'Overdue Accounts Report',
    columns: [
      { key: 'loanNumber', label: 'Loan #' }, { key: 'client', label: 'Client' },
      { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
      { key: 'installment', label: 'Installment' }, { key: 'dueDate', label: 'Due Date' },
      { key: 'daysOverdue', label: 'Days Overdue' }, { key: 'bucket', label: 'Aging Bucket' },
      { key: 'amountDue', label: 'Amount Due (RWF)' }, { key: 'outstanding', label: 'Outstanding (RWF)' },
      { key: 'penalty', label: 'Penalty (RWF)' },
    ],
  },
  customers: {
    title: 'Customer Report',
    columns: [
      { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' }, { key: 'nationalId', label: 'National ID' },
      { key: 'status', label: 'Account Status' }, { key: 'loans', label: 'Loans' },
      { key: 'borrowed', label: 'Borrowed (RWF)' }, { key: 'repaid', label: 'Repaid (RWF)' },
      { key: 'outstanding', label: 'Outstanding (RWF)' }, { key: 'joined', label: 'Joined' },
    ],
  },
}

async function buildTable(key: DatasetKey, range: { from: Date; to: Date }): Promise<ReportTable> {
  const spec = datasetSpecs[key]
  const rows = key === 'portfolio' ? await portfolioRows(range)
    : key === 'payments' ? await paymentRows(range)
    : key === 'overdue' ? await overdueRows()
    : await customerRows(range)

  const numericTotals = (field: string) => rows.reduce((acc, r) => acc + Number((r as any)[field] ?? 0), 0)

  const summary: Array<{ label: string; value: unknown }> = [{ label: 'Records', value: rows.length }]
  if (key === 'portfolio') {
    summary.push(
      { label: 'Total loaned', value: numericTotals('principal') },
      { label: 'Total repaid', value: numericTotals('paid') },
      { label: 'Total outstanding', value: numericTotals('outstanding') },
      { label: 'Total penalties', value: numericTotals('penalties') },
    )
  } else if (key === 'payments') {
    summary.push({ label: 'Total movement', value: numericTotals('amount') })
  } else if (key === 'overdue') {
    summary.push(
      { label: 'Total outstanding', value: numericTotals('outstanding') },
      { label: 'Total penalties', value: numericTotals('penalty') },
    )
  } else {
    summary.push(
      { label: 'Total borrowed', value: numericTotals('borrowed') },
      { label: 'Total repaid', value: numericTotals('repaid') },
    )
  }

  return {
    title: spec.title,
    subtitle: `${range.from.toISOString().slice(0, 10)} to ${range.to.toISOString().slice(0, 10)}`,
    generatedAt: new Date(),
    columns: spec.columns,
    rows: rows as Array<Record<string, unknown>>,
    summary,
  }
}

router.get('/:dataset', wrap(async (req, res) => {
  const dataset = String(req.params.dataset) as DatasetKey
  if (!datasetSpecs[dataset]) throw new ApiError(404, 'Unknown report dataset.')
  const range = resolveRange(rangeSchema.parse(req.query))
  const table = await buildTable(dataset, range)
  ok(res, table)
}))

router.get('/:dataset/export', wrap(async (req, res) => {
  const dataset = String(req.params.dataset) as DatasetKey
  if (!datasetSpecs[dataset]) throw new ApiError(404, 'Unknown report dataset.')

  const format = String(req.query.format ?? 'csv').toLowerCase()
  const range = resolveRange(rangeSchema.parse(req.query))
  const table = await buildTable(dataset, range)

  // Reports are generated here, never in the browser, per the spec.
  await prisma.auditLog.create({
    data: { actorId: (req as any).user?.sub, action: 'REPORT_EXPORTED', entityType: 'Report', entityId: `${dataset}:${format}`, ipAddress: req.ip, metadata: { range, rows: table.rows.length } },
  })

  const stamp = new Date().toISOString().slice(0, 10)
  const filename = `${dataset}-${stamp}`

  if (format === 'csv') {
    const buf = await toCsv(table)
    res.setHeader('content-type', 'text/csv; charset=utf-8')
    res.setHeader('content-disposition', `attachment; filename="${filename}.csv"`)
    res.send(buf)
    return
  }
  if (format === 'xlsx' || format === 'excel') {
    const buf = await toXlsx(table)
    res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('content-disposition', `attachment; filename="${filename}.xlsx"`)
    res.send(buf)
    return
  }
  if (format === 'docx' || format === 'word') {
    const buf = await toDocx(table)
    res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    res.setHeader('content-disposition', `attachment; filename="${filename}.docx"`)
    res.send(buf)
    return
  }
  if (format === 'pdf') {
    const buf = await toPdf(table)
    res.setHeader('content-type', 'application/pdf')
    res.setHeader('content-disposition', `attachment; filename="${filename}.pdf"`)
    res.send(buf)
    return
  }

  throw new ApiError(400, 'Unsupported export format. Use csv, xlsx, docx or pdf.')
}))

export default router
