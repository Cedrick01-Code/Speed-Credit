import type { ReactNode } from "react"
import { Link } from "react-router"
import { ArrowLeft, BookOpen, ShieldCheck, CreditCard, ClipboardList, LifeBuoy, AlertTriangle } from "lucide-react"

function GuideSection({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof BookOpen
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

export default function SystemGuide() {
  return (
    <main className="min-h-screen bg-[#0b1120] px-4 py-8 text-slate-200 sm:px-6 sm:py-10">
      <article className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-[#1e2d45] bg-[#111827] p-5 sm:p-8">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300">
          <ArrowLeft size={16} /> Home
        </Link>

        <header className="border-b border-[#1e2d45] pb-5">
          <BookOpen className="mb-3 text-emerald-400" size={25} />
          <h1 className="font-display text-2xl text-white sm:text-3xl">Speed Credit system guide</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Learn how to apply for a loan, submit repayment evidence, follow application decisions, and keep your account safe.
          </p>
        </header>

        <GuideSection icon={ClipboardList} title="1. Create an account and apply">
          <Steps items={[
            "Create your account using the registration form. Follow any verification prompt that the application displays; do not assume that registration alone means your identity or contact details have been verified.",
            "Sign in and open the loan application area.",
            "Enter your identity details, requested amount, repayment period, payment frequency, and loan purpose accurately.",
            "Submit the application. The loan team must review it; submitting an application does not guarantee approval.",
            "Check your application status in your account. If the loan team requests corrections or additional information, follow the instructions shown there.",
            "If approved, review the loan terms and repayment schedule. Repayment evidence becomes available once the loan has been recorded as disbursed."
          ]} />
        </GuideSection>

        <GuideSection icon={CreditCard} title="2. Submit repayment evidence">
          <Steps items={[
            "Open Payment Evidence and select the loan and eligible installment you are paying.",
            "Check the amount still available for that installment. You can submit a full or partial amount, but cannot exceed the available amount.",
            "Enter the payment date and payment method. Add a transaction reference or mobile-money carrier when applicable.",
            "Attach a clear JPG, PNG, or PDF proof of payment. The file must be no larger than 5 MB.",
            "Submit the evidence and wait for the confirmation message. A submission marked as pending review has not yet been approved or applied to your loan balance.",
            "Track the submission status in Payment History. The loan team reviews the evidence and may approve or reject it.",
            "If evidence is rejected, read the review reason and submit corrected evidence where the application allows it."
          ]} />
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm leading-6 text-amber-100">
            <div className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> Important</div>
            Submitting a receipt is not the same as completing a repayment. Keep your original payment confirmation and check that the submission is approved and reflected in your loan account.
          </div>
        </GuideSection>

        <GuideSection icon={ShieldCheck} title="3. Understand payment and offline statuses">
          <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            <li><strong className="text-slate-100">Pending review:</strong> the evidence has been submitted and is waiting for the loan team.</li>
            <li><strong className="text-slate-100">Approved:</strong> the loan team has accepted the evidence and the repayment can be applied to the schedule.</li>
            <li><strong className="text-slate-100">Rejected:</strong> the evidence was not accepted. Read the review note and contact the loan team if you need clarification.</li>
            <li><strong className="text-slate-100">Saved while offline:</strong> if the page confirms that evidence was saved on this device, it is queued for sending when the connection returns. This is not confirmation that the server has received it. Keep the page/device data and reconnect to allow synchronization.</li>
          </ul>
        </GuideSection>

        <GuideSection icon={ShieldCheck} title="4. Protect your account">
          <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            <li>Use a strong, unique password and never share it or a one-time code.</li>
            <li>Use the password-recovery option on the sign-in screen if you cannot access your account, and follow the steps shown in the application.</li>
            <li>Only change your contact details through the signed-in account settings and complete any verification step the application requests.</li>
            <li>Sign out when using a shared device. Review the Security area if you need to check account activity.</li>
            <li>Never send your password, one-time code, or full identity documents to someone claiming to be support through an unverified channel.</li>
          </ul>
        </GuideSection>

        <GuideSection icon={LifeBuoy} title="5. Get help">
          <p className="text-sm leading-6 text-slate-300">
            Use Help chat for general questions. For a specific application, repayment, or account issue, sign in and contact the loan team through the available support channel. Include the relevant application or loan reference, but do not share your password or one-time verification codes.
          </p>
        </GuideSection>

        <footer className="border-t border-[#1e2d45] pt-5">
          <p className="text-sm text-slate-400">New to Speed Credit?</p>
          <Link to="/signup" className="mt-3 inline-flex items-center rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-400">
            Create an account
          </Link>
        </footer>
      </article>
    </main>
  )
}
