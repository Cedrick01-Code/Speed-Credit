import { useRef, useState } from "react"
import {
  getMultiFactorResolver,
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
  type User,
} from "firebase/auth"
import { getFirebaseAuth } from "../../services/firebaseAuth"

export default function AdminMfaChallenge({
  resolver,
  onVerified,
}: {
  resolver: MultiFactorResolver
  onVerified: (user: User) => void
}) {
  const [factorUid, setFactorUid] = useState(resolver.hints[0]?.uid ?? "")
  const [verificationId, setVerificationId] = useState("")
  const [code, setCode] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const recaptchaRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<RecaptchaVerifier | null>(null)

  const factor = resolver.hints.find((hint) => hint.uid === factorUid)
  const isPhone = factor?.factorId === PhoneMultiFactorGenerator.FACTOR_ID
  const isTotp = factor?.factorId === TotpMultiFactorGenerator.FACTOR_ID

  const sendCode = async () => {
    if (!isPhone || !factor || !recaptchaRef.current) return
    setPending(true)
    setError("")
    try {
      verifierRef.current ??= new RecaptchaVerifier(getFirebaseAuth(), recaptchaRef.current, {
        size: "invisible",
      })
      const id = await new PhoneAuthProvider(getFirebaseAuth()).verifyPhoneNumber(
        { multiFactorHint: factor, session: resolver.session },
        verifierRef.current,
      )
      setVerificationId(id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the SMS code.")
    } finally {
      setPending(false)
    }
  }

  const verify = async (event: React.FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      const assertion = isTotp
        ? TotpMultiFactorGenerator.assertionForSignIn(factorUid, code)
        : PhoneMultiFactorGenerator.assertion(
            PhoneAuthProvider.credential(verificationId, code),
          )
      const credential = await resolver.resolveSignIn(assertion)
      onVerified(credential.user)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The MFA code was not accepted.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      <p className="text-sm text-slate-400">
        Confirm your admin sign-in with a second factor.
      </p>
      {resolver.hints.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {resolver.hints.map((hint) => (
            <button
              key={hint.uid}
              type="button"
              onClick={() => {
                setFactorUid(hint.uid)
                setVerificationId("")
                setCode("")
              }}
              className={`rounded-lg border px-3 py-2 text-xs ${
                factorUid === hint.uid
                  ? "border-indigo-400 text-indigo-300"
                  : "border-[#1e2d45] text-slate-400"
              }`}
            >
              {hint.factorId === TotpMultiFactorGenerator.FACTOR_ID
                ? "Authenticator app"
                : `SMS ${hint.displayName || ""}`}
            </button>
          ))}
        </div>
      )}
      {isPhone && !verificationId && (
        <button
          type="button"
          onClick={() => void sendCode()}
          disabled={pending}
          className="w-full rounded-xl border border-[#1e2d45] px-4 py-2.5 text-sm text-slate-200 disabled:opacity-50"
        >
          {pending ? "Sending SMS…" : "Send SMS code"}
        </button>
      )}
      {(isTotp || (isPhone && verificationId)) && (
        <>
          <label className="block">
            <span className="text-xs text-slate-500 uppercase tracking-wider">6-digit code</span>
            <input
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mt-1.5 w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-center font-mono tracking-[0.4em] text-slate-200"
            />
          </label>
          <button
            type="submit"
            disabled={pending || code.length !== 6 || !factor || (!isTotp && !verificationId)}
            className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {pending ? "Verifying…" : "Verify and sign in"}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div ref={recaptchaRef} />
    </form>
  )
}
