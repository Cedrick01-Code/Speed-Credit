import { useMemo, useState } from "react"
import { formatRWF } from "../../utils/format"
import { useApiData } from "../../hooks/useApi"
import { downloadFile } from "../../services/api"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line } from "recharts"
import { Download, Loader2, AlertCircle, RefreshCw, FileText } from "lucide-react"

/** Shape returned by GET /api/v1/reports/:dataset (see Backend/src/routes/reports.ts). */
interface ReportTable {
  title: string
  subtitle: string
  generatedAt: string
  columns: Array<{ key: string; label: string }>
  rows: Array<Record<string, unknown>>
  summary: Array<{ label: string; value: unknown }>
}

const DATASETS = [
  { key: "portfolio", label: "Loan Portfolio" },
  { key: "payments", label: "Payments" },
  { key: "overdue", label: "Overdue Accounts" },
  { key: "customers", label: "Customers" },
] as const

type DatasetKey = (typeof DATASETS)[number]["key"]

const PERIODS = [
  { label: "Today", preset: "TODAY" },
  { label: "This Week", preset: "THIS_WEEK" },
  { label: "This Month", preset: "THIS_MONTH" },
  { label: "Last Month", preset: "LAST_MONTH" },
  { label: "Custom Range", preset: "CUSTOM" },
] as const

const FORMATS = [
  { format: "csv", label: "CSV", ext: "csv" },
  { format: "xlsx", label: "XLSX", ext: "xlsx" },
  { format: "docx", label: "DOCX", ext: "docx" },
  { format: "pdf", label: "PDF", ext: "pdf" },
] as const

const isMoneyColumn = (label: string) => label.includes("(RWF)")

function renderCell(value: unknown, label: string): string {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "number") return isMoneyColumn(label) ? formatRWF(value) : value.toLocaleString("en-RW")
  return String(value)
}

