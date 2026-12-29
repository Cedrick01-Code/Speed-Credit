import { useEffect, useRef, useState } from "react"
import { QRCodeSVG } from "qrcode.react"
import {
  multiFactor,
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  TotpMultiFactorGenerator,
  type TotpSecret,
  type User,
} from "firebase/auth"
import { getFirebaseAuth } from "../../services/firebaseAuth"

export default function AdminMfaSetup({
  user,
  onComplete,
}: {
  user: User
  onComplete: () => void
}) {
  const [factor, setFactor] = useState<"totp" | "sms">("totp")
  const [secret, setSecret] = useState<TotpSecret | null>(null)
  const [qrUrl, setQrUrl] = useState("")
  const [phone, setPhone] = useState(user.phoneNumber ?? "")
  const [verificationId, setVerificationId] = useState("")
  const [code, setCode] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const recaptchaRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<RecaptchaVerifier | null>(null)

  useEffect(() => () => verifierRef.current?.clear(), [])

  const startTotp = async () => {
    setPending(true)
    setError("")
    try {
      const session = await multiFactor(user).getSession()
      const nextSecret = await TotpMultiFactorGenerator.generateSecret(session)
      setSecret(nextSecret)
      setQrUrl(nextSecret.generateQrCodeUrl(user.email ?? "admin", "Speed Credit"))
      setCode("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start authenticator setup.")
    } finally {
      setPending(false)
    }
  }

  const sendSms = async () => {
    if (!recaptchaRef.current) return
    setPending(true)
    setError("")
    try {
      const session = await multiFactor(user).getSession()
      verifierRef.current ??= new RecaptchaVerifier(getFirebaseAuth(), recaptchaRef.current, {
        size: "invisible",
      })
      const id = await new PhoneAuthProvider(getFirebaseAuth()).verifyPhoneNumber(
        { phoneNumber: phone.trim(), session },
        verifierRef.current,
      )
      setVerificationId(id)
      setNotice("Enter the code sent to your phone.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the SMS code.")
    } finally {
      setPending(false)
    }
  }

  const enroll = async (event: React.FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      if (factor === "totp" && secret) {
        await multiFactor(user).enroll(
          TotpMultiFactorGenerator.assertionForEnrollment(secret, code),
          "Authenticator app",
        )
      } else if (factor === "sms" && verificationId) {
        const credential = PhoneAuthProvider.credential(verificationId, code)
        await multiFactor(user).enroll(
          PhoneMultiFactorGenerator.assertion(credential),
          `SMS ${phone.trim()}`,
        )
      } else {
        throw new Error("Complete the setup step before verifying the code.")
      }
      onComplete()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enable this MFA factor.")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setFactor("totp")
            setSecret(null)
            setQrUrl("")
            setVerificationId("")
            setNotice("")
          }}
          className={`rounded-lg border px-3 py-2 text-xs ${factor === "totp" ? "border-indigo-400 text-indigo-300" : "border-[#1e2d45] text-slate-400"}`}
        >
          Authenticator app
        </button>
        <button
          type="button"
          onClick={() => {
            setFactor("sms")
            setSecret(null)
            setQrUrl("")
            setVerificationId("")
            setNotice("")
          }}
          className={`rounded-lg border px-3 py-2 text-xs ${factor === "sms" ? "border-indigo-400 text-indigo-300" : "border-[#1e2d45] text-slate-400"}`}
        >
          SMS
        </button>
      </div>

      {factor === "totp" && !secret && (
        <button
          type="button"
          onClick={() => void startTotp()}
          disabled={pending}
          className="rounded-xl border border-[#1e2d45] px-4 py-2.5 text-sm text-slate-200 disabled:opacity-50"
        >
          {pending ? "Preparing…" : "Generate authenticator QR code"}
        </button>
      )}
      {factor === "totp" && secret && (
        <div className="space-y-3">
          <div className="inline-block rounded-xl bg-white p-3">
            <QRCodeSVG value={qrUrl} size={180} />
          </div>
          <p className="text-xs text-slate-400">Scan with Google Authenticator, Authy, or another TOTP app.</p>
          <p className="break-all font-mono text-xs text-slate-500">Manual setup key: {secret.secretKey}</p>
        </div>
      )}
      {factor === "sms" && !verificationId && (
        <div className="space-y-2">
          <input
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+250788000000"
            autoComplete="tel"
            className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200"
          />
          <button
            type="button"
            onClick={() => void sendSms()}
            disabled={pending || !phone.trim()}
            className="rounded-xl border border-[#1e2d45] px-4 py-2.5 text-sm text-slate-200 disabled:opacity-50"
          >
            {pending ? "Sending SMS…" : "Send SMS code"}
          </button>
          <p className="text-xs text-slate-500">SMS MFA requires Firebase billing on the Blaze plan.</p>
        </div>
      )}
      {(secret || verificationId) && (
        <form onSubmit={enroll} className="space-y-3">
          <label className="block">
            <span className="text-xs text-slate-500 uppercase tracking-wider">6-digit code</span>
            <input
              required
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
            disabled={pending || code.length !== 6}
            className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {pending ? "Enabling…" : "Enable this factor"}
          </button>
        </form>
      )}
      {notice && <p className="text-xs text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div ref={recaptchaRef} />
    </div>
  )
}
