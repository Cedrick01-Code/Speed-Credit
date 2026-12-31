import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useLocation } from "react-router"
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  KeyRound,
  LockOpen,
  Monitor,
  ShieldAlert,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Smartphone,
} from "lucide-react"
import { API_BASE_URL, ApiError, api, downloadFile, signOutEverywhere } from "../../services/api"
import { useAction, useApiData } from "../../hooks/useApi"
import { formatShortDate } from "../../utils/format"
import { MapPin } from "lucide-react"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import StatCard from "../../components/ui/StatCard"
import type { UserRole, UserStatus } from "../../types"

/* ------------------------------------------------------------------ types */

type Overview = {
  usersByStatus: Partial<Record<UserStatus, number>>
  activeSessions: number
  eventsLast24h: number
  pendingPasswordRequests: number
  failedLogins24h: number
  lockedAccounts: number
  criticalAuditEvents24h: number
}

type SecurityUser = {
  id: string
  fullName: string | null
  email: string | null
  phone: string | null
  role: UserRole
  status: UserStatus
  createdAt: string
  lastLoginAt: string | null
  firstLoginAt: string | null
  suspendedAt: string | null
  suspensionReason: string | null
  failedLoginCount: number
  lockedUntil: string | null
  mfaEnabled: boolean
  district: string | null
  sector: string | null
  lat: number | null
  lng: number | null
  lastLocationVerifiedAt: string | null
}

type SessionRow = {
  id: string
  sessionId: string
  userId: string
  device: string | null
  browser: string | null
  ipAddress: string | null
  country: string | null
  region: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  deviceInfo: string | null
  os: string | null
  isPwaInstalled: boolean
  lastActivity: string
  expiresAt: string
  revokedAt: string | null
  revokeReason: string | null
  createdAt: string
  user: {
    fullName: string | null
    email: string | null
    phone: string | null
    role: UserRole
  } | null
  idleMinutes: number
  idleLimitMinutes: number
  wouldExpireAt: string
}

type EventRow = {
  id: string
  eventType: string
  severity: string
  ipAddress: string | null
  userAgent: string | null
  resource: string | null
  resourceId: string | null
  metadata: Record<string, unknown> | null
  resolvedAt: string | null
  createdAt: string
  user: { fullName: string | null; email: string | null } | null
}

type AuditRow = {
  id: string
  userId: string | null
  actorId: string | null
  action: string
  actorEmail: string | null
  actorRole: UserRole | null
  category: string
  severity: string
  outcome: string
  entityType: string | null
  entityId: string | null
  ipAddress: string | null
  country: string | null
  region: string | null
  city: string | null
  deviceInfo: string | null
  targetType: string | null
  targetId: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
  user: { fullName: string | null; email: string | null } | null
}

type AuditResponse = { rows: AuditRow[]; total: number; page: number; limit: number }

type SecurityPolicy = {
  id: string
  maxFailedLoginAttempts: number
  lockoutDurationMinutes: number
  sessionTimeoutMinutes: number
  pwaOfflineTokenMaxHours: number
  requireMfaForLoanAdmins: true
  requireMfaForSecurityAdmins: true
  passwordMinLength: number
  passwordRequireSpecialChar: boolean
  passwordExpiryDays: number
  enforceAdminIpAllowlist: boolean
  allowedCountries: string[]
  maxUploadSizeMb: number
  allowedUploadMimeTypes: string[]
  auditLogRetentionDays: number
  updatedAt: string
  updatedBy: string | null
}

type IpRule = {
  id: string
  ipOrCidr: string
  type: "ALLOW" | "BLOCK"
  appliesTo: UserRole[]
  reason: string
  expiresAt: string | null
  createdAt: string
}

type ProviderStatus = Record<string, { provider: string; configured: boolean }>

type PasswordRequest = {
  id: string
  userId: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  reason: string | null
  createdAt: string
  resolvedAt: string | null
  user: { fullName: string | null; email: string | null; role: UserRole } | null
}

type CreatedAdmin = {
  admin: {
    id: string
    email: string | null
    fullName: string | null
    role: UserRole
    status: UserStatus
  }
  temporaryPassword: string
}

type ToastPush = (message: string, type?: ToastType) => void

/* ------------------------------------------------------------- presentation */

const statusClass: Record<UserStatus, string> = {
  ACTIVE: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  PENDING: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  SUSPENDED: "bg-red-500/15 text-red-400 border-red-500/30",
  LOCKED: "bg-red-700/20 text-red-400 border-red-700/40",
}

const severityClass: Record<string, string> = {
  LOW: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  MEDIUM: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  HIGH: "bg-red-500/15 text-red-400 border-red-500/30",
  CRITICAL: "bg-red-700/20 text-red-300 border-red-700/40",
}

