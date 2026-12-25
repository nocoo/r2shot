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
import { R2RequestTimeoutError } from "../core/s3-client";
import * as screenshot from "../core/screenshot";
import * as storage from "../core/storage";
import * as uploader from "../core/uploader";
import type { CaptureAndUploadRequest } from "../types/messages";
import {
  clearCaptureSessionState,
  handleMessage,
  isAuthorizedSender,
  isRestrictedPageUrl,
} from "./message-handler";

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

const sessionStore: Record<string, unknown> = {};
const mockTabsQuery = vi.fn();
const mockTabsGet = vi.fn();

vi.stubGlobal("chrome", {
  runtime: {
    id: "ext-test-id",
    getURL: (path: string) => `chrome-extension://ext-test-id/${path}`,
  },
  storage: {
    session: {
      get: vi.fn(async (keys: string[]) => {
        const out: Record<string, unknown> = {};
        for (const k of keys) {
          if (k in sessionStore) out[k] = sessionStore[k];
        }
        return out;
      }),
      set: vi.fn(async (values: Record<string, unknown>) => {
        Object.assign(sessionStore, values);
      }),
      remove: vi.fn(async (keys: string[]) => {
        for (const k of keys) delete sessionStore[k];
      }),
    },
  },
  tabs: {
    query: mockTabsQuery,
    get: mockTabsGet,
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

describe("sender & restricted URL guards", () => {
  it("authorizes popup.html for capture commands and settings.html for VERIFY_CONNECTION", () => {
    const popupSender = {
      id: "ext-test-id",
      url: "chrome-extension://ext-test-id/popup.html",
    } as chrome.runtime.MessageSender;
    const settingsSender = {
      id: "ext-test-id",
      url: "chrome-extension://ext-test-id/settings.html",
    } as chrome.runtime.MessageSender;
    const externalSender = {
      id: "other-ext",
      url: "https://evil.example.com/",
    } as chrome.runtime.MessageSender;

    expect(
      isAuthorizedSender(popupSender, {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: false,
      }),
    ).toBe(true);
    expect(isAuthorizedSender(popupSender, { type: "CANCEL_CAPTURE" })).toBe(
      true,
    );
    expect(isAuthorizedSender(popupSender, { type: "GET_CAPTURE_STATE" })).toBe(
      true,
    );
    expect(
      isAuthorizedSender(popupSender, { type: "CLEAR_CAPTURE_STATE" }),
    ).toBe(true);
    expect(isAuthorizedSender(popupSender, { type: "VERIFY_CONNECTION" })).toBe(
      false,
    );
    expect(
      isAuthorizedSender(settingsSender, { type: "VERIFY_CONNECTION" }),
    ).toBe(true);
    expect(
      isAuthorizedSender(settingsSender, {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: false,
      }),
    ).toBe(false);
    expect(isAuthorizedSender(externalSender, { type: "CANCEL_CAPTURE" })).toBe(
      false,
    );
    expect(isAuthorizedSender(popupSender, null)).toBe(false);
    expect(isAuthorizedSender(popupSender, { type: "UNKNOWN" })).toBe(false);
    expect(
      isAuthorizedSender(
        { id: "ext-test-id", url: "not-a-url" } as chrome.runtime.MessageSender,
        { type: "CANCEL_CAPTURE" },
      ),
    ).toBe(false);
    expect(
      isAuthorizedSender(
        {
          id: "ext-test-id",
          url: "https://example.com/popup.html",
        } as chrome.runtime.MessageSender,
        { type: "CANCEL_CAPTURE" },
      ),
    ).toBe(false);
    expect(
      isAuthorizedSender(
        {
          id: "ext-test-id",
          url: "chrome-extension://other-ext/popup.html",
        } as chrome.runtime.MessageSender,
        { type: "CANCEL_CAPTURE" },
      ),
    ).toBe(false);
    expect(
      isAuthorizedSender(
        {
          id: "ext-test-id",
          url: "about:blank",
        } as chrome.runtime.MessageSender,
        { type: "CANCEL_CAPTURE" },
      ),
    ).toBe(false);
    const origGetURL = chrome.runtime.getURL;
    chrome.runtime.getURL = () => "file:///";
    try {
      expect(
        isAuthorizedSender(
          {
            id: "ext-test-id",
            url: "file:///popup.html",
          } as chrome.runtime.MessageSender,
          { type: "CANCEL_CAPTURE" },
        ),
      ).toBe(false);
    } finally {
      chrome.runtime.getURL = origGetURL;
    }
  });

  it.each([
    undefined,
    "",
    "not-a-url",
    "chrome://extensions/",
    "chrome-extension://abc/settings.html",
    "chrome-untrusted://media-app/",
    "edge://settings/",
    "devtools://devtools/bundled/inspector.html",
    "about:blank",
    "view-source:https://example.com/",
    "https://chromewebstore.google.com/detail/r2shot/abc",
    "https://chrome.google.com/webstore/category/extensions",
  ])("flags restricted page URL %j", (url) => {
    expect(isRestrictedPageUrl(url)).toBe(true);
  });

  it.each(["https://example.com/article", "http://127.0.0.1:8080/test"])(
    "allows regular web page URL %s",
    (url) => {
      expect(isRestrictedPageUrl(url)).toBe(false);
    },
  );
});

describe("handleMessage", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    for (const k of Object.keys(sessionStore)) delete sessionStore[k];
    mockTabsQuery.mockResolvedValue([
      { id: 42, windowId: 7, active: true, url: "https://example.com/page" },
    ]);
    mockTabsGet.mockResolvedValue({
      id: 42,
      windowId: 7,
      active: true,
      url: "https://example.com/page",
    });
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
      expect(captureVisibleTab).toHaveBeenCalledWith(90, 7, {
        format: "jpeg",
        signal: expect.any(AbortSignal),
      });
      expect(dataUrlToBlob).toHaveBeenCalledWith(fakeDataUrl);
      expect(uploadToR2).toHaveBeenCalledWith(
        baseConfig,
        fakeBlob,
        expect.any(AbortSignal),
      );
      expect(captureFullPage).not.toHaveBeenCalled();
    });

    it("should use explicit tabId and full-page capture when provided", async () => {
      const fullPageRequest: CaptureAndUploadRequest = {
        type: "CAPTURE_AND_UPLOAD",
        fullPage: true,
        tabId: 42,
        windowId: 7,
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
      expect(mockTabsGet).toHaveBeenCalledWith(42);
      expect(captureFullPage).toHaveBeenCalledWith(
        42,
        90,
        5,
        expect.any(AbortSignal),
      );
    });

    it("should return error if config is invalid", async () => {
      loadConfig.mockResolvedValue({ ...baseConfig, endpoint: "" });
      validateR2Config.mockReturnValue({
        valid: false,
        errors: { endpoint: "required" },
        errorCodes: { endpoint: "errEndpointRequired" },
      });

      const result = await handleMessage(request);

      expect(result).toEqual({
        success: false,
        error: "Invalid configuration. Please check settings.",
        errorCode: "errInvalidConfig",
      });
    });

    it("should return restricted page error when tab.url is undefined or restricted in both modes", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      mockTabsQuery.mockResolvedValue([{ id: 42 }]);

      for (const fullPage of [false, true]) {
        const result = await handleMessage({
          type: "CAPTURE_AND_UPLOAD",
          fullPage,
        });
        expect(result).toEqual({
          success: false,
          error:
            "Capture is not available on browser internal or Chrome Web Store pages. Please try on a regular web page.",
          errorCode: "errRestrictedPage",
        });
      }
      expect(captureVisibleTab).not.toHaveBeenCalled();
      expect(captureFullPage).not.toHaveBeenCalled();
    });

    it("should translate browser permission exceptions into errRestrictedPage", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockRejectedValue(
        new Error(
          "Either the '<all_urls>' or 'activeTab' permission is required.",
        ),
      );

      const result = await handleMessage(request);
      expect(result).toMatchObject({
        success: false,
        errorCode: "errRestrictedPage",
      });
    });

    it("should classify timeout, tab-change, and navigation errors with errorCode", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });

      captureFullPage.mockRejectedValueOnce(
        new fullPageScreenshot.CaptureTabChangedError(),
      );
      expect(
        await handleMessage({ type: "CAPTURE_AND_UPLOAD", fullPage: true }),
      ).toMatchObject({ success: false, errorCode: "errTabChanged" });

      captureFullPage.mockRejectedValueOnce(
        new fullPageScreenshot.CapturePageNavigatedError(),
      );
      expect(
        await handleMessage({ type: "CAPTURE_AND_UPLOAD", fullPage: true }),
      ).toMatchObject({ success: false, errorCode: "errPageNavigated" });

      captureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/w==");
      dataUrlToBlob.mockReturnValue(new Blob(["x"]));
      uploadToR2.mockRejectedValueOnce(new R2RequestTimeoutError("timeout"));
      expect(
        await handleMessage({ type: "CAPTURE_AND_UPLOAD", fullPage: false }),
      ).toMatchObject({ success: false, errorCode: "errRequestTimeout" });

      captureFullPage.mockRejectedValueOnce(
        new DOMException("signal timed out", "TimeoutError"),
      );
      expect(
        await handleMessage({ type: "CAPTURE_AND_UPLOAD", fullPage: true }),
      ).toMatchObject({ success: false, errorCode: "errRequestTimeout" });
    });

    it("should return error when no active tab found for full-page capture", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      mockTabsQuery.mockResolvedValue([]);

      const result = await handleMessage({
        type: "CAPTURE_AND_UPLOAD",
        fullPage: true,
      });

      expect(result).toEqual({
        success: false,
        error: "No active tab found",
        errorCode: "errNoActiveTab",
      });
    });

    it("should cancel an in-flight capture via CANCEL_CAPTURE", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockImplementation(
        (_q, _w, opts) =>
          new Promise((_resolve, reject) => {
            opts?.signal?.addEventListener("abort", () =>
              reject(opts.signal?.reason),
            );
          }),
      );

      const pending = handleMessage(request);
      await vi.waitFor(() => expect(captureVisibleTab).toHaveBeenCalled());
      expect(await handleMessage({ type: "CANCEL_CAPTURE" })).toEqual({
        success: true,
      });
      expect(await pending).toEqual({
        success: false,
        error: "Capture cancelled.",
        errorCode: "errCaptureCancelled",
      });
    });

    it("tracks and clears capture session state and cleans up stale working state", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      captureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/w==");
      dataUrlToBlob.mockReturnValue(new Blob(["img"]));
      uploadToR2.mockResolvedValue("https://cdn.example.com/2026-12-25/1.jpg");

      await handleMessage(request);
      const state = await handleMessage({ type: "GET_CAPTURE_STATE" });
      expect(state).toMatchObject({
        success: true,
        state: {
          status: "success",
          url: "https://cdn.example.com/2026-12-25/1.jpg",
        },
      });

      expect(await handleMessage({ type: "CLEAR_CAPTURE_STATE" })).toEqual({
        success: true,
      });
      expect(await handleMessage({ type: "GET_CAPTURE_STATE" })).toMatchObject({
        success: true,
        state: { status: "idle" },
      });

      // Stale working state left over after SW restart is auto-cleared
      sessionStore.r2shot_capture_state = {
        status: "working",
        updatedAt: Date.now(),
      };
      expect(await handleMessage({ type: "GET_CAPTURE_STATE" })).toMatchObject({
        success: true,
        state: { status: "idle" },
      });

      // Expired success state is auto-cleared
      sessionStore.r2shot_capture_state = {
        status: "success",
        url: "https://cdn.example.com/old.jpg",
        updatedAt: Date.now() - 10 * 60 * 1000,
      };
      expect(await handleMessage({ type: "GET_CAPTURE_STATE" })).toMatchObject({
        success: true,
        state: { status: "idle" },
      });

      await clearCaptureSessionState();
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

    it("should classify R2RequestTimeoutError and non-Error rejections", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockRejectedValueOnce(
        new R2RequestTimeoutError("timeout"),
      );
      expect(await handleMessage({ type: "VERIFY_CONNECTION" })).toMatchObject({
        success: false,
        errorCode: "errRequestTimeout",
      });

      verifyR2Connection.mockRejectedValueOnce("string error");
      expect(await handleMessage({ type: "VERIFY_CONNECTION" })).toEqual({
        success: false,
        error: "Unknown error",
      });
    });

    it("should return error when config override is invalid", async () => {
      validateR2Config.mockReturnValue({
        valid: false,
        errors: { endpoint: "required" },
        errorCodes: { endpoint: "errEndpointRequired" },
      });

      const result = await handleMessage({
        type: "VERIFY_CONNECTION",
        config: { ...baseConfig, endpoint: "" },
      });

      expect(result).toEqual({
        success: false,
        error: "Invalid configuration. Please check settings.",
        errorCode: "errInvalidConfig",
      });
      expect(loadConfig).not.toHaveBeenCalled();
    });

    it("should forward errorCode returned by verifyR2Connection", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockResolvedValueOnce({
        ok: false,
        error: "R2 request timed out.",
        errorCode: "errRequestTimeout",
      });
      expect(await handleMessage({ type: "VERIFY_CONNECTION" })).toEqual({
        success: false,
        error: "R2 request timed out.",
        errorCode: "errRequestTimeout",
      });
    });

    it("should fall back to errConnectionFailed when verifyR2Connection omits error message", async () => {
      loadConfig.mockResolvedValue(baseConfig);
      validateR2Config.mockReturnValue({
        valid: true,
        errors: {},
        errorCodes: {},
      });
      verifyR2Connection.mockResolvedValue({ ok: false });

      expect(await handleMessage({ type: "VERIFY_CONNECTION" })).toEqual({
        success: false,
        error: "Connection failed",
        errorCode: "errConnectionFailed",
      });
    });
  });

  describe("unknown & malformed messages", () => {
    it("should reject null or unknown message types safely", async () => {
      expect(
        await handleMessage(null as unknown as CaptureAndUploadRequest),
      ).toEqual({
        success: false,
        error: "Unknown message type",
        errorCode: "errUnknownMessage",
      });
      expect(
        await handleMessage({
          type: "UNKNOWN" as "CAPTURE_AND_UPLOAD",
          fullPage: false,
        }),
      ).toEqual({
        success: false,
        error: "Unknown message type",
        errorCode: "errUnknownMessage",
      });
    });
  });
});

it("rejects concurrent captures and releases the lock when the upload finishes", async () => {
  vi.clearAllMocks();
  mockTabsQuery.mockResolvedValue([
    { id: 42, windowId: 7, active: true, url: "https://example.com/" },
  ]);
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
    ).toEqual({
      success: false,
      error: "A capture is already in progress.",
      errorCode: "errCaptureInProgress",
    });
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
