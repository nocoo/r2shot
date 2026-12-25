import { verifyR2Connection } from "../core/connection";
import {
  CapturePageNavigatedError,
  CaptureTabChangedError,
  captureFullPage,
} from "../core/full-page-screenshot";
import { type R2Config, validateR2Config } from "../core/r2-config";
import { R2RequestTimeoutError } from "../core/s3-client";
import { captureVisibleTab, dataUrlToBlob } from "../core/screenshot";
import { loadConfig } from "../core/storage";
import { uploadToR2 } from "../core/uploader";
import type {
  AckResponse,
  BackgroundErrorCode,
  CaptureResponse,
  CaptureSessionState,
  CaptureStateResponse,
  ConnectionResponse,
  ExtensionRequest,
  ExtensionResponse,
} from "../types/messages";

const SESSION_STATE_KEY = "r2shot_capture_state";
const SESSION_TTL_MS = 5 * 60 * 1000;
const CAPTURE_OVERALL_TIMEOUT_MS = 180_000;

const RESTRICTED_PAGE_ERROR =
  "Capture is not available on browser internal or Chrome Web Store pages. Please try on a regular web page.";

let activeCaptureController: AbortController | null = null;

function getSessionStorage(): chrome.storage.StorageArea | undefined {
  return typeof chrome !== "undefined" ? chrome.storage?.session : undefined;
}

export async function clearCaptureSessionState(): Promise<void> {
  const session = getSessionStorage();
  if (!session) return;
  try {
    await session.remove([SESSION_STATE_KEY]);
  } catch {
    // Ignore session storage errors during cleanup
  }
}

async function writeCaptureSessionState(
  state: CaptureSessionState,
): Promise<void> {
  const session = getSessionStorage();
  if (!session) return;
  try {
    await session.set({ [SESSION_STATE_KEY]: state });
  } catch {
    // Session persistence is best-effort recovery for closed popups
  }
}

async function readCaptureSessionState(): Promise<CaptureSessionState> {
  const session = getSessionStorage();
  const idle: CaptureSessionState = { status: "idle", updatedAt: Date.now() };
  if (!session) return idle;
  try {
    const data = await session.get([SESSION_STATE_KEY]);
    const state = data[SESSION_STATE_KEY] as CaptureSessionState | undefined;
    if (!state || typeof state !== "object") return idle;
    if (Date.now() - state.updatedAt > SESSION_TTL_MS) {
      await clearCaptureSessionState();
      return idle;
    }
    if (state.status === "working" && !activeCaptureController) {
      await clearCaptureSessionState();
      return idle;
    }
    return state;
  } catch {
    return idle;
  }
}

export function isAuthorizedSender(
  sender: chrome.runtime.MessageSender | undefined,
  request: unknown,
): boolean {
  if (!request || typeof request !== "object" || !("type" in request)) {
    return false;
  }
  const type = (request as { type?: unknown }).type;
  if (typeof type !== "string") return false;
  if (!sender || sender.id !== chrome.runtime.id || !sender.url) {
    return false;
  }
  let senderUrl: URL;
  let extUrl: URL;
  try {
    senderUrl = new URL(sender.url);
    extUrl = new URL(chrome.runtime.getURL(""));
  } catch {
    return false;
  }
  if (
    senderUrl.protocol !== "chrome-extension:" ||
    extUrl.protocol !== "chrome-extension:" ||
    !senderUrl.host ||
    senderUrl.host !== extUrl.host ||
    (senderUrl.origin !== "null" && senderUrl.origin !== extUrl.origin)
  ) {
    return false;
  }
  if (type === "VERIFY_CONNECTION") {
    return senderUrl.pathname === "/settings.html";
  }
  if (
    type === "CAPTURE_AND_UPLOAD" ||
    type === "CANCEL_CAPTURE" ||
    type === "GET_CAPTURE_STATE" ||
    type === "CLEAR_CAPTURE_STATE"
  ) {
    return senderUrl.pathname === "/popup.html";
  }
  return false;
}

export function isRestrictedPageUrl(url?: string): boolean {
  if (!url) return true;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return true;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "chromewebstore.google.com") {
    return true;
  }
  if (
    host === "chrome.google.com" &&
    parsed.pathname.toLowerCase().startsWith("/webstore")
  ) {
    return true;
  }
  return false;
}

