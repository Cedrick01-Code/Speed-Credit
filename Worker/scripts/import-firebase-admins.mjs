import { readFileSync } from "node:fs"
import { initializeApp, cert, getApps } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString("utf8")
}

function rowsFrom(value) {
  if (Array.isArray(value)) return value.flatMap(rowsFrom)
  if (!value || typeof value !== "object") return []
  if (Array.isArray(value.results)) {
    if (value.results.every((row) => row && typeof row === "object" && "id" in row)) return value.results
    return value.results.flatMap(rowsFrom)
  }
  if (Array.isArray(value.result)) return value.result.flatMap(rowsFrom)
  return []
}

async function main() {
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (!credentialsPath) throw new Error("Set GOOGLE_APPLICATION_CREDENTIALS to a Firebase service-account JSON file.")
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"))
  if (serviceAccount.project_id !== "speed-credit-d6443") {
    throw new Error("The service account must belong to Firebase project speed-credit-d6443.")
  }
  if (!getApps().length) {
    initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id,
    })
  }

  const input = JSON.parse(await readStdin())
  const admins = rowsFrom(input).filter((row) => row.role !== "CLIENT")
  if (admins.length === 0) throw new Error("No admin rows were found in the piped Wrangler JSON output.")
  for (const [index, user] of admins.entries()) {
    if (!user.id || !user.email || !user.passwordHash?.startsWith("$2")) {
      throw new Error(`Admin record ${index + 1} is missing a supported bcrypt hash or email.`)
    }
  }

  const auth = getAuth()
  let imported = 0
  let alreadyPresent = 0
  for (let offset = 0; offset < admins.length; offset += 1000) {
    const batch = []
    for (const user of admins.slice(offset, offset + 1000)) {
      try {
        await auth.getUser(user.id)
        alreadyPresent += 1
      } catch (error) {
        if (error?.code !== "auth/user-not-found") throw error
        batch.push({
          uid: user.id,
          email: user.email.trim().toLowerCase(),
          emailVerified: Boolean(user.emailVerified),
          disabled: user.status === "SUSPENDED" || user.status === "LOCKED",
          passwordHash: Buffer.from(user.passwordHash, "utf8"),
        })
      }
    }
    if (!batch.length) continue
    const result = await auth.importUsers(batch, { hash: { algorithm: "BCRYPT" } })
    if (result.errors.length) {
      throw new Error(`Firebase rejected ${result.errors.length} of ${batch.length} admin accounts. Resolve the reported import conflicts before retrying.`)
    }
    imported += result.successCount
  }
  console.log(`Imported ${imported} admin Firebase identities; skipped ${alreadyPresent} existing identities.`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Admin Firebase import failed.")
  process.exitCode = 1
})