export default function AdminReports() {
  const [dataset, setDataset] = useState<DatasetKey>("portfolio")
  const [preset, setPreset] = useState<string>("THIS_MONTH")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [exporting, setExporting] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: ToastType }>>([])

  const pushToast = (message: string, type: ToastType = "success") =>
    setToasts((prev) => [...prev, { id: crypto.randomUUID(), message, type }])
  const removeToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id))

  const rangeQuery = useMemo(() => {
    if (preset === "CUSTOM" && from && to) return { from, to }
    if (preset === "CUSTOM") return {}
    return { preset }
  }, [preset, from, to])

  const report = useApiData<ReportTable>(`/api/v1/reports/${dataset}`, rangeQuery, [dataset, preset, from, to])

  const table = report.data
  const rows = table?.rows ?? []
  const portfolioChart = dataset === "portfolio" ? rows : []

  const exportReport = async (format: string, ext: string) => {
    setExporting(format)
    try {
      await downloadFile(
        `/api/v1/reports/${dataset}/export`,
        `${dataset}-${new Date().toISOString().slice(0, 10)}.${ext}`,
        { query: { format, ...rangeQuery } },
      )
      pushToast(`Export started: ${dataset} (${format.toUpperCase()}).`)
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "The export could not be generated.", "error")
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="p-6 md:p-8">
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Reports</h1>
          <p className="text-slate-500 text-sm">
            {table ? (
              <>
                {table.title} · {table.subtitle}
                <span className="text-slate-600"> · generated {new Date(table.generatedAt).toLocaleString("en-RW")}</span>
              </>
            ) : (
              "Portfolio analytics and financial performance"
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void report.reload()}
            disabled={report.loading}
            className="flex items-center gap-2 px-4 py-2 border border-[#1e2d45] text-slate-400 hover:text-slate-200 text-sm rounded-xl transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={report.loading ? "animate-spin" : ""} />
            Reload
          </button>
          {FORMATS.map(({ format, label, ext }) => (
            <button
              key={format}
              onClick={() => void exportReport(format, ext)}
              disabled={exporting !== null || report.loading}
              className="flex items-center gap-2 px-4 py-2 border border-[#1e2d45] text-slate-400 hover:text-emerald-400 hover:border-emerald-500/40 text-sm rounded-xl transition-colors disabled:opacity-50"
            >
              {exporting === format ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Dataset selector */}
      <div className="flex flex-wrap gap-2 mb-4">
        {DATASETS.map((d) => (
          <button
            key={d.key}
            onClick={() => setDataset(d.key)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
              dataset === d.key
                ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-400"
                : "border-[#1e2d45] text-slate-500 hover:text-slate-300"
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Period selector */}
      <div className="flex flex-wrap gap-2 mb-6 items-center">
        {PERIODS.map((p) => (
          <button
            key={p.preset}
            onClick={() => setPreset(p.preset)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
              preset === p.preset
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                : "border-[#1e2d45] text-slate-500 hover:text-slate-300"
            }`}
          >
            {p.label}
          </button>
        ))}
        {preset === "CUSTOM" && (
          <div className="flex flex-wrap items-center gap-2 ml-1">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="bg-[#0d1626] border border-[#1e2d45] rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50"
            />
            <span className="text-xs text-slate-500">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="bg-[#0d1626] border border-[#1e2d45] rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50"
            />
            {(!from || !to) && (
              <span className="text-xs text-amber-400">
                Both dates are needed - until then the server reports all time.
              </span>
            )}
          </div>
        )}
      </div>

      {report.error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-6 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-red-400 text-sm font-medium">{report.error}</p>
            <p className="text-red-300/70 text-xs mt-1">This report could not be generated.</p>
          </div>
          <button
            onClick={() => void report.reload()}
            className="px-3 py-1.5 text-xs border border-red-500/30 rounded-lg text-red-300 hover:bg-red-500/10 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {report.loading && !table ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 flex items-center justify-center gap-3 text-slate-400">
          <Loader2 size={18} className="animate-spin" />
          <span className="text-sm">Building the report...</span>
        </div>
      ) : table ? (
        <>
          {/* Server-computed summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {table.summary.map((stat) => (
              <div key={stat.label} className="bg-[#111827] border border-[#1e2d45] rounded-xl p-5">
                <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">{stat.label}</p>
                <p className="text-xl font-semibold text-slate-100 font-mono">
                  {stat.label === "Records"
                    ? Number(stat.value ?? 0).toLocaleString("en-RW")
                    : formatRWF(Number(stat.value ?? 0))}
                </p>
              </div>
            ))}
          </div>

          {/* Charts built straight from the returned portfolio rows - no client-side totals */}
          {portfolioChart.length > 0 && (
            <div className="grid lg:grid-cols-2 gap-5 mb-6">
              <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
                <h3 className="text-slate-200 font-semibold mb-1">Loaned vs repaid per loan</h3>
                <p className="text-xs text-slate-500 mb-5">Reported principal and paid amounts in the range</p>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={portfolioChart}>
                    <XAxis
                      dataKey="loanNumber"
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${Number(v) / 1000}k`}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: "1px solid #1e2d45",
                        borderRadius: "8px",
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="principal" name="Principal" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="paid" name="Paid" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
                <h3 className="text-slate-200 font-semibold mb-1">Outstanding per loan</h3>
                <p className="text-xs text-slate-500 mb-5">Remaining balance reported by the server</p>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={portfolioChart}>
                    <XAxis
                      dataKey="loanNumber"
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${Number(v) / 1000}k`}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: "1px solid #1e2d45",
                        borderRadius: "8px",
                        fontSize: 12,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="outstanding"
                      name="Outstanding"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={{ fill: "#f59e0b", r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Report table */}
          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between gap-3">
              <h3 className="text-slate-200 font-semibold">{table.title}</h3>
              {report.loading && (
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 size={12} className="animate-spin" /> refreshing
                </span>
              )}
            </div>
            {rows.length === 0 ? (
              <div className="p-12 text-center">
                <FileText size={24} className="text-slate-600 mx-auto mb-3" />
                <p className="text-slate-400 text-sm">No records in this range.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#1e2d45]">
                      {table.columns.map((column) => (
                        <th
                          key={column.key}
                          className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap"
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr
                        key={`${index}-${String(row.loanNumber ?? row.name ?? "")}`}
                        className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                      >
                        {table.columns.map((column) => (
                          <td
                            key={column.key}
                            className={`px-4 py-3 whitespace-nowrap ${
                              isMoneyColumn(column.label)
                                ? "font-mono text-slate-300"
                                : column.key === "status"
                                  ? "text-emerald-400 text-xs font-medium"
                                  : "text-slate-400"
                            }`}
                          >
                            {renderCell(row[column.key], column.label)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
