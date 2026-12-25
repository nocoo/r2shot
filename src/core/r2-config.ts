export interface R2Config {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  customDomain: string;
  jpgQuality: number;
  /** Maximum number of viewport heights to capture in full-page mode. */
  maxScreens: number;
}

export type R2ConfigErrorCode =
  | "errEndpointRequired"
  | "errEndpointHttps"
  | "errEndpointR2Host"
  | "errEndpointInvalid"
  | "errBucketRequired"
  | "errBucketInvalid"
  | "errAccessKeyRequired"
  | "errAccessKeyInvalid"
  | "errSecretKeyRequired"
  | "errSecretKeyInvalid"
  | "errCustomDomainRequired"
  | "errCustomDomainInvalid"
  | "errJpgQualityInteger"
  | "errJpgQualityRange"
  | "errMaxScreensInteger"
  | "errMaxScreensRange";

export interface R2ConfigValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof R2Config, string>>;
  errorCodes: Partial<Record<keyof R2Config, R2ConfigErrorCode>>;
}

export interface ParsedEndpoint {
  endpoint: string;
  bucketName?: string;
}

export const DEFAULT_R2_CONFIG: R2Config = {
  endpoint: "",
  accessKeyId: "",
  secretAccessKey: "",
  bucketName: "",
  customDomain: "",
  jpgQuality: 90,
  maxScreens: 5,
};

const R2_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.r2\.cloudflarestorage\.com$/i;
const R2_BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const PUBLIC_HOST_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i;
const UNSAFE_URL_CHARS_RE = /[?#\\@\s]/;
const UNSAFE_ACCESS_KEY_RE = /[\s,/=;]/;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isPrintableAscii(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) return false;
  }
  return true;
}

/**
 * Parse a pasted S3 API URL and extract the endpoint and optional bucket name.
 *
 * Cloudflare R2 S3 API URLs look like:
 *   https://<account-id>.r2.cloudflarestorage.com/<bucket-name>
 *
 * This function strips the path to produce a clean endpoint and extracts the
 * first path segment as the bucket name when present.
 */
export function parseR2Endpoint(input: string): ParsedEndpoint {
  const trimmed = input.trim();
  if (!trimmed) return { endpoint: "" };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { endpoint: trimmed };
  }

  const endpoint = `${url.protocol}//${url.host}`;

  // Extract first non-empty path segment as bucket name
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length > 0) {
    return { endpoint, bucketName: segments[0] };
  }

  return { endpoint };
}

export function normalizePublicDomain(value: string): string {
  return value
    .trim()
    .replace(/^https:\/\//i, "")
    .replace(/\/+$/, "");
}

export function parseValidatedR2Endpoint(raw: string): URL {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    UNSAFE_URL_CHARS_RE.test(trimmed) ||
    hasControlChar(trimmed)
  ) {
    throw new Error("Invalid R2 endpoint");
  }
  const url = new URL(trimmed);
  if (
    url.protocol !== "https:" ||
    url.port !== "" ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !R2_HOST_RE.test(url.hostname)
  ) {
    throw new Error("Invalid R2 endpoint");
  }
  return url;
}

export function isValidBucketName(value: string): boolean {
  return R2_BUCKET_RE.test(value.trim());
}

export function isValidAccessKeyId(value: string): boolean {
  const trimmed = value.trim();
  return (
    Boolean(trimmed) &&
    isPrintableAscii(trimmed) &&
    !UNSAFE_ACCESS_KEY_RE.test(trimmed)
  );
}

export function isValidSecretAccessKey(value: string): boolean {
  return Boolean(value.trim()) && !hasControlChar(value);
}

export function parseValidatedPublicDomain(raw: string): URL {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    UNSAFE_URL_CHARS_RE.test(trimmed) ||
    hasControlChar(trimmed) ||
    trimmed.startsWith("/")
  ) {
    throw new Error("Invalid public domain");
  }
  if (trimmed.includes("://") && !/^https:\/\//i.test(trimmed)) {
    throw new Error("Invalid public domain");
  }
  const cleaned = normalizePublicDomain(trimmed);
  if (
    !cleaned ||
    cleaned.includes("://") ||
    cleaned.startsWith("/") ||
    UNSAFE_URL_CHARS_RE.test(cleaned)
  ) {
    throw new Error("Invalid public domain");
  }
  const slashIndex = cleaned.indexOf("/");
  if (slashIndex !== -1) {
    const pathPart = cleaned.slice(slashIndex + 1);
    const segments = pathPart.split("/");
    for (const seg of segments) {
      if (!seg || seg === "." || seg === "..") {
        throw new Error("Invalid public domain");
      }
      let decoded: string;
      try {
        decoded = decodeURIComponent(seg);
      } catch {
        throw new Error("Invalid public domain");
      }
      if (
        !decoded ||
        decoded === "." ||
        decoded === ".." ||
        decoded.includes("/") ||
        decoded.includes("\\") ||
        hasControlChar(decoded)
      ) {
        throw new Error("Invalid public domain");
      }
    }
  }
  const url = new URL(`https://${cleaned}`);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !PUBLIC_HOST_RE.test(url.hostname)
  ) {
    throw new Error("Invalid public domain");
  }
  return url;
}

