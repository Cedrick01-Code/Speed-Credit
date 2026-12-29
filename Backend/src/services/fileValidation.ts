export const ALLOWED_PAYMENT_EVIDENCE_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
] as const;

export function hasAllowedEvidenceSignature(buffer: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === "image/png") return buffer.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((value,index) => buffer[index] === value);
  if (mimeType === "image/gif") {
    const signature = Buffer.from(buffer.subarray(0,6)).toString("ascii");
    return signature === "GIF87a" || signature === "GIF89a";
  }
  if (mimeType === "image/webp") {
    return buffer.length >= 12 &&
      Buffer.from(buffer.subarray(0,4)).toString("ascii") === "RIFF" &&
      Buffer.from(buffer.subarray(8,12)).toString("ascii") === "WEBP";
  }
  if (mimeType === "application/pdf") return buffer.length >= 5 && Buffer.from(buffer.subarray(0,5)).toString("ascii") === "%PDF-";
  return false;
}