function Pill({
  className,
  children,
}: {
  className: string
  children: ReactNode
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${className}`}
    >
      {children}
    </span>
  )
}

function StatusPill({ status }: { status: UserStatus }) {
  return (
    <Pill className={statusClass[status] ?? statusClass.PENDING}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {status}
    </Pill>
  )
}

function SeverityPill({ severity }: { severity: string }) {
  return (
    <Pill
      className={
        severityClass[severity] ??
        "bg-slate-500/15 text-slate-400 border-slate-500/30"
      }
    >
      {severity}
    </Pill>
  )
}

function Panel({
  title,
  sub,
  actions,
  children,
}: {
  title?: string
  sub?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-[#1e2d45] bg-[#111827] p-6">
      {(title || actions) && (
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && (
              <h3 className="text-lg font-semibold text-white">{title}</h3>
            )}
            {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

function Header({
  eyebrow,
  title,
  sub,
}: {
  eyebrow: string
  title: string
  sub: string
}) {
  return (
    <div>
      <p className="text-sm uppercase tracking-[0.2em] text-red-400">
        {eyebrow}
      </p>
      <h2 className="font-display text-3xl text-white">{title}</h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">{sub}</p>
    </div>
  )
}

function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-red-500/30 border-t-red-500" />
      {label}
    </div>
  )
}

function ErrorState({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="py-10 text-center">
      <AlertTriangle size={22} className="mx-auto mb-3 text-red-400" />
      <p className="text-sm text-slate-300">
        The security API could not complete this.
      </p>
      <p className="mx-auto mt-1 max-w-xl text-xs text-slate-500">{message}</p>
      <button
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#1e2d45] px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-red-500/40 hover:text-red-300"
      >
        <RefreshCw size={12} />
        Retry
      </button>
    </div>
  )
}

function Empty({
  icon: Icon = ShieldCheck,
  text,
}: {
  icon?: typeof Users
  text: string
}) {
  return (
    <div className="py-10 text-center">
      <Icon size={22} className="mx-auto mb-3 text-slate-600" />
      <p className="text-sm text-slate-500">{text}</p>
    </div>
  )
}

/** One place for loading / error / empty so every surface states its condition. */
function AsyncBlock<T>({
  data,
  loading,
  error,
  reload,
  emptyText,
  emptyIcon,
  children,
}: {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => void
  emptyText: string
  emptyIcon?: typeof Users
  children: (rows: T) => ReactNode
}) {
  if (error)
    return <ErrorState message={readableError(error)} onRetry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return <Empty icon={emptyIcon} text={emptyText} />
  return <>{children(data)}</>
}

function InlineError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
      <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
      {readableError(message)}
    </p>
  )
}

const buttonClass =
  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
const ghostButton = `${buttonClass} border-[#1e2d45] text-slate-300 hover:border-slate-500 hover:text-white`
const dangerButton = `${buttonClass} border-red-500/30 bg-red-500/10 text-red-300 hover:border-red-500/50`
const safeButton = `${buttonClass} border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:border-emerald-500/50`
const inputClass =
  "w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 transition-colors focus:border-red-500/50 focus:outline-none"
const labelClass =
  "mb-1.5 block text-xs uppercase tracking-wider text-slate-500"

function timestamp(iso: string | null): string {
  if (!iso) return "—"
  const date = new Date(iso)
  return `${date.toLocaleDateString("en-RW", { day: "2-digit", month: "short" })} ${date.toLocaleTimeString(
    "en-RW",
    { hour: "2-digit", minute: "2-digit" },
  )}`
}

/**
 * Turns whatever the fetch layer threw (or the message the hooks stored) into
 * what the operator should actually read — the server's message, or a genuine
 * connection error when the API itself could not be reached.
 */
function readableError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  const message =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : ""
  if (!message) return "The request could not be completed."
  if (/failed to fetch|networkerror|load failed|err_/i.test(message)) {
    return `Cannot reach the Speed Credit API at ${API_BASE_URL}. Check that the backend is running.`
  }
  return message
}

/* ----------------------------------------------------------------- overview */

type LiveLocationRow = {userId:string;lat:number;lng:number;accuracy:number|null;district:string|null;sector:string|null;updatedAt:string;fullName:string|null;email:string|null;phone:string|null;role:UserRole};
function LiveLocationsPanel(){
 const [rows,setRows]=useState<LiveLocationRow[]>([]);
 const [error,setError]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;
  const load=async()=>{try{const data=await api.get<LiveLocationRow[]>("/api/v1/security/locations/live");if(active){setRows(data??[]);setError(null);}}catch(e){if(active)setError(e instanceof Error?e.message:"Could not load live locations.");}finally{if(active)setLoading(false);}};
  void load();const timer=window.setInterval(()=>void load(),15000);
  return()=>{active=false;window.clearInterval(timer);};
 },[]);
 return <Panel title="Live user locations" sub="Opt-in GPS shares only · refreshes every 15 seconds · inactive shares expire automatically">
  {error&&<p className="mb-3 text-xs text-red-300">{error}</p>}
  {loading&&rows.length===0?<Loading label="Loading active location shares…"/>:rows.length===0?<Empty icon={MapPin} text="No users are currently sharing their live location."/>:
   <div className="space-y-3">{rows.map(row=><div key={row.userId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1e2d45] bg-[#0d1626] p-3">
    <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-100">{row.fullName??row.email??row.phone??"User"}</p>
     <p className="mt-0.5 text-[11px] text-slate-400">{row.role} · {row.district??"District unavailable"} / {row.sector??"Sector unavailable"}</p>
     <p className="mt-1 font-mono text-[11px] text-emerald-300">{row.lat.toFixed(6)}, {row.lng.toFixed(6)}{row.accuracy!=null? ` · ±${Math.round(row.accuracy)} m`:""}</p>
     <p className="mt-1 text-[10px] text-slate-500">Updated {timestamp(row.updatedAt)}</p>
    </div>
    <a className={ghostButton} href={`https://www.google.com/maps?q=${row.lat},${row.lng}`} target="_blank" rel="noreferrer">Open map</a>
   </div>)}</div>}
 </Panel>;
}

function OverviewSurface({ push }: { push: ToastPush }) {
  const overview = useApiData<Overview>("/api/v1/security/overview")
  const users = useApiData<SecurityUser[]>("/api/v1/security/users")

  const rows = (users.data ?? []).slice(0, 6)
  const totalAccounts = Object.values(
    overview.data?.usersByStatus ?? {},
  ).reduce((sum, count) => sum + (count ?? 0), 0)

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Security overview"
        title="Threat monitoring"
        sub="Live counts from /api/v1/security/overview. Nothing here is simulated — reload to re-read the server."
      />

      {overview.error && (
        <ErrorState
          message={readableError(overview.error)}
          onRetry={() => void overview.reload()}
        />
      )}

      <LiveLocationsPanel />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active sessions"
          value={overview.data?.activeSessions ?? "—"}
          sub="Not revoked and not expired"
          icon={<Monitor size={16} />}
          accent="indigo"
        />
        <StatCard
          label="Events (24h)"
          value={overview.data?.eventsLast24h ?? "—"}
          sub="Security events recorded"
          icon={<Activity size={16} />}
          accent="amber"
        />
        <StatCard
          label="Pending password requests"
          value={overview.data?.pendingPasswordRequests ?? "—"}
          sub="Awaiting your approval"
          icon={<KeyRound size={16} />}
          accent={overview.data?.pendingPasswordRequests ? "red" : "slate"}
        />
        <StatCard
          label="Accounts"
          value={totalAccounts || "—"}
          sub="All roles"
          icon={<Users size={16} />}
        />
        <StatCard label="Failed logins (24h)" value={overview.data?.failedLogins24h ?? "—"} sub="Authentication and code failures" icon={<AlertTriangle size={16} />} accent="red" />
        <StatCard label="Locked accounts" value={overview.data?.lockedAccounts ?? "—"} sub="Current account lockouts" icon={<Ban size={16} />} accent="amber" />
        <StatCard label="Critical audit events" value={overview.data?.criticalAuditEvents24h ?? "—"} sub="Last 24 hours" icon={<ScrollText size={16} />} accent="red" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Accounts by status" sub="groupBy(status)">
          <AsyncBlock
            data={overview.data}
            loading={overview.loading}
            error={overview.error}
            reload={() => void overview.reload()}
            emptyText="No accounts registered yet."
          >
            {(stats) => {
              const entries = Object.entries(
                stats.usersByStatus,
              ) as [UserStatus, number][]
              if (entries.length === 0)
                return <Empty text="No accounts registered yet." />
              return (
                <ul className="space-y-2.5">
                  {entries.map(([status, count]) => (
                    <li
                      key={status}
                      className="flex items-center justify-between gap-4"
                    >
                      <StatusPill status={status} />
                      <span className="font-mono text-lg text-slate-100">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            }}
          </AsyncBlock>
        </Panel>

        <div className="lg:col-span-2">
          <Panel
            title="Newest accounts"
            sub="GET /api/v1/security/users"
            actions={
              <button
                onClick={() => void users.reload()}
                className={ghostButton}
              >
                <RefreshCw size={12} />
                Reload
              </button>
            }
          >
            <AsyncBlock
              data={users.data}
              loading={users.loading}
              error={users.error}
              reload={() => void users.reload()}
              emptyText="No accounts registered yet."
              emptyIcon={Users}
            >
              {(all) =>
                all.length === 0 ? (
                  <Empty icon={Users} text="No accounts registered yet." />
                ) : (
                  <ul className="divide-y divide-[#1e2d45]">
                    {rows.map((user) => (
                      <li
                        key={user.id}
                        className="flex items-center justify-between gap-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-slate-100">
                            {user.fullName ?? "Unnamed"}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {user.email ?? user.phone ?? "no contact"} · joined{" "}
                            {formatShortDate(user.createdAt)}
                          </p>
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-2">
                          <Pill className="border-[#1e2d45] bg-[#0d1626] text-slate-400">
                            {user.role}
                          </Pill>
                          <StatusPill status={user.status} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              }
            </AsyncBlock>
            <p className="mt-4 text-xs text-slate-600">
              Showing {rows.length} of {(users.data ?? []).length} accounts. Use
              the Accounts tab for the full register and its controls.
            </p>
          </Panel>
        </div>
      </div>

      <Panel
        title="What needs attention"
        sub="Derived from the counts above"
        actions={
          <button
            onClick={() => {
              void overview.reload()
              void users.reload()
              push("Re-read the overview and the account register.", "info")
            }}
            className={ghostButton}
          >
            <RefreshCw size={12} />
            Refresh now
          </button>
        }
      >
        <ul className="space-y-2 text-sm text-slate-400">
          <li className="flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 text-red-400" />
            {overview.data?.pendingPasswordRequests
              ? `${overview.data.pendingPasswordRequests} loan-admin password change request(s) are waiting under Loan admins.`
              : "No password change requests are pending."}
          </li>
          <li className="flex items-start gap-2">
            <Clock size={14} className="mt-0.5 text-slate-500" />
            {overview.data?.activeSessions
              ? `${overview.data.activeSessions} session(s) are currently live; each is dropped when it hits the server's idle limit (see the Sessions tab).`
              : "No live sessions right now."}
          </li>
          {overview.data?.usersByStatus.SUSPENDED ? (
            <li className="flex items-start gap-2">
              <Ban size={14} className="mt-0.5 text-amber-400" />
              {overview.data.usersByStatus.SUSPENDED} account(s) are suspended —
              the Accounts tab shows each reason.
            </li>
          ) : null}
        </ul>
      </Panel>
    </div>
  )
}

/* -------------------------------------------------------------------- users */

type RowMode = "suspend" | "delete" | "sessions" | null

function UserSessions({ userId, push }: { userId: string; push: ToastPush }) {
  const sessions = useApiData<SessionRow[]>(
    "/api/v1/security/sessions",
    { userId },
    [userId],
  )
  const revoke = useAction<{ sessionId: string }, { revoked: boolean }>(
    ({ sessionId }) =>
      api.post(`/api/v1/security/sessions/${sessionId}/revoke`),
    () => {
      push("Session revoked.", "success")
      void sessions.reload()
    },
  )

  return (
    <div className="mt-3 rounded-xl border border-[#1e2d45] bg-[#0d1626] p-4">
      <p className="mb-2 text-xs uppercase tracking-wider text-slate-500">
        Live sessions
      </p>
      <AsyncBlock
        data={sessions.data}
        loading={sessions.loading}
        error={sessions.error}
        reload={() => void sessions.reload()}
        emptyText="This account has no recorded sessions."
        emptyIcon={Monitor}
      >
        {(all) =>
          all.length === 0 ? (
            <Empty
              icon={Monitor}
              text="This account has no recorded sessions."
            />
          ) : (
            <ul className="divide-y divide-[#1e2d45]">
              {all.slice(0, 8).map((session) => (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-4 py-2.5"
                >
                  <div className="min-w-0 text-xs">
                    <p className="truncate font-mono text-slate-300">
                      {session.sessionId}
                    </p>
                    <p className="truncate text-slate-500">
                      {session.ipAddress ?? "no ip"} · {[session.city, session.country].filter(Boolean).join(", ") || "location unavailable"} · active{" "}
                      {timestamp(session.lastActivity)}
                      {session.revokedAt
                        ? ` · revoked ${timestamp(session.revokedAt)} (${session.revokeReason ?? "—"})`
                        : ` · idle ${session.idleMinutes}/${session.idleLimitMinutes} min`}
                    </p>
                  </div>
                  {session.revokedAt ? (
                    <Pill className="border-[#1e2d45] bg-[#111827] text-slate-500">
                      revoked
                    </Pill>
                  ) : (
                    <button
                      onClick={() =>
                        void revoke.execute({ sessionId: session.sessionId })
                      }
                      disabled={revoke.pending}
                      className={dangerButton}
                    >
                      <Ban size={12} />
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </AsyncBlock>
      <InlineError message={revoke.error} />
    </div>
  )
}

function UsersSurface({ push }: { push: ToastPush }) {
  const [role, setRole] = useState<UserRole | "ALL">("ALL")
  const [open, setOpen] = useState<{ id: string; mode: RowMode }>({
    id: "",
    mode: null,
  })
  const [reason, setReason] = useState("")

  const users = useApiData<SecurityUser[]>(
    "/api/v1/security/users",
    role === "ALL" ? undefined : { role },
    [role],
  )

  const suspend = useAction<{ id: string; reason: string }, {
    sessionsRevoked: number;
  }>(
    ({ id, reason }) =>
      api.post(`/api/v1/security/users/${id}/suspend`, { reason }),
    (result) => {
      push(
        `Suspended. ${result.sessionsRevoked} session(s) revoked.`,
        "success",
      )
      setReason("")
      setOpen({ id: "", mode: null })
      void users.reload()
    },
  )

  const reactivate = useAction<{ id: string }, { status: UserStatus }>(
    ({ id }) => api.post(`/api/v1/security/users/${id}/reactivate`),
    (result) => {
      push(`Reactivated with status ${result.status}.`, "success")
      void users.reload()
    },
  )

  const remove = useAction<{ id: string; reason: string }, { deleted: boolean }>(
    ({ id, reason }) => api.del(`/api/v1/security/users/${id}`, { reason }),
    () => {
      push("Account deleted. Ledger rows were preserved.", "success")
      setReason("")
      setOpen({ id: "", mode: null })
      void users.reload()
    },
  )

  const busy = suspend.pending || remove.pending || reactivate.pending
  const actionError = suspend.error ?? remove.error ?? reactivate.error

  const closeRow = () => {
    setOpen({ id: "", mode: null })
    setReason("")
  }

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Accounts"
        title="User register"
        sub="Suspend, reactivate or delete accounts and revoke their live sessions. Every action is written to the audit trail."
      />

      <div className="flex flex-wrap items-center gap-2">
        {(["ALL", "CLIENT", "LOAN_ADMIN", "SECURITY_ADMIN"] as const).map(
          (option) => (
            <button
              key={option}
              onClick={() => setRole(option)}
              className={`${buttonClass} ${
                role === option
                  ? "border-red-500/40 bg-red-500/10 text-red-300"
                  : "border-[#1e2d45] text-slate-400 hover:text-slate-200"
              }`}
            >
              {option === "ALL"
                ? "All roles"
                : option.replace("_", " ").toLowerCase()}
            </button>
          ),
        )}
        <button
          onClick={() => void users.reload()}
          className={`${ghostButton} ml-auto`}
        >
          <RefreshCw size={12} />
          Reload
        </button>
      </div>

      <InlineError message={actionError} />

      <Panel
        title={`Accounts${role === "ALL" ? "" : ` · ${role}`}`}
        sub="GET /api/v1/security/users"
      >
        <AsyncBlock
          data={users.data}
          loading={users.loading}
          error={users.error}
          reload={() => void users.reload()}
          emptyText="No accounts for this filter."
          emptyIcon={Users}
        >
          {(all) =>
            all.length === 0 ? (
              <Empty icon={Users} text="No accounts for this filter." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#1e2d45]">
                      {[
                        "Account",
                        "Role",
                        "Status",
                        "Last sign-in",
                        "Failed logins",
                        "MFA",
                        "Actions",
                      ].map((h) => (
                        <th
                          key={h}
                          className="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  {/* Each account is its own <tbody> so the detail row stays in the table. */}
                  {all.map((user) => {
                    const isOpen = open.id === user.id
                    return (
                      <FragmentRow key={user.id}>
                        <tr className="border-b border-[#1e2d45] transition-colors last:border-0 hover:bg-white/[0.02]">
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-slate-100">
                              {user.fullName ?? "Unnamed"}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {user.email ?? "—"} · {user.phone ?? "—"}
                            </p>
                            <p className="mt-1 text-[11px] text-emerald-300/80">
                              GPS: {user.district || "District unavailable"} / {user.sector || "Sector unavailable"}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {user.lat != null && user.lng != null ? `${user.lat.toFixed(6)}, ${user.lng.toFixed(6)}` : "No GPS location recorded"}
                              {user.lastLocationVerifiedAt ? ` · Verified ${timestamp(user.lastLocationVerifiedAt)}` : ""}
                            </p>
                            {user.lat != null && user.lng != null && (
                              <a href={`https://www.google.com/maps?q=${user.lat},${user.lng}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[11px] text-emerald-400 hover:text-emerald-300">
                                View latest location on map ↗
                              </a>
                            )}
                            {user.status === "SUSPENDED" &&
                              user.suspensionReason && (
                                <p className="mt-1 max-w-xs text-[11px] text-red-400/80">
                                  {user.suspensionReason}
                                </p>
                              )}
                            {user.lockedUntil && (
                              <p className="mt-1 text-[11px] text-amber-400/80">
                                Locked until {timestamp(user.lockedUntil)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <Pill className="border-[#1e2d45] bg-[#0d1626] text-slate-400">
                              {user.role}
                            </Pill>
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusPill status={user.status} />
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">
                            {user.lastLoginAt
                              ? timestamp(user.lastLoginAt)
                              : "never"}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-400">
                            {user.failedLoginCount}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-400">
                            {user.mfaEnabled ? (
                              <Pill className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                                on
                              </Pill>
                            ) : (
                              <span className="text-slate-600">off</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap gap-1.5">
                              {user.status !== "SUSPENDED" ? (
                                <button
                                  onClick={() => {
                                    setOpen({
                                      id: user.id,
                                      mode:
                                        isOpen && open.mode === "suspend"
                                          ? null
                                          : "suspend",
                                    })
                                    setReason("")
                                  }}
                                  disabled={busy}
                                  className={dangerButton}
                                >
                                  <Ban size={12} />
                                  Suspend
                                </button>
                              ) : (
                                <button
                                  onClick={() =>
                                    void reactivate.execute({ id: user.id })
                                  }
                                  disabled={busy}
                                  className={safeButton}
                                >
                                  <LockOpen size={12} />
                                  Reactivate
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setOpen({
                                    id: user.id,
                                    mode:
                                      isOpen && open.mode === "sessions"
                                        ? null
                                        : "sessions",
                                  })
                                  setReason("")
                                }}
                                className={ghostButton}
                              >
                                <Monitor size={12} />
                                Sessions
                              </button>
                              <button
                                onClick={async () => {
                                  const why = window.prompt("Reason for requiring a password reset?")?.trim()
                                  if (!why) return
                                  try {
                                    const result = await api.post<{ sessionsRevoked: number }>(`/api/v1/security/users/${user.id}/force-password-reset`, { reason: why })
                                    push(`Password reset required; ${result.sessionsRevoked} session(s) revoked.`, "success")
                                  } catch (error) { push(error instanceof Error ? error.message : "Could not require a password reset.", "error") }
                                }}
                                className={ghostButton}
                              >
                                <KeyRound size={12} />
                                Require reset
                              </button>
                              <button
                                onClick={() => {
                                  setOpen({
                                    id: user.id,
                                    mode:
                                      isOpen && open.mode === "delete"
                                        ? null
                                        : "delete",
                                  })
                                  setReason("")
                                }}
                                disabled={busy}
                                className={ghostButton}
                              >
                                <Trash2 size={12} />
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isOpen &&
                          open.mode !== null &&
                          open.mode !== "sessions" && (
                            <tr className="border-b border-[#1e2d45] bg-[#0d1626]">
                              <td colSpan={7} className="px-4 py-4">
                                <div className="max-w-xl">
                                  <label className={labelClass}>
                                    {open.mode === "suspend"
                                      ? "Reason for suspension (required, sent to the account holder)"
                                      : "Reason for deletion (required)"}
                                  </label>
                                  <textarea
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    rows={2}
                                    placeholder={
                                      open.mode === "suspend"
                                        ? "e.g. Repeated failed identity checks."
                                        : "e.g. Duplicate test account created in error."
                                    }
                                    className={`${inputClass} resize-none`}
                                  />
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button
                                      onClick={() =>
                                        open.mode === "suspend"
                                          ? void suspend.execute({
                                              id: user.id,
                                              reason: reason.trim(),
                                            })
                                          : void remove.execute({
                                              id: user.id,
                                              reason: reason.trim(),
                                            })
                                      }
                                      disabled={
                                        busy || reason.trim().length < 3
                                      }
                                      className={
                                        open.mode === "delete"
                                          ? dangerButton
                                          : safeButton
                                      }
                                    >
                                      {open.mode === "suspend" ? (
                                        <>
                                          <Ban size={12} />
                                          Confirm suspension
                                        </>
                                      ) : (
                                        <>
                                          <Trash2 size={12} />
                                          Confirm deletion
                                        </>
                                      )}
                                    </button>
                                    <button
                                      onClick={closeRow}
                                      className={ghostButton}
                                    >
                                      Cancel
                                    </button>
                                    {reason.trim().length > 0 &&
                                      reason.trim().length < 3 && (
                                        <span className="self-center text-[11px] text-amber-400">
                                          A reason of at least 3 characters is
                                          required.
                                        </span>
                                      )}
                                  </div>
                                  {open.mode === "delete" && (
                                    <p className="mt-2 text-[11px] text-slate-500">
                                      Deletion is refused with 409 while the
                                      borrower still has loans — suspend the
                                      account instead.
                                    </p>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        {isOpen && open.mode === "sessions" && (
                          <tr className="border-b border-[#1e2d45] bg-[#0d1626]">
                            <td colSpan={7} className="px-4 py-4">
                              <UserSessions userId={user.id} push={push} />
                            </td>
                          </tr>
                        )}
                      </FragmentRow>
                    )
                  })}
                </table>
              </div>
            )
          }
        </AsyncBlock>
      </Panel>
    </div>
  )
}

/** <tbody> keeps the expandable detail row inside the same table section. */
function FragmentRow({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

/* -------------------------------------------------------------- loan admins */

function LoanAdminsSurface({ push }: { push: ToastPush }) {
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "", role: "LOAN_ADMIN" as "LOAN_ADMIN" | "SECURITY_ADMIN" })
  const [created, setCreated] = useState<{
    admin: CreatedAdmin["admin"]
    temporaryPassword: string
  } | null>(null)
  const [approval, setApproval] = useState<{
    id: string
    mode: "approve" | "reject"
    value: string
  } | null>(null)

  const admins = useApiData<SecurityUser[]>("/api/v1/security/users", { role: "LOAN_ADMIN,SECURITY_ADMIN" })
  const requests = useApiData<PasswordRequest[]>(
    "/api/v1/security/password-requests",
  )

  const create = useAction<{
    fullName: string
    email: string
    phone?: string
    password?: string
    role: "LOAN_ADMIN" | "SECURITY_ADMIN"
  }, CreatedAdmin>(
    (body) => api.post("/api/v1/security/admins", body),
    (result) => {
      // The temporary password only ever lives in this component's state.
      setCreated({
        admin: result.admin,
        temporaryPassword: result.temporaryPassword,
      })
      setForm((current) => ({ ...current, password: "" }))
      push("Admin account created. Copy its initial password now.", "warning")
      void admins.reload()
    },
  )

  const approve = useAction<{ id: string; newPassword: string }, {
    approved: boolean;
  }>(
    ({ id, newPassword }) =>
      api.post(`/api/v1/security/password-requests/${id}/approve`, {
        newPassword,
      }),
    () => {
      push(
        "Password change approved. That account's other sessions were signed out.",
        "success",
      )
      setApproval(null)
      void requests.reload()
    },
  )

  const reject = useAction<{ id: string; reason: string }, PasswordRequest>(
    ({ id, reason }) =>
      api.post(`/api/v1/security/password-requests/${id}/reject`, { reason }),
    () => {
      push("Password change rejected.", "info")
      setApproval(null)
      void requests.reload()
    },
  )

  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault()
    const fullName = form.fullName.trim()
    const email = form.email.trim()
    const phone = form.phone.trim()
    if (fullName.length < 2 || !email.includes("@")) {
      push("Full name and a valid email are required.", "error")
      return
    }
    void create.execute({
      fullName,
      email,
      role: form.role,
      ...(phone ? { phone } : {}),
      ...(form.password ? { password: form.password } : {}),
    })
  }

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Loan admins"
        title="Credential minting & approvals"
        sub="Create an admin with a password you choose, or leave it blank to generate a strong one-time password. The initial password is shown once."
      />

      {created && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6">
          <div className="mb-4 flex items-start gap-3">
            <KeyRound size={18} className="mt-0.5 text-amber-300" />
            <div>
              <h3 className="text-sm font-semibold text-amber-200">
                Initial password for {created.admin.fullName}
              </h3>
              <p className="mt-1 text-xs text-amber-200/80">
                {created.admin.email} · MFA is enabled on this account, so it
                will be delivered a code at sign-in.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <code className="rounded-lg border border-amber-500/30 bg-[#0d1626] px-4 py-2 font-mono text-lg text-amber-200">
              {created.temporaryPassword}
            </code>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(created.temporaryPassword)
                  push("Copied to the clipboard.", "info")
                } catch {
                  push(
                    "The browser blocked the copy — read the password out loud and write it down.",
                    "warning",
                  )
                }
              }}
              className={ghostButton}
            >
              Copy
            </button>
            <button
              onClick={() => {
                setCreated(null)
                push("Dismissed. The password cannot be shown again.", "info")
              }}
              className={dangerButton}
            >
              Dismiss
            </button>
          </div>
          <p className="mt-3 text-[11px] text-amber-200/70">
            This value is never stored by the app or returned by any other
            endpoint. Once dismissed it is gone.
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Create an admin account"
          sub="POST /api/v1/security/admins"
        >
          <form onSubmit={submitCreate} className="space-y-4">
            <div>
              <label className={labelClass}>Admin role</label>
              <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as "LOAN_ADMIN" | "SECURITY_ADMIN" }))} className={inputClass}>
                <option value="LOAN_ADMIN">Loan admin</option>
                <option value="SECURITY_ADMIN">Security admin</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Full name</label>
              <input
                value={form.fullName}
                onChange={(e) =>
                  setForm((f) => ({ ...f, fullName: e.target.value }))
                }
                placeholder="Aline Uwase"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
                placeholder="aline@speedcredit.rw"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Phone (optional)</label>
              <input
                value={form.phone}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone: e.target.value }))
                }
                placeholder="+250788000000"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Set password (optional)</label>
              <input
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Leave blank to generate one"
                className={inputClass}
              />
              <p className="mt-1 text-[11px] text-slate-500">Must follow the current security password policy.</p>
            </div>
            <button
              type="submit"
              disabled={create.pending}
              className={safeButton}
            >
              {create.pending ? (
                <RefreshCw size={12} className="animate-spin" />
              ) : (
                <UserPlus size={12} />
              )}
              Create admin account
            </button>
            <InlineError message={create.error} />
            <p className="text-[11px] text-slate-500">
              A clash with an existing email or phone comes back as 409 from the
              server.
            </p>
          </form>
        </Panel>

        <div className="lg:col-span-2">
          <Panel
            title="Loan admin accounts"
            sub="GET /api/v1/security/users?role=LOAN_ADMIN"
            actions={
              <button
                onClick={() => void admins.reload()}
                className={ghostButton}
              >
                <RefreshCw size={12} />
                Reload
              </button>
            }
          >
            <AsyncBlock
              data={admins.data}
              loading={admins.loading}
              error={admins.error}
              reload={() => void admins.reload()}
              emptyText="No loan admins have been created yet."
              emptyIcon={Users}
            >
              {(all) =>
                all.length === 0 ? (
                  <Empty
                    icon={Users}
                    text="No loan admins have been created yet."
                  />
                ) : (
                  <ul className="divide-y divide-[#1e2d45]">
                    {all.map((admin) => (
                      <li
                        key={admin.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-slate-100">
                            {admin.fullName ?? "Unnamed"}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {admin.email ?? "—"} · created{" "}
                            {formatShortDate(admin.createdAt)} · last sign-in{" "}
                            {admin.lastLoginAt
                              ? timestamp(admin.lastLoginAt)
                              : "never"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Pill
                            className={
                              admin.mfaEnabled
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                                : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                            }
                          >
                            MFA {admin.mfaEnabled ? "on" : "off"}
                          </Pill>
                          <StatusPill status={admin.status} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              }
            </AsyncBlock>
          </Panel>
        </div>
      </div>

      <Panel
        title="Password change requests"
        sub="Loan admins cannot change their own password; approval unblocks the change and the admin re-supplies it themselves."
        actions={
          <button
            onClick={() => void requests.reload()}
            className={ghostButton}
          >
            <RefreshCw size={12} />
            Reload
          </button>
        }
      >
        <InlineError message={approve.error ?? reject.error} />
        <AsyncBlock
          data={requests.data}
          loading={requests.loading}
          error={requests.error}
          reload={() => void requests.reload()}
          emptyText="No password change requests have been filed."
          emptyIcon={KeyRound}
        >
          {(all) =>
            all.length === 0 ? (
              <Empty
                icon={KeyRound}
                text="No password change requests have been filed."
              />
            ) : (
              <ul className="divide-y divide-[#1e2d45]">
                {all.map((request) => {
                  return (
                    <li key={request.id} className="py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm text-slate-100">
                            {request.user?.fullName ?? "Unknown account"}{" "}
                            <span className="font-mono text-[11px] text-slate-500">
                              {request.user?.email ?? ""}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">
                            {request.status === "PENDING"
                              ? `Requested ${timestamp(request.createdAt)}`
                              : `${request.status} ${timestamp(request.resolvedAt)}`}
                            {request.reason ? ` · ${request.reason}` : ""}
                          </p>
                        </div>
                        <Pill
                          className={
                            request.status === "PENDING"
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                              : request.status === "APPROVED"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                                : "border-red-500/30 bg-red-500/10 text-red-400"
                          }
                        >
                          {request.status}
                        </Pill>
                      </div>

                      {request.status === "PENDING" && (
                        <div className="mt-3">
                          {approval?.id !== request.id ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                onClick={() =>
                                  setApproval({
                                    id: request.id,
                                    mode: "approve",
                                    value: "",
                                  })
                                }
                                className={safeButton}
                              >
                                <CheckCircle2 size={12} />
                                Approve
                              </button>
                              <button
                                onClick={() =>
                                  setApproval({
                                    id: request.id,
                                    mode: "reject",
                                    value: "",
                                  })
                                }
                                className={dangerButton}
                              >
                                <Ban size={12} />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <div className="w-full max-w-md space-y-3">
                              <div>
                                <label className={labelClass}>
                                  {approval.mode === "approve"
                                    ? "The admin's new password, supplied by them (min 8 characters)"
                                    : "Reason for rejecting (min 3 characters)"}
                                </label>
                                <input
                                  type={
                                    approval.mode === "approve"
                                      ? "password"
                                      : "text"
                                  }
                                  value={approval.value}
                                  onChange={(e) =>
                                    setApproval((a) =>
                                      a ? { ...a, value: e.target.value } : a,
                                    )
                                  }
                                  placeholder={
                                    approval.mode === "approve"
                                      ? "••••••••"
                                      : "Identity could not be confirmed."
                                  }
                                  className={inputClass}
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  onClick={() =>
                                    approval.mode === "approve"
                                      ? void approve.execute({
                                          id: request.id,
                                          newPassword: approval.value,
                                        })
                                      : void reject.execute({
                                          id: request.id,
                                          reason: approval.value.trim(),
                                        })
                                  }
                                  disabled={
                                    approve.pending ||
                                    reject.pending ||
                                    (approval.mode === "approve"
                                      ? approval.value.length < 8
                                      : approval.value.trim().length < 3)
                                  }
                                  className={
                                    approval.mode === "approve"
                                      ? safeButton
                                      : dangerButton
                                  }
                                >
                                  {approval.mode === "approve"
                                    ? "Confirm approval"
                                    : "Confirm rejection"}
                                </button>
                                <button
                                  onClick={() => setApproval(null)}
                                  className={ghostButton}
                                >
                                  Cancel
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-500">
                                {approval.mode === "approve"
                                  ? "Approving sets the password and signs out every other session of that admin."
                                  : "The reason is delivered to the admin as a notification."}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )
          }
        </AsyncBlock>
      </Panel>
    </div>
  )
}

/* ----------------------------------------------------------------- sessions */

function SessionsSurface({ push }: { push: ToastPush }) {
  const [hideRevoked, setHideRevoked] = useState(true)
  const sessions = useApiData<SessionRow[]>("/api/v1/security/sessions")
  const revoke = useAction<{ sessionId: string }, { revoked: boolean }>(
    ({ sessionId }) =>
      api.post(`/api/v1/security/sessions/${sessionId}/revoke`),
    () => {
      push("Session revoked.", "success")
      void sessions.reload()
    },
  )

  const visible = (sessions.data ?? []).filter((s) =>
    hideRevoked ? !s.revokedAt : true,
  )
  const now = Date.now()

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Sessions"
        title="Active sign-in sessions"
        sub="Idle time is measured against the server's 5-minute limit; wouldExpireAt is when the API will drop the session."
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setHideRevoked((v) => !v)}
          className={`${buttonClass} ${
            hideRevoked
              ? "border-red-500/40 bg-red-500/10 text-red-300"
              : "border-[#1e2d45] text-slate-400"
          }`}
        >
          {hideRevoked ? "Showing live sessions" : "Showing all sessions"}
        </button>
        <button
          onClick={() => void sessions.reload()}
          className={`${ghostButton} ml-auto`}
        >
          <RefreshCw size={12} />
          Reload
        </button>
      </div>

      <InlineError message={revoke.error} />

      <Panel title="Sessions" sub="GET /api/v1/security/sessions">
        <AsyncBlock
          data={sessions.data}
          loading={sessions.loading}
          error={sessions.error}
          reload={() => void sessions.reload()}
          emptyText="No sessions recorded yet."
          emptyIcon={Monitor}
        >
          {(all) =>
            all.length === 0 ? (
              <Empty icon={Monitor} text="No sessions recorded yet." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#1e2d45]">
                      {[
                        "Account",
                        "Device / browser",
                        "IP",
                        "Last activity",
                        "Idle",
                        "Would expire",
                        "Status",
                      ].map((h) => (
                        <th
                          key={h}
                          className="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((session) => {
                      const expired =
                        new Date(session.expiresAt).getTime() < now
                      return (
                        <tr
                          key={session.id}
                          className="border-b border-[#1e2d45] transition-colors last:border-0 hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-3.5">
                            <p className="text-slate-100">
                              {session.user?.fullName ?? "Unnamed"}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {session.user?.email ??
                                session.user?.phone ??
                                "—"}{" "}
                              · {session.user?.role ?? "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-400">
                            <p>
                              {session.deviceInfo ?? session.browser ?? session.device ?? "unknown"}{session.isPwaInstalled ? " · installed PWA" : ""}
                            </p>
                            <p className="font-mono text-[11px] text-slate-600">
                              {session.sessionId.slice(0, 12)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-400">
                            <p>{session.ipAddress ?? "—"}</p>
                            <p className="mt-1 text-[10px] text-slate-500">{[session.city, session.region, session.country].filter(Boolean).join(", ") || "Location unavailable"}</p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">
                            {timestamp(session.lastActivity)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`font-mono text-xs ${
                                session.idleMinutes >=
                                session.idleLimitMinutes * 0.8
                                  ? "text-red-400"
                                  : "text-slate-300"
                              }`}
                            >
                              {session.idleMinutes}
                              <span className="text-slate-600">
                                {" "}
                                / {session.idleLimitMinutes} min
                              </span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">
                            {timestamp(session.wouldExpireAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              {session.revokedAt ? (
                                <Pill className="border-slate-500/30 bg-slate-500/15 text-slate-400">
                                  revoked · {session.revokeReason ?? "—"}
                                </Pill>
                              ) : expired ? (
                                <Pill className="border-amber-500/30 bg-amber-500/10 text-amber-400">
                                  expired
                                </Pill>
                              ) : (
                                <Pill className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                                  live
                                </Pill>
                              )}
                              {!session.revokedAt && (
                                <button
                                  onClick={() =>
                                    void revoke.execute({
                                      sessionId: session.sessionId,
                                    })
                                  }
                                  disabled={revoke.pending}
                                  className={dangerButton}
                                >
                                  <Ban size={12} />
                                  Revoke
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {visible.length === 0 && (
                  <Empty
                    icon={Monitor}
                    text="No live sessions. Enable “show all sessions” to see history."
                  />
                )}
              </div>
            )
          }
        </AsyncBlock>
      </Panel>
    </div>
  )
}

/* ------------------------------------------------------------------- events */

function EventsSurface() {
  const [severity, setSeverity] = useState<string>("")
  const events = useApiData<EventRow[]>(
    "/api/v1/security/events",
    severity ? { severity } : undefined,
    [severity],
  )

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Security events"
        title="Signal stream"
        sub="Failed logins, lockouts, MFA deliveries, token reuse and admin actions, newest first (last 200)."
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600"
          />
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className={`${inputClass} w-48 appearance-none pl-8`}
            aria-label="Filter events by severity"
          >
            <option value="">All severities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="CRITICAL">Critical</option>
          </select>
        </div>
        <button
          onClick={() => void events.reload()}
          className={`${ghostButton} ml-auto`}
        >
          <RefreshCw size={12} />
          Reload
        </button>
      </div>

      <Panel
        title={severity ? `Events · ${severity}` : "Events"}
        sub="GET /api/v1/security/events"
      >
        <AsyncBlock
          data={events.data}
          loading={events.loading}
          error={events.error}
          reload={() => void events.reload()}
          emptyText="No security events recorded for this filter."
          emptyIcon={Activity}
        >
          {(all) =>
            all.length === 0 ? (
              <Empty
                icon={Activity}
                text="No security events recorded for this filter."
              />
            ) : (
              <ul className="divide-y divide-[#1e2d45]">
                {all.map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm text-slate-100">
                        {event.eventType}
                      </p>
                      <p className="text-xs text-slate-500">
                        {event.user?.email ??
                          event.user?.fullName ??
                          "no account"}{" "}
                        · {event.ipAddress ?? "no ip"} ·{" "}
                        {timestamp(event.createdAt)}
                      </p>
                      {(event.resource || event.metadata) && (
                        <p className="mt-1 max-w-2xl truncate font-mono text-[11px] text-slate-600">
                          {event.resource
                            ? `${event.resource}${
                                event.resourceId ? `#${event.resourceId}` : ""
                              } `
                            : ""}
                          {event.metadata ? JSON.stringify(event.metadata) : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-2">
                      {event.resolvedAt && (
                        <Pill className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                          resolved
                        </Pill>
                      )}
                      <SeverityPill severity={event.severity} />
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </AsyncBlock>
      </Panel>
    </div>
  )
}

/* ------------------------------------------------------------ audit logs */

function AlertsSurface({ push }: { push: ToastPush }) {
  const [filters, setFilters] = useState({ action: "", ipAddress: "", country: "", city: "", severity: "", from: "", to: "" })
  const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value))
  const logs = useApiData<AuditResponse>(
    "/api/v1/security/audit-logs",
    query,
  )
  const ipRules = useApiData<IpRule[]>("/api/v1/security/ip-rules")
  const blockIp = useAction<{ ipAddress: string; action: string }, IpRule>(
    ({ ipAddress, action }) => api.post<IpRule>("/api/v1/security/ip-rules", {
      ipOrCidr: ipAddress,
      type: "BLOCK",
      appliesTo: [],
      reason: `Blocked from audit log after ${action}`.slice(0, 300),
    }),
    ({ ipOrCidr }) => {
      push(`Blocked ${ipOrCidr} for all roles.`, "success")
      void ipRules.reload()
    },
  )

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Audit trail"
        title="Security audit trail"
        sub="Append-only records of authentication, security, and sensitive API actions."
      />

      <div className="flex flex-wrap items-center gap-2">
        {(["action", "ipAddress", "country", "city"] as const).map((key) => (
          <input
            key={key}
            value={filters[key]}
            onChange={(e) => setFilters((old) => ({ ...old, [key]: e.target.value }))}
            placeholder={key === "action" ? "Action" : key === "ipAddress" ? "IP address" : key === "country" ? "Country code" : "City"}
            className={`${inputClass} max-w-[170px]`}
          />
        ))}
        <select value={filters.severity} onChange={(e) => setFilters((old) => ({ ...old, severity: e.target.value }))} className={`${inputClass} max-w-[150px]`}>
          <option value="">Any severity</option><option>INFO</option><option>WARNING</option><option>CRITICAL</option>
        </select>
        <input type="date" value={filters.from} onChange={(e) => setFilters((old) => ({ ...old, from: e.target.value }))} className={`${inputClass} max-w-[160px]`} aria-label="From date" />
        <input type="date" value={filters.to} onChange={(e) => setFilters((old) => ({ ...old, to: e.target.value }))} className={`${inputClass} max-w-[160px]`} aria-label="To date" />
        <button onClick={() => void downloadFile("/api/v1/security/audit-logs/export", "security-audit-logs.csv", { query: { ...filters, format: "csv" } })} className={ghostButton}>
          Export CSV
        </button>
        <button
          onClick={() => void logs.reload()}
          className={`${ghostButton} ml-auto`}
        >
          <RefreshCw size={12} />
          Reload
        </button>
      </div>

      <Panel title="Audit log" sub="GET /api/v1/security/audit-logs">
        <AsyncBlock
          data={logs.data}
          loading={logs.loading}
          error={logs.error}
          reload={() => void logs.reload()}
          emptyText="No audit rows match these filters."
          emptyIcon={ScrollText}
        >
          {(all) =>
            all.rows.length === 0 ? (
              <Empty icon={ScrollText} text="No audit rows match these filters." />
            ) : (
              <ul className="divide-y divide-[#1e2d45]">
                {all.rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm text-slate-100">
                        {row.action}
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.actorEmail ?? row.user?.email ??
                          row.user?.fullName ??
                          row.actorId ??
                          "system"}{" "}
                        · {row.actorRole ?? "—"} · {row.category} · {row.outcome} · {row.targetType ?? row.entityType ?? "—"}
                        {(row.targetId ?? row.entityId) ? `#${(row.targetId ?? row.entityId)!.slice(-8)}` : ""} ·{" "}
                        {timestamp(row.createdAt)}
                      </p>
                      <p className="mt-1 break-all text-[11px] text-slate-400">
                        {[row.city, row.region, row.country].filter(Boolean).join(", ") || (row.latitude != null && row.longitude != null ? "GPS coordinates recorded" : "Location unavailable")} · IP {row.ipAddress ?? "unavailable"} · {row.deviceInfo ?? "device unknown"}
                      {row.latitude != null && row.longitude != null && (
                        <span className="mt-1 block font-mono text-[11px] text-emerald-300">GPS {row.latitude.toFixed(6)}, {row.longitude.toFixed(6)} · <a className="underline underline-offset-2" href={`https://www.google.com/maps?q=${row.latitude},${row.longitude}`} target="_blank" rel="noreferrer">Open map</a></span>
                      )}
                      </p>
                      {row.metadata && (
                        <p className="mt-1 max-w-2xl truncate font-mono text-[11px] text-slate-600">
                          {JSON.stringify(row.metadata)}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-2">
                      <SeverityPill severity={row.severity} />
                      {row.ipAddress && ipRules.data?.some((rule) => rule.type === "BLOCK" && rule.ipOrCidr === row.ipAddress) ? (
                        <Pill className="border-red-500/30 bg-red-500/10 text-red-300">IP blocked</Pill>
                      ) : row.ipAddress ? (
                        <button
                          onClick={() => {
                            const confirmed = window.confirm(`Block ${row.ipAddress} for every account role? This can block your own access if you are on that IP.`)
                            if (confirmed) void blockIp.execute({ ipAddress: row.ipAddress!, action: row.action })
                          }}
                          disabled={blockIp.pending || ipRules.loading}
                          className={dangerButton}
                          title={`Block ${row.ipAddress} for all roles`}
                        >
                          <Ban size={12} /> Block IP
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </AsyncBlock>
      </Panel>

      <InlineError message={blockIp.error ?? ipRules.error} />

    </div>
  )
}

function SecurityControlsSurface({ push }: { push: ToastPush }) {
  const policy = useApiData<SecurityPolicy>("/api/v1/security/policy")
  const rules = useApiData<IpRule[]>("/api/v1/security/ip-rules")
  const providerStatus = useApiData<ProviderStatus>("/api/v1/security/providers/status")
  const [ruleDraft, setRuleDraft] = useState({ ipOrCidr: "", type: "BLOCK" as "ALLOW" | "BLOCK", appliesTo: [] as UserRole[], reason: "", expiresAt: "" })

  const savePolicy = useAction<SecurityPolicy, SecurityPolicy>(
    (body) => api.put<SecurityPolicy>("/api/v1/security/policy", body),
    () => {
      push("Security policy saved.", "success")
      void policy.reload()
    },
  )
  const addRule = useAction<Omit<IpRule, "id" | "createdAt">, IpRule>(
    (body) => api.post<IpRule>("/api/v1/security/ip-rules", body),
    () => {
      push("IP rule added.", "success")
      setRuleDraft({ ipOrCidr: "", type: "BLOCK", appliesTo: [], reason: "", expiresAt: "" })
      void rules.reload()
    },
  )
  const deleteRule = useAction<string, { deleted: boolean }>(
    (id) => api.del(`/api/v1/security/ip-rules/${id}`),
    () => {
      push("IP rule removed.", "success")
      void rules.reload()
    },
  )

  const numericFields: Array<[keyof SecurityPolicy, string, number, number]> = [
    ["maxFailedLoginAttempts", "Failed logins before lockout", 3, 20],
    ["lockoutDurationMinutes", "Lockout duration (minutes)", 1, 1440],
    ["sessionTimeoutMinutes", "Idle session timeout (minutes)", 1, 1440],
    ["pwaOfflineTokenMaxHours", "Offline token maximum (hours)", 1, 168],
    ["passwordMinLength", "Minimum password length", 8, 128],
    ["passwordExpiryDays", "Password expiry (days; 0 disables)", 0, 365],
    ["maxUploadSizeMb", "Maximum upload size (MB)", 1, 20],
    ["auditLogRetentionDays", "Audit retention (days)", 30, 3650],
  ]

  return (
    <div className="space-y-6">
      <Header eyebrow="Security controls" title="Policies & IP access" sub="These controls are enforced by the API. Admin MFA remains mandatory." />

      <Panel title="Global security policy" sub="Changes apply to new requests after the short server cache expires.">
        {policy.error ? <ErrorState message={readableError(policy.error)} onRetry={() => void policy.reload()} /> : !policy.data ? (
          <p className="text-sm text-slate-500">Loading policy…</p>
        ) : (
          <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void savePolicy.execute(policy.data!) }}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {numericFields.map(([key, label, min, max]) => (
                <label key={key} className={labelClass}>
                  {label}
                  <input type="number" min={min} max={max} value={Number(policy.data?.[key])}
                    onChange={(event) => policy.data && policy.setData({ ...policy.data, [key]: Number(event.target.value) })}
                    className={`${inputClass} mt-1 normal-case tracking-normal`} />
                </label>
              ))}
              <label className={labelClass}>
                Allowed admin countries (ISO codes; blank allows all)
                <input value={policy.data.allowedCountries.join(", ")} onChange={(event) => policy.setData({ ...policy.data!, allowedCountries: event.target.value.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) })} className={`${inputClass} mt-1 normal-case tracking-normal`} placeholder="RW, KE" />
              </label>
            </div>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={policy.data.passwordRequireSpecialChar} onChange={(event) => policy.setData({ ...policy.data!, passwordRequireSpecialChar: event.target.checked })} />Require a special character</label>
              <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={policy.data.enforceAdminIpAllowlist} onChange={(event) => policy.setData({ ...policy.data!, enforceAdminIpAllowlist: event.target.checked })} />Enforce admin IP allowlist</label>
              <span className="text-xs text-emerald-300">Loan Admin MFA: mandatory · Security Admin MFA: mandatory</span>
            </div>
            <p className="text-[11px] text-slate-500">Uploads accept PDF, JPEG and PNG. MaxMind country, city and coordinates are stored when available; ISP/ASN requires a licensed ISP database.</p>
            <InlineError message={savePolicy.error} />
            <button disabled={savePolicy.pending} className={safeButton}>{savePolicy.pending ? "Saving…" : "Save policy"}</button>
          </form>
        )}
      </Panel>

      <Panel title="IP allowlist & blocklist" sub="Use an address or CIDR range. Empty role selection applies to every role.">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => {
          event.preventDefault()
          void addRule.execute({ ...ruleDraft, expiresAt: ruleDraft.expiresAt ? new Date(ruleDraft.expiresAt).toISOString() : null })
        }}>
          <input required value={ruleDraft.ipOrCidr} onChange={(event) => setRuleDraft({ ...ruleDraft, ipOrCidr: event.target.value })} className={inputClass} placeholder="IP address or CIDR, e.g. 192.0.2.0/24" />
          <select value={ruleDraft.type} onChange={(event) => setRuleDraft({ ...ruleDraft, type: event.target.value as "ALLOW" | "BLOCK" })} className={inputClass}><option value="BLOCK">Block</option><option value="ALLOW">Allow</option></select>
          <input required minLength={3} value={ruleDraft.reason} onChange={(event) => setRuleDraft({ ...ruleDraft, reason: event.target.value })} className={inputClass} placeholder="Reason" />
          <input type="datetime-local" value={ruleDraft.expiresAt} onChange={(event) => setRuleDraft({ ...ruleDraft, expiresAt: event.target.value })} className={inputClass} aria-label="Optional expiration" />
          <div className="flex flex-wrap gap-4 text-xs text-slate-300 md:col-span-2">
            {(["CLIENT", "LOAN_ADMIN", "SECURITY_ADMIN"] as UserRole[]).map((role) => <label key={role} className="flex items-center gap-2"><input type="checkbox" checked={ruleDraft.appliesTo.includes(role)} onChange={(event) => setRuleDraft({ ...ruleDraft, appliesTo: event.target.checked ? [...ruleDraft.appliesTo, role] : ruleDraft.appliesTo.filter((item) => item !== role) })} />{role.replace("_", " ")}</label>)}
            <button disabled={addRule.pending} className={safeButton}>{addRule.pending ? "Adding…" : "Add rule"}</button>
          </div>
        </form>
        <InlineError message={addRule.error ?? deleteRule.error} />
        <div className="mt-5 divide-y divide-[#1e2d45]">
          {(rules.data ?? []).map((rule) => <div key={rule.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
            <div><p className="font-mono text-slate-200">{rule.type} · {rule.ipOrCidr}</p><p className="mt-1 text-slate-500">{rule.reason} · {rule.appliesTo.length ? rule.appliesTo.join(", ") : "all roles"}{rule.expiresAt ? ` · until ${timestamp(rule.expiresAt)}` : ""}</p></div>
            <button onClick={() => void deleteRule.execute(rule.id)} disabled={deleteRule.pending} className={dangerButton}>Remove</button>
          </div>)}
          {rules.data?.length === 0 && <p className="py-4 text-xs text-slate-500">No IP rules configured.</p>}
        </div>
      </Panel>

      <Panel title="Provider status" sub="Raw API keys are never returned by the security API. Rotate secrets through the server environment or deployment secret manager.">
        <AsyncBlock data={providerStatus.data} loading={providerStatus.loading} error={providerStatus.error} reload={() => void providerStatus.reload()} emptyText="No provider status available.">
          {(providers) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(providers).map(([name, status]) => <div key={name} className="rounded-xl border border-[#1e2d45] bg-[#0d1626] p-3"><p className="text-xs uppercase text-slate-500">{name}</p><p className="mt-1 text-sm text-slate-200">{status.provider}</p><p className={`mt-1 text-xs ${status.configured ? "text-emerald-400" : "text-amber-400"}`}>{status.configured ? "Configured" : "Not configured"}</p></div>)}</div>}
        </AsyncBlock>
      </Panel>
    </div>
  )
}

/* --------------------------------------------------------- database backups */

type RestoreResult = {
  importedCounts: Record<string, number>
  sessionsRevoked: number
  codesDiscarded: number
  reauthenticate: boolean
}

function BackupSurface({ push }: { push: ToastPush }) {
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [confirmation, setConfirmation] = useState("")

  const exportBackup = useAction<undefined, void>(
    async () => downloadFile("/api/v1/security/backups/export", "speed-credit-backup.json"),
    () => push("Database backup downloaded. Store the file securely.", "success"),
  )

  const restore = useAction<{ file: File; confirmation: string }, RestoreResult>(
    async ({ file, confirmation: phrase }) => {
      const form = new FormData()
      form.append("backup", file)
      form.append("confirmation", phrase)
      return api.form<RestoreResult>("/api/v1/security/backups/import", form)
    },
    (result) => {
      const restored = Object.values(result.importedCounts).reduce((sum, count) => sum + count, 0)
      push(`Restore complete: ${restored} records restored. Signing out all sessions.`, "warning")
      window.setTimeout(() => {
        signOutEverywhere()
        window.location.assign("/login")
      }, 1200)
    },
  )

  const chooseBackup = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    setBackupFile(null)
    if (!file) return
    if (!file.name.toLowerCase().endsWith(".json")) {
      push("Choose a Speed Credit JSON backup file.", "error")
      event.target.value = ""
      return
    }
    if (file.size > 50 * 1024 * 1024) {
      push("Backup files must be 50 MB or smaller.", "error")
      event.target.value = ""
      return
    }
    setBackupFile(file)
  }

  const submitRestore = (event: React.FormEvent) => {
    event.preventDefault()
    if (!backupFile) return push("Select a backup file first.", "error")
    if (confirmation !== "REPLACE ALL DATA") return push("Type REPLACE ALL DATA exactly to continue.", "error")
    void restore.execute({ file: backupFile, confirmation })
  }

  return (
    <div className="space-y-6">
      <Header
        eyebrow="Security operations"
        title="Database backup & restore"
        sub="Export a protected database snapshot or restore one. Only security admins can access these actions."
      />

      <Panel title="Export backup" sub="GET /api/v1/security/backups/export">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
            Download all application database records as a versioned JSON snapshot. Database backups include password hashes and private client and loan data, so store the downloaded file securely.
          </p>
          <button onClick={() => void exportBackup.execute(undefined)} disabled={exportBackup.pending} className={safeButton}>
            <Download size={14} />
            {exportBackup.pending ? "Preparing…" : "Download backup"}
          </button>
        </div>
        <InlineError message={exportBackup.error} />
      </Panel>

      <Panel title="Restore backup" sub="POST /api/v1/security/backups/import">
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-red-300" />
          <div>
            <p className="font-semibold">Restore replaces the current application database.</p>
            <p className="mt-1 leading-relaxed text-red-100/80">
              Choose a Speed Credit backup from the same schema version. Restored sessions will be revoked and one-time verification codes discarded. Evidence file contents and server environment secrets are not included in the database backup.
            </p>
          </div>
        </div>

        <form onSubmit={submitRestore} className="space-y-4">
          <label className="block text-xs font-medium uppercase tracking-wider text-slate-300">
            Backup file
            <input type="file" accept=".json,application/json" onChange={chooseBackup} className={`${inputClass} mt-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-500/15 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-200`} />
          </label>
          {backupFile && <p className="text-xs text-slate-400">Selected: {backupFile.name} · {(backupFile.size / (1024 * 1024)).toFixed(2)} MB</p>}
          <label className="block max-w-md text-xs font-medium uppercase tracking-wider text-slate-300">
            Type <span className="font-mono text-red-200">REPLACE ALL DATA</span> to confirm
            <input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={`${inputClass} mt-1.5 font-mono normal-case tracking-normal`} placeholder="REPLACE ALL DATA" autoComplete="off" />
          </label>
          <button type="submit" disabled={!backupFile || confirmation !== "REPLACE ALL DATA" || restore.pending} className={dangerButton}>
            <Upload size={13} />
            {restore.pending ? "Validating and restoring…" : "Restore database"}
          </button>
          <InlineError message={restore.error} />
        </form>
      </Panel>
    </div>
  )
}

function WhatsAppLinkSurface() {
  const providers = useApiData<ProviderStatus>("/api/v1/security/providers/status")
  const [session, setSession] = useState<{ state: string; connected: boolean; phoneNumber: string | null; qrRequired: boolean; lastError: string | null } | null>(null)
  const [qr, setQr] = useState<{ qrDataUrl: string; version: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const whatsapp = providers.data?.whatsapp
  const refresh = async () => {
    try {
      const next = await api.get<typeof session>("/api/v1/security/whatsapp/session")
      setSession(next)
      if (next?.state === "DISCONNECTED" || next?.state === "AUTH_FAILURE") setQr(null)
      else if (next?.state === "QR_REQUIRED") {
        try {
          const latest = await api.get<{ qrDataUrl: string; version: number }>("/api/v1/security/whatsapp/session/qr")
          if (latest.version !== qr?.version) setQr(latest)
        } catch { /* QR generation may still be in progress; poll again. */ }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "WhatsApp service is unavailable.")
    }
  }
  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 2500)
    return () => window.clearInterval(timer)
  }, [])
  const connect = async () => {
    setBusy(true); setError(null)
    try { await api.post("/api/v1/security/whatsapp/session/start"); await refresh() }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start WhatsApp linking.") }
    finally { setBusy(false) }
  }
  const disconnect = async () => {
    setBusy(true); setError(null)
    try { await api.post("/api/v1/security/whatsapp/session/disconnect"); setQr(null); await refresh() }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not disconnect WhatsApp.") }
    finally { setBusy(false) }
  }
  return <div className="space-y-6">
    <Header eyebrow="Messaging connection" title="WhatsApp link" sub="Link the dedicated WhatsApp account used for loan admin replies and notifications." />
    <Panel title="Linked session" sub="Scan the QR code using the dedicated WhatsApp account. Session files stay on the WhatsApp service host.">
      <AsyncBlock data={providers.data} loading={providers.loading} error={providers.error} reload={() => void providers.reload()} emptyText="Provider status is not available.">
        {(data) => <div className="flex flex-wrap items-center gap-3"><span className={`rounded-full px-3 py-1.5 text-xs font-medium ${data.whatsapp.configured ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>{data.whatsapp.configured ? "Configured" : "Configuration needed"}</span><span className="text-sm text-slate-400">Provider: {data.whatsapp.provider}</span></div>}
      </AsyncBlock>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1.5 text-xs font-medium ${session?.connected ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-500/15 text-slate-300"}`}>{session?.connected ? "Connected" : session?.state ?? "Checking service…"}</span>
        {session?.phoneNumber && <span className="text-sm text-slate-400">+{session.phoneNumber}</span>}
        {session?.connected ? <button type="button" onClick={() => void disconnect()} disabled={busy} className="rounded-lg border border-red-500/30 px-3 py-2 text-sm text-red-300 disabled:opacity-50">{busy ? "Working…" : "Unlink account"}</button> : <button type="button" onClick={() => void connect()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"><Smartphone size={15} />{busy ? "Starting…" : session?.qrRequired ? "Refresh pairing" : "Show pairing QR"}</button>}
      </div>
      {(session?.qrRequired || (qr && (session?.connected || session?.state === "AUTHENTICATED"))) && <div className="mt-5 flex flex-wrap items-center gap-5 rounded-xl border border-[#26354a] bg-[#0d1626] p-4">
        <div className="relative h-64 w-64 overflow-hidden rounded-lg bg-white p-2">
          {qr ? <img src={qr.qrDataUrl} alt="WhatsApp device linking QR code" className={`h-full w-full transition-[filter] duration-500 ${session?.connected || session?.state === "AUTHENTICATED" ? "blur-md" : "blur-0"}`} /> : <div className="grid h-full w-full place-items-center text-center text-sm text-slate-700">Waiting for WhatsApp to provide a QR code…</div>}
          {(session?.connected || session?.state === "AUTHENTICATED") && <div className="absolute inset-0 grid place-items-center bg-slate-950/55 p-5 text-center text-sm font-semibold text-white backdrop-blur-sm">Device linked. QR hidden.</div>}
        </div>
        {session?.qrRequired ? <ol className="max-w-sm list-decimal space-y-2 pl-5 text-sm text-slate-300"><li>Open WhatsApp on the phone for this account.</li><li>Open Linked devices, then Link a device.</li><li>Scan the current code. It refreshes automatically if WhatsApp rotates it.</li></ol> : <p className="text-sm text-emerald-300">WhatsApp accepted the linked device session.</p>}
      </div>}
      {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
      {session?.lastError && <p role="status" className="mt-4 text-sm text-amber-300">{session.lastError}</p>}
      <p className="mt-5 text-xs leading-relaxed text-slate-500">This uses an unofficial WhatsApp Web connection. Use a dedicated account. A successful send means WhatsApp accepted the message; delivery and read updates appear when WhatsApp reports them.</p>
    </Panel>
  </div>
}

/* ---------------------------------------------------------------------- root */

type Surface = "overview" | "users" | "loan-admins" | "sessions" | "events" | "alerts" | "controls" | "backups" | "whatsapp"

/** One component serves every /Maverickbugs/* sub-path the router mounts. */
function surfaceOf(pathname: string): Surface {
  const segment = pathname.split("/").filter(Boolean).pop() ?? "dashboard"
  switch (segment) {
    case "users":
      return "users"
    case "loan-admins":
      return "loan-admins"
    case "sessions":
      return "sessions"
    case "security-events":
      return "events"
    case "security-alerts":
      return "alerts"
    case "controls":
      return "controls"
    case "backups":
      return "backups"
    case "whatsapp":
      return "whatsapp"
    default:
      return "overview"
  }
}

export default function SecurityDashboard() {
  const location = useLocation()
  const surface = surfaceOf(location.pathname)
  const [toasts, setToasts] = useState<{
    id: string
    message: string
    type: ToastType
  }[]>([])

  const push = useMemo<ToastPush>(
    () =>
      (message, type = "success") =>
        setToasts((list) => [
          ...list,
          { id: `${Date.now()}-${Math.random()}`, message, type },
        ]),
    [],
  )
  const removeToast = (id: string) =>
    setToasts((list) => list.filter((t) => t.id !== id))

  return (
    <div className="space-y-6">
      {surface === "overview" && <OverviewSurface push={push} />}
      {surface === "users" && <UsersSurface push={push} />}
      {surface === "loan-admins" && <LoanAdminsSurface push={push} />}
      {surface === "sessions" && <SessionsSurface push={push} />}
      {surface === "events" && <EventsSurface />}
      {surface === "alerts" && <AlertsSurface push={push} />}
      {surface === "controls" && <SecurityControlsSurface push={push} />}
      {surface === "backups" && <BackupSurface push={push} />}
      {surface === "whatsapp" && <WhatsAppLinkSurface />}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  )
}
