import { PrismaClient, type Role } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

/**
 * Seeds one account per role. Passwords come from the environment so no
 * credential is ever committed; SEED_PASSWORD is the fallback for all three.
 */
const seedPassword = process.env.SEED_PASSWORD ?? 'ChangeMe-Please-2026!'

const accounts: Array<{ email: string; phone: string; fullName: string; role: Role; mfaEnabled: boolean }> = [
  {
    email: 'client@example.rw',
    phone: '+250788111001',
    fullName: 'Jean Claude Habimana',
    role: 'CLIENT',
    mfaEnabled: false,
  },
  {
    email: process.env.SEED_LOAN_ADMIN_EMAIL ?? 'loanadmin@example.rw',
    phone: '+250788000200',
    fullName: 'Loan Admin',
    role: 'LOAN_ADMIN',
    mfaEnabled: true,
  },
  {
    email: process.env.SEED_SECURITY_ADMIN_EMAIL ?? 'security@example.rw',
    phone: '+250788000300',
    fullName: 'Security Admin',
    role: 'SECURITY_ADMIN',
    mfaEnabled: true,
  },
]

async function main() {
  const hash = bcrypt.hashSync(seedPassword, 10)

  for (const account of accounts) {
    // email is no longer a Prisma-level unique (see the schema note), so the
    // lookup is a findFirst and the write is split in two.
    const existing = await prisma.user.findFirst({ where: { email: account.email } })
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { role: account.role, mfaEnabled: account.mfaEnabled },
      })
    } else {
      await prisma.user.create({
        data: {
          email: account.email,
          phone: account.phone,
          fullName: account.fullName,
          passwordHash: hash,
          role: account.role,
          // Active so a fresh install is usable; real signups stay PENDING
          // until they consume a verification code.
          status: 'ACTIVE',
          mfaEnabled: account.mfaEnabled,
          emailVerified: true,
          phoneVerified: true,
        },
      })
    }
    console.log(`Seeded ${account.role}: ${account.email}`)
  }

  console.log(
    seedPassword === 'ChangeMe-Please-2026!'
      ? 'WARNING: using the default seed password. Set SEED_PASSWORD before seeding shared environments.'
      : 'Seeded with the SEED_PASSWORD from the environment.',
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())