export function validateR2Config(config: R2Config): R2ConfigValidationResult {
  const errors: Partial<Record<keyof R2Config, string>> = {};
  const errorCodes: Partial<Record<keyof R2Config, R2ConfigErrorCode>> = {};

  const setError = (
    field: keyof R2Config,
    code: R2ConfigErrorCode,
    message: string,
  ) => {
    errors[field] = message;
    errorCodes[field] = code;
  };

  const endpoint = config.endpoint.trim();
  if (!endpoint) {
    setError("endpoint", "errEndpointRequired", "Endpoint URL is required");
  } else if (UNSAFE_URL_CHARS_RE.test(endpoint) || hasControlChar(endpoint)) {
    setError(
      "endpoint",
      "errEndpointInvalid",
      "Endpoint URL must be a valid Cloudflare R2 HTTPS URL",
    );
  } else {
    let url: URL | null = null;
    try {
      url = new URL(endpoint);
    } catch {
      setError(
        "endpoint",
        "errEndpointInvalid",
        "Endpoint URL must be a valid URL",
      );
    }
    if (url) {
      if (url.protocol !== "https:") {
        setError(
          "endpoint",
          "errEndpointHttps",
          "Endpoint URL must start with https://",
        );
      } else if (
        url.port !== "" ||
        url.pathname !== "/" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !R2_HOST_RE.test(url.hostname)
      ) {
        setError(
          "endpoint",
          "errEndpointR2Host",
          "Endpoint URL must be a *.r2.cloudflarestorage.com origin",
        );
      }
    }
  }

  const bucketName = config.bucketName.trim();
  if (!bucketName) {
    setError("bucketName", "errBucketRequired", "Bucket name is required");
  } else if (!isValidBucketName(bucketName)) {
    setError(
      "bucketName",
      "errBucketInvalid",
      "Bucket name must be 3–63 lowercase letters, numbers, or hyphens",
    );
  }

  const accessKeyId = config.accessKeyId.trim();
  if (!accessKeyId) {
    setError(
      "accessKeyId",
      "errAccessKeyRequired",
      "Access Key ID is required",
    );
  } else if (!isValidAccessKeyId(accessKeyId)) {
    setError(
      "accessKeyId",
      "errAccessKeyInvalid",
      "Access Key ID contains invalid characters",
    );
  }

  if (!config.secretAccessKey.trim()) {
    setError(
      "secretAccessKey",
      "errSecretKeyRequired",
      "Secret Access Key is required",
    );
  } else if (!isValidSecretAccessKey(config.secretAccessKey)) {
    setError(
      "secretAccessKey",
      "errSecretKeyInvalid",
      "Secret Access Key contains invalid characters",
    );
  }

  if (!config.customDomain.trim()) {
    setError(
      "customDomain",
      "errCustomDomainRequired",
      "Custom domain is required",
    );
  } else {
    try {
      parseValidatedPublicDomain(config.customDomain);
    } catch {
      setError(
        "customDomain",
        "errCustomDomainInvalid",
        "Enter a public HTTPS domain, without query parameters",
      );
    }
  }

  if (!Number.isInteger(config.jpgQuality)) {
    setError(
      "jpgQuality",
      "errJpgQualityInteger",
      "JPG quality must be an integer",
    );
  } else if (config.jpgQuality < 1 || config.jpgQuality > 100) {
    setError(
      "jpgQuality",
      "errJpgQualityRange",
      "JPG quality must be between 1 and 100",
    );
  }

  if (!Number.isInteger(config.maxScreens)) {
    setError(
      "maxScreens",
      "errMaxScreensInteger",
      "Max screens must be an integer",
    );
  } else if (config.maxScreens < 1 || config.maxScreens > 100) {
    setError(
      "maxScreens",
      "errMaxScreensRange",
      "Max screens must be between 1 and 100",
    );
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    errorCodes,
  };
}
