import type { BackgroundErrorCode } from "../types/messages";
import type { R2Config } from "./r2-config";
import { R2RequestTimeoutError, requestR2 } from "./s3-client";

export interface ConnectionResult {
  ok: boolean;
  error?: string;
  errorCode?: BackgroundErrorCode;
}

export async function verifyR2Connection(
  config: R2Config,
): Promise<ConnectionResult> {
  try {
    await requestR2(config, "HEAD");
    return { ok: true };
  } catch (err) {
    if (err instanceof R2RequestTimeoutError) {
      return {
        ok: false,
        error: err.message,
        errorCode: "errRequestTimeout",
      };
    }
    if (err instanceof Error && err.message) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: "Connection failed",
      errorCode: "errConnectionFailed",
    };
  }
}
