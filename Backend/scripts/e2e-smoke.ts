/**
 * End-to-end golden path for the Speed Credit API, run in-process against the
 * local MongoDB replica set: no external server, no shell tooling.
 *
 *   DATABASE_URL=mongodb://127.0.0.1:27017/speed-credit-dev?replicaSet=rs0 \
 *     npx tsx scripts/e2e-smoke.ts
 *
 * Verification codes are only ever printed by the `log` messaging driver, so the
 * harness captures them from stdout instead of reading a secret from the database.
 */
import { createApp } from '../src/app.js'
import { prisma } from '../src/prisma.js'
import { hashPassword } from '../src/auth.js'
import { buildSchedule, daysBetween, penaltyFor } from '../src/services/schedule.js'
import { runCompletionSweep, runDefaultJob, runOverdueJob, runReminderJob, runSuspensionJob } from '../src/jobs/maintenance.js'

const ADMIN_EMAIL = 'loanadmin-e2e@example.rw'
const SECURITY_EMAIL = 'security-e2e@example.rw'
const ADMIN_PASSWORD = 'Admin-Password-9!'
const CLIENT_PASSWORD = 'Password123!'

let failures = 0
const codes: string[] = []

const realLog = console.log.bind(console)
console.log = (...args: unknown[]) => {
  const text = args.map(String).join(' ')
  const match = text.match(/code is (\d{6})/)
  if (match) codes.push(match[1])
  if (!text.startsWith('[notify:') && !text.startsWith('GET ') && !text.startsWith('POST ')) realLog(...(args as []))
}

function step(title: string) {
  realLog(`\n\u001b[1m== ${title}\u001b[0m`)
}

function check(label: string, actual: unknown, expected: unknown) {
  if (String(actual) === String(expected)) {
    realLog(`  ok   ${label} = ${String(actual)}`)
  } else {
    realLog(`  FAIL ${label} = ${String(actual)} (expected ${String(expected)})`)
    failures += 1
  }
}

function latestCode(): string {
  return codes[codes.length - 1] ?? ''
}

type Api = {
  status: number
  body: any
}

async function api(
  base: string,
  method: string,
  path: string,
  options: { token?: string; json?: unknown; form?: FormData; headers?: Record<string, string> } = {},
): Promise<Api> {
  const headers: Record<string, string> = { ...options.headers }
  if (options.token) headers.authorization = `Bearer ${options.token}`

  let payload: BodyInit | undefined
  if (options.json !== undefined) {
    headers['content-type'] = 'application/json'
    payload = JSON.stringify(options.json)
  } else if (options.form) {
    payload = options.form
  }

  const response = await fetch(base + path, { method, headers, body: payload })
  const text = await response.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    /* binary or plain-text responses keep their raw body */
  }
  return { status: response.status, body: body as any }
}

const data = (response: Api) => response.body?.data

