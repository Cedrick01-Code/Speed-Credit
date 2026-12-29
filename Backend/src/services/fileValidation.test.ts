import { describe, expect, it } from "vitest"
import { hasAllowedEvidenceSignature } from "./fileValidation.js"

describe("payment evidence file validation", () => {
  it("accepts PDF, JPEG, PNG, GIF and WebP signatures", () => {
    expect(hasAllowedEvidenceSignature(Buffer.from("%PDF-1.7"), "application/pdf")).toBe(true)
    expect(hasAllowedEvidenceSignature(Buffer.from([0xff, 0xd8, 0xff, 0x00]), "image/jpeg")).toBe(true)
    expect(hasAllowedEvidenceSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png")).toBe(true)
    expect(hasAllowedEvidenceSignature(Buffer.from("GIF89a"), "image/gif")).toBe(true)
    expect(hasAllowedEvidenceSignature(Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), "image/webp")).toBe(true)
  })

  it("rejects unsupported types and mismatched signatures", () => {
    expect(hasAllowedEvidenceSignature(Buffer.from("not a pdf"), "application/pdf")).toBe(false)
    expect(hasAllowedEvidenceSignature(Buffer.from([0, 1, 2]), "image/jpeg")).toBe(false)
    expect(hasAllowedEvidenceSignature(Buffer.from("GIF89a"), "image/webp")).toBe(false)
    expect(hasAllowedEvidenceSignature(Buffer.from([0]), "application/zip")).toBe(false)
  })
})
