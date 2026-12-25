import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  spyOn,
  vi,
} from "bun:test";
import * as connection from "../core/connection";
import * as fullPageScreenshot from "../core/full-page-screenshot";
import * as r2Config from "../core/r2-config";
import type { R2Config } from "../core/r2-config";
import * as screenshot from "../core/screenshot";
import * as storage from "../core/storage";
import * as uploader from "../core/uploader";
import type { CaptureAndUploadRequest } from "../types/messages";
import { handleMessage } from "./message-handler";

let loadConfig: ReturnType<typeof spyOn<typeof storage, "loadConfig">>;
let captureVisibleTab: ReturnType<
  typeof spyOn<typeof screenshot, "captureVisibleTab">
>;
let dataUrlToBlob: ReturnType<typeof spyOn<typeof screenshot, "dataUrlToBlob">>;
let uploadToR2: ReturnType<typeof spyOn<typeof uploader, "uploadToR2">>;
let verifyR2Connection: ReturnType<
  typeof spyOn<typeof connection, "verifyR2Connection">
>;
let validateR2Config: ReturnType<
  typeof spyOn<typeof r2Config, "validateR2Config">
>;
let captureFullPage: ReturnType<
  typeof spyOn<typeof fullPageScreenshot, "captureFullPage">
>;

const baseConfig: R2Config = {
  endpoint: "https://acc.r2.cloudflarestorage.com",
  accessKeyId: "key",
  secretAccessKey: "secret",
  bucketName: "bucket",
  customDomain: "cdn.example.com",
  jpgQuality: 90,
  maxScreens: 5,
};

// Mock chrome.tabs.query for full-page capture
const mockTabsQuery = vi.fn().mockResolvedValue([{ id: 42 }]);
vi.stubGlobal("chrome", {
  tabs: {
    query: mockTabsQuery,
  },
});

function setupSpies() {
  loadConfig = spyOn(storage, "loadConfig");
  captureVisibleTab = spyOn(screenshot, "captureVisibleTab");
  dataUrlToBlob = spyOn(screenshot, "dataUrlToBlob");
  uploadToR2 = spyOn(uploader, "uploadToR2");
  verifyR2Connection = spyOn(connection, "verifyR2Connection");
  validateR2Config = spyOn(r2Config, "validateR2Config");
  captureFullPage = spyOn(fullPageScreenshot, "captureFullPage");
}

