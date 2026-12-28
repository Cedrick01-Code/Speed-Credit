import 'dotenv/config'
import { PrismaClient, type Role } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

type SeedAccount = {
  role: Role
  email?: string
  password?: string
  fullName?: string
  phone?: string
}

// Credentials are supplied only through the environment; never use a shared
// source-controlled or implicit default password for privileged accounts.
const accounts: SeedAccount[] = [
  {
    role: 'LOAN_ADMIN',
    email: process.env.SEED_LOAN_ADMIN_EMAIL,
    password: process.env.SEED_LOAN_ADMIN_PASSWORD,
    fullName: process.env.SEED_LOAN_ADMIN_NAME,
    phone: process.env.SEED_LOAN_ADMIN_PHONE,
  },
  {
    role: 'SECURITY_ADMIN',
    email: process.env.SEED_SECURITY_ADMIN_EMAIL,
    password: process.env.SEED_SECURITY_ADMIN_PASSWORD,
    fullName: process.env.SEED_SECURITY_ADMIN_NAME,
    phone: process.env.SEED_SECURITY_ADMIN_PHONE,
  },
  {
    role: 'CLIENT',
    email: process.env.SEED_CLIENT_EMAIL,
    password: process.env.SEED_CLIENT_PASSWORD,
    fullName: process.env.SEED_CLIENT_NAME,
    phone: process.env.SEED_CLIENT_PHONE,
  },
]

async function seedAccount(account: SeedAccount): Promise<void> {
  if (!account.email || !account.password) {
    console.log(`Skipped ${account.role}: its seed email or password is unset.`)
    return
  }
  if (account.password.length < 8) {
    throw new Error(`${account.role} seed password must be at least 8 characters.`)
  }

  const passwordHash = bcrypt.hashSync(account.password, 10)
  const existing = await prisma.user.findFirst({ where: { email: account.email.toLowerCase() } })
  const data = {
    email: account.email.toLowerCase(),
    phone: account.phone || undefined,
    fullName: account.fullName || account.role,
    passwordHash,
    role: account.role,
    status: 'ACTIVE' as const,
    mfaEnabled: account.role !== 'CLIENT',
    emailVerified: true,
    phoneVerified: Boolean(account.phone),
    passwordChangedAt: new Date(),
    failedLoginCount: 0,
    lockedUntil: null,
  }

  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data })
  } else {
    await prisma.user.create({ data })
  }

  console.log(`Seeded active ${account.role} account: ${account.email}`)
}

/** Ensure previously submitted applications reach the newly seeded loan admin. */
async function backfillPendingApplicationNotifications(): Promise<void> {
  const admins = await prisma.user.findMany({ where: { role: 'LOAN_ADMIN', status: 'ACTIVE' } })
  const applications = await prisma.loanApplication.findMany({
    where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
    orderBy: { createdAt: 'asc' },
  })

  let created = 0
  for (const admin of admins) {
    for (const application of applications) {
      const existing = await prisma.notification.findFirst({
        where: { userId: admin.id, entityType: 'LoanApplication', entityId: application.id },
      })
      if (existing) continue

      await prisma.notification.create({
        data: {
          userId: admin.id,
          title: `New loan application: ${application.reference}`,
          message: `${application.fullName} applied for RWF ${Number(application.principalAmount).toLocaleString()} over ${application.repaymentPeriod} months. Status: ${application.status}; KYC: ${application.kycStatus}.`,
          type: 'LOAN_APPLICATION_SUBMITTED',
          entityType: 'LoanApplication',
          entityId: application.id,
        },
      })
      created += 1
    }
  }
  console.log(`Backfilled ${created} pending application notification(s).`)
}

async function main(): Promise<void> {
  for (const account of accounts) await seedAccount(account)
  await backfillPendingApplicationNotifications()
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
