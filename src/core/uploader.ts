import { parseValidatedPublicDomain, type R2Config } from "./r2-config";
import { requestR2 } from "./s3-client";

export function generateObjectKey(date: Date = new Date()): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const folder = `${yyyy}-${mm}-${dd}`;
  const guid = crypto.randomUUID();
  return `${folder}/${guid}.jpg`;
}

export function buildPublicUrl(domain: string, objectKey: string): string {
  const baseUrl = parseValidatedPublicDomain(domain);
  const baseSegments = baseUrl.pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(decodeURIComponent(segment)));
  const keySegments = objectKey.split("/").filter(Boolean);
  if (keySegments.some((segment) => segment === "." || segment === "..")) {
    throw new Error("Invalid object key");
  }
  const url = new URL(baseUrl.origin);
  url.pathname = `/${[...baseSegments, ...keySegments.map(encodeURIComponent)].join("/")}`;
  if (url.protocol !== "https:") {
    throw new Error("Public URL must use HTTPS");
  }
  return url.href;
}

export async function uploadToR2(
  config: R2Config,
  blob: Blob,
  signal?: AbortSignal,
): Promise<string> {
  const objectKey = generateObjectKey();
  const body = new Uint8Array(await blob.arrayBuffer());
  await requestR2(config, "PUT", objectKey, body, signal);

  return buildPublicUrl(config.customDomain, objectKey);
}
