const encoder = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((v) => v.toString(16).padStart(2, "0")).join("");
const base64url = (value) => {
  const bytes = encoder.encode(value); let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};
const decodeBase64url = (value) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)));
};
function credentials(env) {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = env;
  if (!cloud || !key || !secret) throw new Error("Cloudinary storage is not configured.");
  return { cloud, key, secret };
}
async function sha1(value) { return hex(await crypto.subtle.digest("SHA-1", encoder.encode(value))); }
function signedParams(params, secret) {
  const serialized = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join("&");
  return sha1(serialized + secret);
}
function keyFor(resourceType, publicId, format) {
  return "cld_" + base64url(JSON.stringify({ resourceType, publicId, format }));
}
export function parseCloudinaryKey(key) {
  if (typeof key !== "string" || !key.startsWith("cld_")) throw new Error("Invalid Cloudinary storage key.");
  const parsed = JSON.parse(decodeBase64url(key.slice(4)));
  if (!["image", "raw"].includes(parsed.resourceType) || typeof parsed.publicId !== "string" || typeof parsed.format !== "string") throw new Error("Invalid Cloudinary storage key.");
  return parsed;
}
export function hasAllowedFileSignature(bytes, mimeType) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (mimeType === "image/jpeg") return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mimeType === "image/png") return b.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => b[i] === v);
  if (mimeType === "image/gif") { const signature = new TextDecoder().decode(b.slice(0,6)); return signature === "GIF87a" || signature === "GIF89a"; }
  if (mimeType === "image/webp") return b.length >= 12 && new TextDecoder().decode(b.slice(0,4)) === "RIFF" && new TextDecoder().decode(b.slice(8,12)) === "WEBP";
  if (mimeType === "application/pdf") return b.length >= 5 && new TextDecoder().decode(b.slice(0,5)) === "%PDF-";
  return false;
}
export async function uploadCloudinaryFile(env, { ownerId, fileName, mimeType, bytes }) {
  const { cloud, key, secret } = credentials(env);
  const extensions = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };
  const ext = extensions[mimeType];
  if (!ext) throw new Error("Unsupported Cloudinary file type.");
  const resourceType = mimeType === "application/pdf" ? "raw" : "image";
  const id = crypto.randomUUID();
  const publicId = `speed-credit/${ownerId}/${id}${resourceType === "raw" ? ".pdf" : ""}`;
  const timestamp = Math.floor(Date.now() / 1000);
  // Cloudinary's Upload API requires a request signature. Basic auth alone
  // is not a substitute for the signed upload parameters.
  const signed = { overwrite: "false", public_id: publicId, timestamp, type: "authenticated" };
  const signature = await signedParams(signed, secret);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mimeType }), fileName);
  form.append("api_key", key);
  form.append("timestamp", String(timestamp));
  form.append("public_id", publicId);
  form.append("type", "authenticated");
  form.append("overwrite", "false");
  form.append("signature", signature);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/${resourceType}/upload`, {
    method: "POST", body: form,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.public_id) throw new Error("Cloudinary upload failed: " + (result.error?.message ?? response.status));
  return {
    key: keyFor(resourceType, result.public_id, result.format ?? ext),
    publicId: result.public_id,
    resourceType,
    format: result.format ?? ext,
    sizeBytes: Number(result.bytes ?? bytes.byteLength),
    secureUrl: result.secure_url ?? null,
  };
}
export async function cloudinaryDownloadUrl(env, storageKey, expiresInSeconds = 60) {
  const { cloud, key, secret } = credentials(env);
  const asset = parseCloudinaryKey(storageKey);
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { expires_at: timestamp + Math.min(Math.max(expiresInSeconds, 30), 300), format: asset.format, public_id: asset.publicId, timestamp, type: "authenticated" };
  const signature = await signedParams(params, secret);
  const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k,v]) => [k,String(v)])), signature, api_key: key });
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/${asset.resourceType}/download?${query.toString()}`;
}
export async function deleteCloudinaryFile(env, storageKey) {
  const { cloud, key, secret } = credentials(env);
  const asset = parseCloudinaryKey(storageKey), timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: asset.publicId, timestamp, type: "authenticated" };
  const signature = await signedParams(params, secret);
  const form = new FormData();
  for (const [name,value] of Object.entries({ ...params, api_key:key, signature })) form.append(name,String(value));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/${asset.resourceType}/destroy`, {
    method:"POST", headers:{ authorization:`Basic ${btoa(`${key}:${secret}`)}` }, body:form,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !["ok","not found"].includes(result.result)) throw new Error("Cloudinary deletion failed.");
  return result;
}