async function main() {
  const app = createApp()
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  realLog(`API under test: ${base}`)

  // Deterministic admin accounts for this run.
  const adminHash = hashPassword(ADMIN_PASSWORD)
  for (const [email, role, phone] of [
    [ADMIN_EMAIL, 'LOAN_ADMIN', '+250788900201'],
    [SECURITY_EMAIL, 'SECURITY_ADMIN', '+250788900202'],
  ] as const) {
    const fullName = role === 'LOAN_ADMIN' ? 'E2E Loan Admin' : 'E2E Security Admin'
    const existing = await prisma.user.findFirst({ where: { email } })
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash: adminHash, status: 'ACTIVE', mfaEnabled: true, role },
      })
    } else {
      await prisma.user.create({
        data: {
          email,
          phone,
          fullName,
          passwordHash: adminHash,
          role,
          status: 'ACTIVE',
          mfaEnabled: true,
          emailVerified: true,
        },
      })
    }
  }

  const stamp = Date.now()
  const clientEmail = `e2e-${stamp}@example.rw`
  const clientName = 'E2E Client'

  step('0. health and legacy surface')
  check('GET /health', (await api(base, 'GET', '/health')).status, 200)
  for (const path of ['/api/v1/clients', '/api/v1/loans', '/api/v1/payments']) {
    check(`${path} removed`, (await api(base, 'GET', path)).status, 404)
  }
  check('GET /api/v1/reports/portfolio without token', (await api(base, 'GET', '/api/v1/reports/portfolio')).status, 401)

  step('1. registration stays pending until the emailed code is used')
  const registered = await api(base, 'POST', '/api/v1/auth/register', {
    json: { email: clientEmail, password: CLIENT_PASSWORD, fullName: clientName },
  })
  check('POST /auth/register', registered.status, 201)
  check('status', data(registered)?.user?.status, 'PENDING')

  const earlyLogin = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: CLIENT_PASSWORD },
  })
  check('login before verification', earlyLogin.status, 403)

  check('POST /auth/verify', (await api(base, 'POST', '/api/v1/auth/verify', {
    json: { target: clientEmail, code: latestCode() },
  })).status, 200)

  step('2. sign-in')
  const login = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: CLIENT_PASSWORD },
  })
  check('POST /auth/login', login.status, 200)
  const clientToken = String(data(login)?.token ?? '')
  check('bad password', (await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: 'not-the-password' },
  })).status, 401)

  step('3. the six-month ceiling and KYC are enforced on applications')
  check('seven periods rejected', (await api(base, 'POST', '/api/v1/client/applications', {
    token: clientToken,
    json: { fullName: clientName, nationalId: '1199080012345678', email: clientEmail, amount: 300000, repaymentPeriod: 7 },
  })).status, 400)

  const wrongName = await api(base, 'POST', '/api/v1/client/applications', {
    token: clientToken,
    json: { fullName: 'Impersonator', nationalId: '1199080012345678', email: clientEmail, amount: 300000, repaymentPeriod: 3 },
  })
  check('KYC fails on mismatched name', data(wrongName)?.kyc?.verified, false)

  const applied = await api(base, 'POST', '/api/v1/client/applications', {
    token: clientToken,
    json: { fullName: clientName, nationalId: '1199080012345678', email: clientEmail, amount: 300000, repaymentPeriod: 3, purpose: 'Working capital' },
  })
  check('POST /client/applications', applied.status, 201)
  const applicationId = String(data(applied)?.application?.id ?? '')
  check('KYC verified for the matching name', data(applied)?.kyc?.verified, true)

  check('duplicate open application', (await api(base, 'POST', '/api/v1/client/applications', {
    token: clientToken,
    json: { fullName: clientName, nationalId: '1199080012345678', email: clientEmail, amount: 100000, repaymentPeriod: 2 },
  })).status, 409)

  check('client cannot reach the admin portal', (await api(base, 'GET', '/api/v1/admin/loans', { token: clientToken })).status, 403)

  step('4. loan admin signs in through MFA')
  const adminStep1 = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  })
  check('mfaRequired', data(adminStep1)?.mfaRequired, true)
  const adminLogin = await api(base, 'POST', '/api/v1/auth/login-mfa', {
    json: { challenge: String(data(adminStep1)?.challenge ?? ''), code: latestCode() },
  })
  check('POST /auth/login-mfa', adminLogin.status, 200)
  const adminToken = String(data(adminLogin)?.token ?? '')

  step('5. approval builds the repayment schedule')
  const approved = await api(base, 'POST', `/api/v1/admin/applications/${applicationId}/approve`, {
    token: adminToken,
    json: { interestRate: 24, interestMethod: 'FLAT', penaltyRate: 5, startDate: '2026-11-01' },
  })
  check('POST /admin/applications/:id/approve', approved.status, 201)
  const loanId = String(data(approved)?.id ?? '')
  const schedules: any[] = data(approved)?.schedules ?? []
  check('installments', schedules.length, 3)
  const sumDue = schedules.reduce((acc, row) => acc + Number(row.amountDue), 0)
  check('schedule sums to principal + interest', sumDue, 318000)
  check('loan starts APPROVED', data(approved)?.status, 'APPROVED')

  const disbursed = await api(base, 'POST', `/api/v1/admin/loans/${loanId}/disburse`, {
    token: adminToken,
    json: {},
  })
  check('POST /admin/loans/:id/disburse', disbursed.status, 200)
  check('loan is ACTIVE', data(disbursed)?.status, 'ACTIVE')

  step('6. borrower submits payment evidence')
  const installments = await api(base, 'GET', `/api/v1/client/loans/${loanId}/eligible-installments`, { token: clientToken })
  const first = data(installments)?.[0]
  const scheduleId = String(first?.id ?? '')
  const amountDue = Number(first?.amountDue ?? 0)

  const form = new FormData()
  form.set('loanId', loanId)
  form.set('scheduleId', scheduleId)
  form.set('amount', String(amountDue))
  form.set('paymentDate', '2026-11-06T09:00:00.000Z')
  form.set('method', 'MOBILE_MONEY')
  form.set('reference', `E2E-${stamp}`)
  form.set('evidence', new Blob(['e2e receipt'], { type: 'image/png' }), 'receipt.png')
  const evidence = await api(base, 'POST', '/api/v1/client/payment-evidence', {
    token: clientToken,
    form,
  })
  check('POST /client/payment-evidence', evidence.status, 201)
  const submissionId = String(data(evidence)?.id ?? '')

  const dupForm = new FormData()
  dupForm.set('loanId', loanId)
  dupForm.set('scheduleId', scheduleId)
  dupForm.set('amount', String(amountDue))
  dupForm.set('paymentDate', '2026-11-06T09:00:00.000Z')
  dupForm.set('method', 'MOBILE_MONEY')
  dupForm.set('reference', `E2E-DUP-${stamp}`)
  dupForm.set('evidence', new Blob(['e2e receipt'], { type: 'image/png' }), 'receipt.png')
  check('second pending submission for the same installment', (await api(base, 'POST', '/api/v1/client/payment-evidence', {
    token: clientToken,
    form: dupForm,
  })).status, 409)

  const evidenceUrl = String(data(evidence)?.evidenceUrl ?? '')
  check('evidence file requires a session', (await api(base, 'GET', evidenceUrl)).status, 401)
  check('owner can read the evidence file', (await api(base, 'GET', evidenceUrl, { token: clientToken })).status, 200)

  step('7. admin approval posts the payment to the ledger')
  const approve = await api(base, 'POST', `/api/v1/admin/payment-evidence/${submissionId}/approve`, {
    token: adminToken,
    json: {},
  })
  check('POST /admin/payment-evidence/:id/approve', approve.status, 200)
  check('amount applied', data(approve)?.appliedTotal, amountDue)

  const loanAfter = await api(base, 'GET', `/api/v1/admin/loans/${loanId}`, { token: adminToken })
  check('loan totalPaid', data(loanAfter)?.totalPaid, amountDue)
  check('installment 1 is PAID', data(loanAfter)?.schedules?.[0]?.status, 'PAID')
  check('one REPAYMENT transaction', (data(loanAfter)?.transactions ?? []).filter((t: any) => t.type === 'REPAYMENT').length, 1)

  // The approve route derives a stable key from (session, submission), so the
  // double-clicked button replays the first result instead of paying twice...
  const replay = await api(base, 'POST', `/api/v1/admin/payment-evidence/${submissionId}/approve`, {
    token: adminToken,
    json: {},
  })
  check('replay of the same key', replay.status, 200)
  const afterReplay = await api(base, 'GET', `/api/v1/admin/loans/${loanId}`, { token: adminToken })
  check('replay did not post money twice', data(afterReplay)?.totalPaid, amountDue)
  check('replay did not add a transaction', (data(afterReplay)?.transactions ?? []).filter((t: any) => t.type === 'REPAYMENT').length, 1)
  // ...while a genuinely new approval attempt is refused on its merits.
  check('approve with a fresh key', (await api(base, 'POST', `/api/v1/admin/payment-evidence/${submissionId}/approve`, {
    token: adminToken,
    json: {},
    headers: { 'Idempotency-Key': `manual-${stamp}` },
  })).status, 400)

  step('8. reports')
  check('GET /reports/portfolio', (await api(base, 'GET', '/api/v1/reports/portfolio', { token: adminToken })).status, 200)
  check('unknown dataset', (await api(base, 'GET', '/api/v1/reports/nope', { token: adminToken })).status, 404)
  check('unsupported format', (await api(base, 'GET', '/api/v1/reports/portfolio/export?format=exe', { token: adminToken })).status, 400)

  const exports: Record<string, { type: string; magic: string }> = {
    csv: { type: 'text/csv', magic: '\xEF\xBB\xBF' },
    xlsx: { type: 'spreadsheetml', magic: 'PK' },
    docx: { type: 'wordprocessingml', magic: 'PK' },
    pdf: { type: 'application/pdf', magic: '%PDF' },
  }
  for (const [format, expectation] of Object.entries(exports)) {
    const response = await fetch(`${base}/api/v1/reports/portfolio/export?format=${format}`, {
      headers: { authorization: `Bearer ${adminToken}` },
    })
    const buffer = Buffer.from(await response.arrayBuffer())
    check(`${format} status`, response.status, 200)
    check(`${format} content-type`, (response.headers.get('content-type') ?? '').includes(expectation.type), true)
    check(`${format} magic bytes`, buffer.subarray(0, 4).toString('latin1').startsWith(expectation.magic), true)
    if (format === 'csv') check('csv starts with a UTF-8 BOM', buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf, true)
    check(`${format} is not empty`, buffer.length > 100, true)
  }

  step('9. password recovery and admin password rules')
  const forgot = await api(base, 'POST', '/api/v1/auth/forgot-password', { json: { target: clientEmail } })
  check('POST /auth/forgot-password', forgot.status, 200)
  const reset = await api(base, 'POST', '/api/v1/auth/reset-password', {
    json: { target: clientEmail, code: latestCode(), newPassword: 'Recovered-Password-9!' },
  })
  check('POST /auth/reset-password', reset.status, 200)
  check('old password no longer works', (await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: CLIENT_PASSWORD },
  })).status, 401)
  check('recovered password works', (await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: 'Recovered-Password-9!' },
  })).status, 200)

  // A request left over from an earlier run would answer 409 instead of 202.
  await prisma.passwordChangeRequest.deleteMany({ where: { status: 'PENDING' } })
  const adminChange = await api(base, 'POST', '/api/v1/auth/change-password', {
    token: adminToken,
    json: { currentPassword: ADMIN_PASSWORD, newPassword: 'Rotation-Password-9!' },
  })
  check('loan admin password change needs approval', adminChange.status, 202)
  check('pendingApproval', data(adminChange)?.pendingApproval, true)

  step('10. security admin portal')
  check('loan admin is locked out of security', (await api(base, 'GET', '/api/v1/security/users', { token: adminToken })).status, 403)
  const secStep1 = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: SECURITY_EMAIL, password: ADMIN_PASSWORD },
  })
  const secLogin = await api(base, 'POST', '/api/v1/auth/login-mfa', {
    json: { challenge: String(data(secStep1)?.challenge ?? ''), code: latestCode() },
  })
  const securityToken = String(data(secLogin)?.token ?? '')
  check('GET /security/users', (await api(base, 'GET', '/api/v1/security/users', { token: securityToken })).status, 200)
  check('GET /security/overview', (await api(base, 'GET', '/api/v1/security/overview', { token: securityToken })).status, 200)

  const clientLogin = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: 'Recovered-Password-9!' },
  })
  const suspendToken = String(data(clientLogin)?.token ?? '')
  const suspended = await api(base, 'POST', `/api/v1/security/users/${data(clientLogin)?.user?.id}/suspend`, {
    token: securityToken,
    json: { reason: 'E2E suspension check' },
  })
  check('security admin suspends a client', suspended.status, 200)
  // Non-zero here is the point: a session stored with an absent revokedAt would
  // never match `revokedAt: null`, and suspension would silently keep tokens alive.
  check('suspending revoked the live sessions', data(suspended)?.sessionsRevoked >= 1, true)
  check('suspended client is locked out', (await api(base, 'GET', '/api/v1/auth/me', { token: suspendToken })).status, 401)
  check('suspended client cannot sign in again', (await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: 'Recovered-Password-9!' },
  })).status, 403)
  const reactivated = await api(base, 'POST', `/api/v1/security/users/${data(clientLogin)?.user?.id}/reactivate`, {
    token: securityToken,
    json: {},
  })
  check('security admin reactivates the client', reactivated.status, 200)
  // Suspension revoked that session, so the old token stays dead...
  check('revoked session does not come back', (await api(base, 'GET', '/api/v1/auth/me', { token: suspendToken })).status, 401)
  // ...but the account is usable again.
  const afterReactivate = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: 'Recovered-Password-9!' },
  })
  check('client can sign in again after reactivation', afterReactivate.status, 200)

  step('11. session controls')
  check('idle window is advertised', data(await api(base, 'GET', '/api/v1/auth/me', { token: securityToken }))?.idleTimeoutMs, 300000)
  const logout = await api(base, 'POST', '/api/v1/auth/logout', { token: adminToken })
  check('POST /auth/logout', logout.status, 200)
  check('token is dead after logout', (await api(base, 'GET', '/api/v1/admin/loans', { token: adminToken })).status, 401)

  step('12. schedule maths is exact')
  const rows = buildSchedule({
    principal: 300000n,
    interestRate: 24,
    interestMethod: 'FLAT',
    periods: 3,
    frequency: 'MONTHLY',
    startDate: new Date('2026-11-01T00:00:00.000Z'),
  })
  check('flat schedule total', rows.reduce((acc, r) => acc + r.amountDue, 0n), 318000n)
  check('principal column totals the loan', rows.reduce((acc, r) => acc + r.principalAmount, 0n), 300000n)
  check('reducing balance total', (() => {
    const reducing = buildSchedule({
      principal: 300000n,
      interestRate: 24,
      interestMethod: 'REDUCING_BALANCE',
      periods: 3,
      frequency: 'MONTHLY',
      startDate: new Date('2026-11-01T00:00:00.000Z'),
    })
    return reducing.reduce((acc, r) => acc + r.amountDue, 0n)
  })(), 312000n)
  check('penalty prorated for 15 days', penaltyFor({ remainingBalance: 100000n, penaltyRate: 5, daysOverdue: 15 }), 2500n)


  step('13. overdue, penalty, reminder and dormancy jobs')
  // Step 9 revoked the borrower's sessions and step 11 logged the admin out, so
  // both sign in again with their current credentials before the job run.
  const jobsAdminStep1 = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  })
  const jobsAdminLogin = await api(base, 'POST', '/api/v1/auth/login-mfa', {
    json: { challenge: String(data(jobsAdminStep1)?.challenge ?? ''), code: latestCode() },
  })
  const adminToken2 = String(data(jobsAdminLogin)?.token ?? '')
  check('admin signed in again', jobsAdminLogin.status, 200)

  const jobsClientLogin = await api(base, 'POST', '/api/v1/auth/login', {
    json: { identifier: clientEmail, password: 'Recovered-Password-9!' },
  })
  const clientToken2 = String(data(jobsClientLogin)?.token ?? '')
  check('borrower signed in again', jobsClientLogin.status, 200)

  // Backdating the start puts the first monthly installment in the past, so the
  // overdue job has something to work on without waiting for a clock.
  const applied2 = await api(base, 'POST', '/api/v1/client/applications', {
    token: clientToken2,
    json: { fullName: clientName, nationalId: '1199080012345678', email: clientEmail, amount: 120000, repaymentPeriod: 2 },
  })
  check('second application', applied2.status, 201)
  const backdated = new Date(Date.now() - 40 * 86_400_000)
  const approved2 = await api(base, 'POST', `/api/v1/admin/applications/${data(applied2)?.application?.id}/approve`, {
    token: adminToken2,
    json: { interestRate: 12, interestMethod: 'FLAT', penaltyRate: 10, startDate: backdated.toISOString() },
  })
  check('second loan approved', approved2.status, 201)
  const loan2 = String(data(approved2)?.id ?? '')
  check('second loan disbursed', (await api(base, 'POST', `/api/v1/admin/loans/${loan2}/disburse`, { token: adminToken2, json: {} })).status, 200)

  const overdueRun = await runOverdueJob()
  check('installments marked overdue', overdueRun.markedOverdue >= 1, true)
  check('penalty accrued', overdueRun.penaltiesApplied >= 1, true)

  const loan2After = await api(base, 'GET', `/api/v1/admin/loans/${loan2}`, { token: adminToken2 })
  const due1: any = (data(loan2After)?.schedules ?? [])[0] ?? {}
  check('first installment is OVERDUE', due1?.status, 'OVERDUE')
  check('loan escalated to OVERDUE', data(loan2After)?.status, 'OVERDUE')

  const penaltyRows = (data(loan2After)?.transactions ?? []).filter((t: any) => t.type === 'PENALTY')
  check('one penalty transaction', penaltyRows.length, 1)
  // The engine prorates by the real age of the missed installment, not a fixed 30 days.
  const expectedPenalty = penaltyFor({
    remainingBalance: BigInt(due1?.amountDue ?? 0),
    penaltyRate: 10,
    daysOverdue: daysBetween(new Date(due1?.dueDate ?? Date.now()), new Date()),
  })
  check('penalty matches the prorated engine', Number(penaltyRows[0]?.amount ?? 0), Number(expectedPenalty))
  check('outstanding grew by the penalty', Number(data(loan2After)?.outstandingBalance), 122400 + Number(penaltyRows[0]?.amount ?? 0))

  // Re-running the job on the same day must not double-charge.
  const secondRun = await runOverdueJob()
  check('penalty job is idempotent per day', secondRun.penaltiesApplied, 0)
  const loan2Again = await api(base, 'GET', `/api/v1/admin/loans/${loan2}`, { token: adminToken2 })
  check('still one penalty row', (data(loan2Again)?.transactions ?? []).filter((t: any) => t.type === 'PENALTY').length, 1)

  const reminders = await runReminderJob()
  check('overdue reminder sent', reminders.overdueNotices >= 1, true)
  check('rerunning reminders sends nothing', (await runReminderJob()).overdueNotices, 0)
  const clientNotices = await api(base, 'GET', '/api/v1/client/notifications', { token: clientToken2 })
  const noticeTypes = (data(clientNotices) ?? []).map((n: any) => n.type)
  check('borrower was notified about the overdue balance', noticeTypes.includes('OVERDUE'), true)

  // Dormancy: an account created 4 days ago that never signed in is suspended.
  const dormant = await prisma.user.create({
    data: {
      email: `dormant-${stamp}@example.rw`,
      fullName: 'Dormant Account',
      passwordHash: hashPassword(CLIENT_PASSWORD),
      role: 'CLIENT',
      status: 'ACTIVE',
      firstLoginAt: null,
      createdAt: new Date(Date.now() - 4 * 86_400_000),
    },
  })
  const suspensions = await runSuspensionJob()
  check('dormant account suspended', suspensions.suspended >= 1, true)
  check('suspension persisted', (await prisma.user.findUnique({ where: { id: dormant.id } }))?.status, 'SUSPENDED')

  // A 90+ day overdue balance escalates to DEFAULTED.
  await prisma.loanSchedule.update({
    where: { id: String(due1?.id ?? '') },
    data: { dueDate: new Date(Date.now() - 120 * 86_400_000) },
  })
  const defaults = await runDefaultJob()
  check('long-overdue loan flagged', defaults.defaulted >= 1, true)
  check('default persisted', (await prisma.loan.findUnique({ where: { id: loan2 } }))?.status, 'DEFAULTED')

  // Settling everything flips an owing loan back to COMPLETED.
  await prisma.loan.update({ where: { id: loan2 }, data: { outstandingBalance: 0n, status: 'OVERDUE' } })
  check('fully settled loan completed', (await runCompletionSweep()).completed >= 1, true)

  // fetch keeps sockets alive, so close() alone would never settle.
  ;(server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.()
  server.close()
  await prisma.$disconnect()

  realLog(`\n\u001b[1m== summary\u001b[0m`)
  realLog(failures === 0 ? '  all checks passed' : `  ${failures} check(s) failed`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch(async (error) => {
  realLog(error)
  await prisma.$disconnect()
  process.exit(1)
})
