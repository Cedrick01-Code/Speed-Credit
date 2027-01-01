import type { ReactNode } from "react"
import { Link } from "react-router"
import GuideHeader from "../../components/layout/GuideHeader"
import {
  ArrowLeft,
  Bell,
  CreditCard,
  ClipboardList,
  FileCheck,
  HelpCircle,
  LayoutDashboard,
  LockKeyhole,
  MessageCircle,
  UserRound,
} from "lucide-react"

function GuideSection({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof LayoutDashboard
  title: string
  children: ReactNode
}) {
  return (
    <section className="rounded-xl border border-[#1e2d45] bg-[#0d1626] p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <Icon size={18} className="text-emerald-400" />
        <h2 className="text-lg font-semibold text-white">{title}</h2>
      </div>
      {children}
    </section>
  )
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-300">
      {items.map((item, index) => <li key={index}>{item}</li>)}
    </ol>
  )
}

export default function AccountGuide() {
  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-200">
      <GuideHeader />
      <main className="px-4 py-6 sm:px-6 sm:py-8">
      <article className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-[#1e2d45] bg-[#111827] p-5 sm:p-8">
        <Link to="/login" className="inline-flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300">
          <ArrowLeft size={16} /> Back to sign in
        </Link>

        <header className="border-b border-[#1e2d45] pb-5">
          <LayoutDashboard className="mb-3 text-emerald-400" size={25} />
          <h1 className="font-display text-2xl text-white sm:text-3xl">Your Speed Credit account guide</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            A practical guide for customers who already have a Speed Credit account.
          </p>
        </header>

        <GuideSection icon={LayoutDashboard} title="1. Sign in and open your dashboard">
          <Steps items={[
            "Open the Sign In page and enter the email address or phone number and password registered to your account.",
            "Allow the location permission requested by Speed Credit so the sign-in process can continue.",
            "After successful sign-in, your customer dashboard shows your loan activity, account notifications, and any active loan summary.",
            "Use the navigation menu to open the feature you need. Sign out when you finish on a shared device."
          ]} />
        </GuideSection>

        <GuideSection icon={ClipboardList} title="2. Apply for another loan">
          <Steps items={[
            "Open Apply for a Loan from the customer portal.",
            "Complete the application with accurate personal details, requested amount, repayment period, payment frequency, and loan purpose.",
            "Review the information before submitting. Do not submit an application on behalf of another person.",
            "Track the application from your Loans area. Submission does not guarantee approval; the loan team reviews each application.",
            "If the loan team requests additional information or corrections, follow the instructions shown in your account."
          ]} />
        </GuideSection>

        <GuideSection icon={CreditCard} title="3. View loans and repayment schedules">
          <Steps items={[
            "Open Loans to view your loan records and their current statuses.",
            "Select a loan to see its details, balance, interest information, and repayment progress.",
            "Open Repayment Schedule to review installments, due dates, and amounts due.",
            "Use the figures shown in your account as the current record. Contact the loan team if something appears incorrect."
          ]} />
        </GuideSection>

        <GuideSection icon={FileCheck} title="4. Submit payment evidence">
          <Steps items={[
            "Open Payment Evidence and choose the loan and installment you are paying.",
            "Enter the amount paid, payment date, and payment method. Add the transaction reference or mobile-money details when requested.",
            "Attach a clear JPG, PNG, or PDF proof of payment within the file-size limit shown on the page.",
            "Submit the evidence and check Payment History for its review status.",
            "Pending review means the loan team has not approved it yet. If rejected, read the review reason and submit corrected evidence when the option is available."
          ]} />
          <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm leading-6 text-amber-100">
            Keep your original payment confirmation. Uploading a receipt does not itself complete a repayment; check that the evidence is approved and the loan balance is updated.
          </p>
        </GuideSection>

        <GuideSection icon={Bell} title="5. Notifications and messages">
          <Steps items={[
            "Open Notifications to review account updates and loan-related messages.",
            "Open the message or notification to read any action requested by the loan team.",
            "If you need assistance, use the available Help or Assistant feature in your portal and provide the relevant loan reference without sharing your password or verification codes."
          ]} />
        </GuideSection>

        <GuideSection icon={UserRound} title="6. Profile and account security">
          <Steps items={[
            "Use Profile to review the personal and contact information associated with your account.",
            "Use Security to review available security settings and account activity.",
            "Never share your password, one-time verification code, or account access with another person.",
            "If you cannot sign in, use Forgot password on the sign-in page and follow the recovery instructions."
          ]} />
        </GuideSection>

        <GuideSection icon={LockKeyhole} title="7. Location and privacy">
          <p className="text-sm leading-6 text-slate-300">
            Speed Credit requests device location during sign-in for its location and security workflow. Enable location services and grant the requested permission when prompted. Location access and device settings can affect whether sign-in succeeds. Use the official application and do not share your login credentials.
          </p>
        </GuideSection>

        <GuideSection icon={HelpCircle} title="Need help?">
          <p className="text-sm leading-6 text-slate-300">
            Use the support options available in your account for questions about an application, loan balance, repayment, or payment evidence. Include the relevant reference when possible, but never include your password or one-time code.
          </p>
        </GuideSection>

        <footer className="flex flex-col gap-3 border-t border-[#1e2d45] pt-5 sm:flex-row">
          <Link to="/login" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-400">
            Sign in to your account
          </Link>
          <Link to="/" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#334155] px-4 py-2.5 text-sm text-slate-200 hover:bg-white/5">
            Back to home
          </Link>
        </footer>
      </article>
      </main>
    </div>
  )
}