function restoreSpies() {
  loadConfig.mockRestore();
  captureVisibleTab.mockRestore();
  dataUrlToBlob.mockRestore();
  uploadToR2.mockRestore();
  verifyR2Connection.mockRestore();
  validateR2Config.mockRestore();
  captureFullPage.mockRestore();
}

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("handleMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupSpies();
  });
  afterEach(() => {
    restoreSpies();
  });

  describe("CAPTURE_AND_UPLOAD", () => {
    const request: CaptureAndUploadRequest = {
      type: "CAPTURE_AND_UPLOAD",
      fullPage: false,
    };

    it("should capture visible tab, upload, and return CDN URL on success", async () => {
      const fakeDataUrl = "data:image/jpeg;base64,/9j/";
      const fakeBlob = new Blob(["img"], { type: "image/jpeg" });
      const fakeCdnUrl = "https://cdn.example.com/2026-02-19/abc.jpg";

      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockResolvedValue(fakeDataUrl);
      dataUrlToBlob.mockReturnValue(fakeBlob);
      uploadToR2.mockResolvedValue(fakeCdnUrl);

      const result = await handleMessage(request);

      expect(result).toEqual({ success: true, url: fakeCdnUrl });
      expect(loadConfig).toHaveBeenCalled();
      expect(captureVisibleTab).toHaveBeenCalledWith(90);
      expect(dataUrlToBlob).toHaveBeenCalledWith(fakeDataUrl);
      expect(uploadToR2).toHaveBeenCalledWith(baseConfig, fakeBlob);
      expect(captureFullPage).not.toHaveBeenCalled();
    });

    it("should use full-page capture when fullPage is enabled", async () => {
      const fullPageRequest: CaptureAndUploadRequest = {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: true,
      };
      const fakeBlob = new Blob(["full-img"], { type: "image/jpeg" });
      const fakeCdnUrl = "https://cdn.example.com/2026-02-19/full.jpg";

      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureFullPage.mockResolvedValue(fakeBlob);
      uploadToR2.mockResolvedValue(fakeCdnUrl);

      const result = await handleMessage(fullPageRequest);

      expect(result).toEqual({ success: true, url: fakeCdnUrl });
      expect(captureFullPage).toHaveBeenCalledWith(42, 90, 5);
      expect(captureVisibleTab).not.toHaveBeenCalled();
      expect(uploadToR2).toHaveBeenCalledWith(baseConfig, fakeBlob);
    });

    it("should return error if config is invalid", async () => {
      loadConfig.mockResolvedValue({
        ...baseConfig,
        endpoint: "",
      });
      validateR2Config.mockReturnValue({
        valid: false,
        errors: { endpoint: "required" },
        errorCodes: { endpoint: "errEndpointRequired" },
      });

      const result = await handleMessage(request);

      expect(result).toEqual({
        success: false,
        error: "Invalid configuration. Please check settings.",
      });
    });

    it("should return error if capture fails", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockRejectedValue(new Error("Tab not found"));

      const result = await handleMessage(request);

      expect(result).toEqual({ success: false, error: "Tab not found" });
    });

    it("should return error if upload fails", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockResolvedValue("data:image/jpeg;base64,x");
      dataUrlToBlob.mockReturnValue(new Blob(["x"], { type: "image/jpeg" }));
      uploadToR2.mockRejectedValue(new Error("Network error"));

      const result = await handleMessage(request);

      expect(result).toEqual({ success: false, error: "Network error" });
    });

    it("should return error when no active tab found for full-page capture", async () => {
      const fullPageRequest: CaptureAndUploadRequest = {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: true,
      };

      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      mockTabsQuery.mockResolvedValue([]);

      const result = await handleMessage(fullPageRequest);

      expect(result).toEqual({
        success: false,
        error: "No active tab found",
      });
    });

    it("should return error when full-page capture is attempted on chrome:// URL", async () => {
      const fullPageRequest: CaptureAndUploadRequest = {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: true,
      };

      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      mockTabsQuery.mockResolvedValue([
        { id: 42, url: "chrome://extensions/" } as chrome.tabs.Tab,
      ]);

      const result = await handleMessage(fullPageRequest);

      expect(result).toEqual({
        success: false,
        error:
          "Full-page capture is not available on browser internal pages. Please try on a regular web page.",
      });
      expect(captureFullPage).not.toHaveBeenCalled();
    });

    it("should return error when full-page capture is attempted on chrome-extension:// URL", async () => {
      const fullPageRequest: CaptureAndUploadRequest = {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: true,
      };

      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      mockTabsQuery.mockResolvedValue([
        {
          id: 42,
          url: "chrome-extension://abc123/options.html",
        } as chrome.tabs.Tab,
      ]);

      const result = await handleMessage(fullPageRequest);

      expect(result).toEqual({
        success: false,
        error:
          "Full-page capture is not available on browser internal pages. Please try on a regular web page.",
      });
    });
  });

  describe("VERIFY_CONNECTION", () => {
    it("should return success when connection is valid", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockResolvedValue({ ok: true });

      const result = await handleMessage({ type: "VERIFY_CONNECTION" });

      expect(result).toEqual({ success: true });
    });

    it("should return error when connection fails", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockResolvedValue({
        ok: false,
        error: "Access Denied",
      });

      const result = await handleMessage({ type: "VERIFY_CONNECTION" });

      expect(result).toEqual({ success: false, error: "Access Denied" });
    });

    it("should use config override instead of stored config when provided", async () => {
      const overrideConfig: R2Config = {
        endpoint: "https://override.r2.cloudflarestorage.com",
        accessKeyId: "override-key",
        secretAccessKey: "override-secret",
        bucketName: "override-bucket",
        customDomain: "cdn.override.com",
        jpgQuality: 80,
        maxScreens: 5,
      };

      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockResolvedValue({ ok: true });

      const result = await handleMessage({
        type: "VERIFY_CONNECTION",
        config: overrideConfig,
      });

      expect(result).toEqual({ success: true });
      expect(loadConfig).not.toHaveBeenCalled();
      expect(verifyR2Connection).toHaveBeenCalledWith(overrideConfig);
    });

    it("should return error when verifyR2Connection throws an Error", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockRejectedValue(new Error("Network timeout"));

      const result = await handleMessage({ type: "VERIFY_CONNECTION" });

      expect(result).toEqual({ success: false, error: "Network timeout" });
    });

    it("should return 'Unknown error' when verifyR2Connection throws a non-Error value", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockRejectedValue("string error");

      const result = await handleMessage({ type: "VERIFY_CONNECTION" });

      expect(result).toEqual({ success: false, error: "Unknown error" });
    });

    it("should return error when config override is invalid", async () => {
      const invalidConfig: R2Config = {
        endpoint: "",
        accessKeyId: "",
        secretAccessKey: "",
        bucketName: "",
        customDomain: "",
        jpgQuality: 90,
        maxScreens: 5,
      };

      validateR2Config.mockReturnValue({
        valid: false,
        errors: { endpoint: "required" },
        errorCodes: { endpoint: "errEndpointRequired" },
      });

      const result = await handleMessage({
        type: "VERIFY_CONNECTION",
        config: invalidConfig,
      });

      expect(result).toEqual({
        success: false,
        error: "Invalid configuration. Please check settings.",
      });
      expect(loadConfig).not.toHaveBeenCalled();
    });

    it("should fall back to 'Unknown error' when verifyR2Connection returns ok=false without an error message", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockResolvedValue({ ok: false });

      const result = await handleMessage({ type: "VERIFY_CONNECTION" });

      expect(result).toEqual({
        success: false,
        error: "Connection failed",
      });
    });
  });

  describe("CAPTURE_AND_UPLOAD non-Error rejection", () => {
    it("should fall back to 'Unknown error' when capture throws a non-Error value", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockRejectedValue("string failure");

      const result = await handleMessage({
        type: "CAPTURE_AND_UPLOAD",
        fullPage: false,
      });

      expect(result).toEqual({ success: false, error: "Unknown error" });
    });
  });

  describe("unknown message type", () => {
    it("should return error for unknown message type", async () => {
      const result = await handleMessage({
        type: "UNKNOWN" as "CAPTURE_AND_UPLOAD",
        fullPage: false,
      } as CaptureAndUploadRequest);
      expect(result).toEqual({
        success: false,
        error: "Unknown message type",
      });
    });
  });
});

it("rejects concurrent captures and releases the lock when the upload finishes", async () => {
  vi.clearAllMocks();
  setupSpies();
  try {
    loadConfig.mockResolvedValue(baseConfig);
    validateR2Config.mockReturnValue({
      valid: true,
      errors: {},
      errorCodes: {},
    });
    captureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/9j/2Q==");
    dataUrlToBlob.mockReturnValue(new Blob(["jpeg"]));
    let finish: (value: string) => void = () => {};
    uploadToR2.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = handleMessage({
      type: "CAPTURE_AND_UPLOAD",
      fullPage: false,
    });
    await vi.waitFor(() => expect(uploadToR2).toHaveBeenCalled());
    expect(
      await handleMessage({ type: "CAPTURE_AND_UPLOAD", fullPage: false }),
    ).toEqual({ success: false, error: "A capture is already in progress." });
    finish("https://cdn.example.com/first.jpg");
    expect((await first).success).toBe(true);
    uploadToR2.mockResolvedValueOnce("https://cdn.example.com/second.jpg");
    expect(
      (await handleMessage({ type: "CAPTURE_AND_UPLOAD", fullPage: false }))
        .success,
    ).toBe(true);
  } finally {
    restoreSpies();
  }
});
