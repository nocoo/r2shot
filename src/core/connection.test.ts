import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { verifyR2Connection } from "./connection";
import { DEFAULT_R2_CONFIG } from "./r2-config";
import * as s3Client from "./s3-client";
import { R2RequestTimeoutError } from "./s3-client";

let requestSpy: ReturnType<typeof spyOn<typeof s3Client, "requestR2">>;
beforeEach(() => {
  requestSpy = spyOn(s3Client, "requestR2");
});
afterEach(() => requestSpy.mockRestore());
describe("connection verification", () => {
  it("tests the supplied bucket with HEAD", async () => {
    requestSpy.mockResolvedValueOnce();
    expect(await verifyR2Connection(DEFAULT_R2_CONFIG)).toEqual({ ok: true });
    expect(requestSpy).toHaveBeenCalledWith(DEFAULT_R2_CONFIG, "HEAD");
  });
  it("shows a request failure", async () => {
    requestSpy.mockRejectedValueOnce(new Error("Access Denied"));
    expect(await verifyR2Connection(DEFAULT_R2_CONFIG)).toEqual({
      ok: false,
      error: "Access Denied",
    });
  });
  it("preserves errRequestTimeout when HEAD times out", async () => {
    requestSpy.mockRejectedValueOnce(
      new R2RequestTimeoutError(new DOMException("timed out", "TimeoutError")),
    );
    expect(await verifyR2Connection(DEFAULT_R2_CONFIG)).toEqual({
      ok: false,
      error: "R2 request timed out.",
      errorCode: "errRequestTimeout",
    });
  });
  it("handles a non-Error rejection with errConnectionFailed", async () => {
    requestSpy.mockRejectedValueOnce(null);
    expect(await verifyR2Connection(DEFAULT_R2_CONFIG)).toEqual({
      ok: false,
      error: "Connection failed",
      errorCode: "errConnectionFailed",
    });
  });
});
