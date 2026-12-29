import test from "node:test";
import assert from "node:assert/strict";
import { hasAllowedFileSignature, parseCloudinaryKey } from "./cloudinary.js";

test("accepts valid PDF, JPEG, PNG, GIF and WebP signatures", () => {
  assert.equal(hasAllowedFileSignature(new TextEncoder().encode("%PDF-1.7"), "application/pdf"), true);
  assert.equal(hasAllowedFileSignature(new Uint8Array([0xff,0xd8,0xff,0x00]), "image/jpeg"), true);
  assert.equal(hasAllowedFileSignature(new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), "image/png"), true);
  assert.equal(hasAllowedFileSignature(new TextEncoder().encode("GIF89a"), "image/gif"), true);
  assert.equal(hasAllowedFileSignature(new Uint8Array([0x52,0x49,0x46,0x46,0x00,0x00,0x00,0x00,0x57,0x45,0x42,0x50]), "image/webp"), true);
});

test("rejects mismatched and unsupported file signatures", () => {
  assert.equal(hasAllowedFileSignature(new TextEncoder().encode("not a pdf"), "application/pdf"), false);
  assert.equal(hasAllowedFileSignature(new Uint8Array([0x00,0x01]), "image/jpeg"), false);
  assert.equal(hasAllowedFileSignature(new Uint8Array([0x00]), "application/zip"), false);
});

test("rejects arbitrary Cloudinary storage keys", () => {
  assert.throws(() => parseCloudinaryKey("anything"));
});
