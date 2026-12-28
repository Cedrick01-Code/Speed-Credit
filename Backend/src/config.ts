import 'dotenv/config'

function required(name: string, fallbackProd?: string): string {
  const value = process.env[name]
  if (value && value.length > 0) return value
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return fallbackProd ?? ''
}

const isProd = process.env.NODE_ENV === 'production'

export const config = {
  isProd,
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  databaseUrl: required('DATABASE_URL'),
  accessSecret: required('JWT_ACCESS_SECRET', 'development-only-access-secret'),
  refreshSecret: required('JWT_REFRESH_SECRET', 'development-only-refresh-secret'),
  accessTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL ?? 15 * 60),
  refreshTtlSeconds: Number(process.env.REFRESH_TOKEN_TTL ?? 7 * 24 * 60 * 60),
  // Spec: a session dies after 5 minutes without any action.
  idleTimeoutMs: Number(process.env.SESSION_IDLE_TIMEOUT_MS ?? 5 * 60 * 1000),
  // Spec: an account that never logs in within 3 days is suspended.
  firstLoginSuspensionMs: Number(process.env.FIRST_LOGIN_SUSPENSION_MS ?? 3 * 24 * 60 * 60 * 1000),
  // Spec: reminders begin 5 days before the due date and repeat daily.
  reminderLeadDays: Number(process.env.REMINDER_LEAD_DAYS ?? 5),
  // Spec: a 90-day overdue balance is escalated to the admin as a default.
  defaultAfterDays: Number(process.env.DEFAULT_AFTER_DAYS ?? 90),
  maxFailedLogins: Number(process.env.MAX_FAILED_LOGINS ?? 5),
  lockoutMinutes: Number(process.env.LOCKOUT_MINUTES ?? 15),
  verificationCodeTtlMs: Number(process.env.VERIFICATION_CODE_TTL_MS ?? 10 * 60 * 1000),
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads/evidence',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024),
  providers: {
    email: process.env.EMAIL_PROVIDER ?? 'log',
    sms: process.env.SMS_PROVIDER ?? 'log',
    whatsapp: process.env.WHATSAPP_PROVIDER ?? 'whatsapp-web',
    kyc: process.env.KYC_PROVIDER ?? 'mock',
    fileStorage: process.env.FILE_STORAGE_PROVIDER ?? 'local',
  },
  keys: {
    email: process.env.EMAIL_API_KEY ?? '',
    sms: process.env.SMS_API_KEY ?? '',
    whatsapp: process.env.AHUB_WHATSAPP_SERVICE_SECRET ?? process.env.WHATSAPP_SERVICE_SECRET ?? '',
    kyc: process.env.KYC_API_KEY ?? '',
    fileStorage: process.env.FILE_STORAGE_KEY ?? '',
  },
  jobs: {
    enabled: process.env.ENABLE_JOBS !== 'false',
    internalToken: process.env.JOB_INTERNAL_TOKEN ?? 'development-job-token',
  },
}

export function assertProductionSecrets(): void {
  if (!config.isProd) return
  const weak = ['development-only-access-secret', 'development-only-refresh-secret']
  if (weak.includes(config.accessSecret) || weak.includes(config.refreshSecret)) {
    throw new Error('Refusing to start: JWT secrets are still set to development defaults.')
  }
}