function isPermissionError(err: unknown): boolean {
  return (
    err instanceof Error &&
    /cannot access (?:contents of|a chrome:\/\/|the chrome web store)|extensions gallery cannot be scripted|activeTab.*permission is required|cannot be scripted/i.test(
      err.message,
    )
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function classifyCaptureError(err: unknown): {
  error: string;
  errorCode?: BackgroundErrorCode;
} {
  if (isAbortError(err)) {
    return { error: "Capture cancelled.", errorCode: "errCaptureCancelled" };
  }
  if (err instanceof CaptureTabChangedError) {
    return { error: err.message, errorCode: "errTabChanged" };
  }
  if (err instanceof CapturePageNavigatedError) {
    return { error: err.message, errorCode: "errPageNavigated" };
  }
  if (
    err instanceof R2RequestTimeoutError ||
    (err instanceof DOMException && err.name === "TimeoutError")
  ) {
    return {
      error:
        err instanceof R2RequestTimeoutError
          ? err.message
          : "Capture timed out.",
      errorCode: "errRequestTimeout",
    };
  }
  if (isPermissionError(err)) {
    return { error: RESTRICTED_PAGE_ERROR, errorCode: "errRestrictedPage" };
  }
  return {
    error: err instanceof Error ? err.message : "Unknown error",
  };
}

export async function handleMessage(
  request: ExtensionRequest,
): Promise<ExtensionResponse> {
  if (!request || typeof request !== "object") {
    return {
      success: false,
      error: "Unknown message type",
      errorCode: "errUnknownMessage",
    };
  }
  switch (request.type) {
    case "CAPTURE_AND_UPLOAD":
      return handleCaptureAndUpload(
        Boolean(request.fullPage),
        request.tabId,
        request.windowId,
      );
    case "CANCEL_CAPTURE":
      return handleCancelCapture();
    case "GET_CAPTURE_STATE":
      return handleGetCaptureState();
    case "CLEAR_CAPTURE_STATE":
      await clearCaptureSessionState();
      return { success: true };
    case "VERIFY_CONNECTION":
      return handleVerifyConnection(request.config);
    default:
      return {
        success: false,
        error: "Unknown message type",
        errorCode: "errUnknownMessage",
      };
  }
}

async function resolveTargetTab(
  tabId?: number,
): Promise<chrome.tabs.Tab | undefined> {
  if (typeof tabId === "number") {
    try {
      return await chrome.tabs.get(tabId);
    } catch {
      return undefined;
    }
  }
  if (typeof chrome.tabs?.query === "function") {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tab;
  }
  return undefined;
}

function handleCancelCapture(): AckResponse {
  if (activeCaptureController) {
    activeCaptureController.abort(
      new DOMException("Capture cancelled", "AbortError"),
    );
  }
  return { success: true };
}

async function handleGetCaptureState(): Promise<CaptureStateResponse> {
  const state = await readCaptureSessionState();
  return { success: true, state };
}

async function handleCaptureAndUpload(
  fullPage: boolean,
  requestedTabId?: number,
  requestedWindowId?: number,
): Promise<CaptureResponse> {
  if (activeCaptureController) {
    return {
      success: false,
      error: "A capture is already in progress.",
      errorCode: "errCaptureInProgress",
    };
  }

  const controller = new AbortController();
  activeCaptureController = controller;
  const signal = AbortSignal.any([
    controller.signal,
    AbortSignal.timeout(CAPTURE_OVERALL_TIMEOUT_MS),
  ]);

  try {
    const config = await loadConfig();
    const validation = validateR2Config(config);
    if (!validation.valid) {
      return {
        success: false,
        error: "Invalid configuration. Please check settings.",
        errorCode: "errInvalidConfig",
      };
    }

    const tab = await resolveTargetTab(requestedTabId);
    if (fullPage) {
      if (!tab?.id) {
        return {
          success: false,
          error: "No active tab found",
          errorCode: "errNoActiveTab",
        };
      }
      if (isRestrictedPageUrl(tab.url)) {
        return {
          success: false,
          error: RESTRICTED_PAGE_ERROR,
          errorCode: "errRestrictedPage",
        };
      }
    } else if (tab && isRestrictedPageUrl(tab.url)) {
      return {
        success: false,
        error: RESTRICTED_PAGE_ERROR,
        errorCode: "errRestrictedPage",
      };
    }

    await writeCaptureSessionState({
      status: "working",
      updatedAt: Date.now(),
    });

    let blob: Blob;
    if (fullPage) {
      blob = await captureFullPage(
        tab!.id!,
        config.jpgQuality,
        config.maxScreens,
        signal,
      );
    } else {
      const windowId = tab?.windowId ?? requestedWindowId;
      const dataUrl = await captureVisibleTab(config.jpgQuality, windowId, {
        format: "jpeg",
        signal,
      });
      blob = dataUrlToBlob(dataUrl);
    }

    signal.throwIfAborted();
    const publicUrl = await uploadToR2(config, blob, signal);

    await writeCaptureSessionState({
      status: "success",
      url: publicUrl,
      updatedAt: Date.now(),
    });

    return { success: true, url: publicUrl };
  } catch (err) {
    if (isAbortError(err)) {
      await clearCaptureSessionState();
      return {
        success: false,
        error: "Capture cancelled.",
        errorCode: "errCaptureCancelled",
      };
    }
    const classified = classifyCaptureError(err);
    await writeCaptureSessionState({
      status: "error",
      error: classified.error,
      errorCode: classified.errorCode,
      updatedAt: Date.now(),
    });
    return {
      success: false,
      error: classified.error,
      ...(classified.errorCode ? { errorCode: classified.errorCode } : {}),
    };
  } finally {
    activeCaptureController = null;
  }
}

async function handleVerifyConnection(
  configOverride?: R2Config,
): Promise<ConnectionResponse> {
  try {
    const config = configOverride ?? (await loadConfig());
    const validation = validateR2Config(config);
    if (!validation.valid) {
      return {
        success: false,
        error: "Invalid configuration. Please check settings.",
        errorCode: "errInvalidConfig",
      };
    }

    const result = await verifyR2Connection(config);
    if (result.ok) {
      return { success: true };
    }
    const errorCode =
      result.errorCode ?? (result.error ? undefined : "errConnectionFailed");
    return {
      success: false,
      error: result.error ?? "Connection failed",
      ...(errorCode ? { errorCode } : {}),
    };
  } catch (err) {
    if (err instanceof R2RequestTimeoutError) {
      return {
        success: false,
        error: err.message,
        errorCode: "errRequestTimeout",
      };
    }
    const message = err instanceof Error ? err.message : "Unknown error";
    return { success: false, error: message };
  }
}
