import { validateR2Config } from "../core/r2-config";
import { loadConfig } from "../core/storage";
import { initUI, resolveErrorMessage, showStatus, t } from "../shared/ui";

const captureForm = document.getElementById("capture-form");
const captureButton = document.getElementById("capture");
const cancelButton = document.getElementById("cancel-capture");
const scope = document.getElementById("capture-scope");
const status = document.getElementById("capture-status");
const result = document.getElementById("result");
const urlInput = document.getElementById("result-url");
const copyButton = document.getElementById("copy");
let configured = false;
let busy = false;
let owningCapture = false;
let copyTimer;
let activeTabId;
let activeWindowId;

function formatPageHost(rawUrl) {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      const path = parsed.pathname === "/" ? "" : parsed.pathname;
      return `${parsed.host}${path}`;
    }
    return parsed.origin !== "null" ? parsed.origin : parsed.protocol;
  } catch {
    return "";
  }
}

function clearRemoteSessionState() {
  return chrome.runtime
    .sendMessage({ type: "CLEAR_CAPTURE_STATE" })
    .catch(() => {});
}

function setBusy(nextBusy) {
  busy = nextBusy;
  if (nextBusy && scope.contains(document.activeElement)) {
    captureButton.focus();
  }
  const restoreFocusToCapture =
    !nextBusy && document.activeElement === cancelButton;
  scope.disabled = nextBusy;
  cancelButton.hidden = !nextBusy;
  if (nextBusy) {
    captureButton.setAttribute("aria-disabled", "true");
    captureButton.setAttribute("aria-busy", "true");
    captureButton.querySelector("[data-i18n]").textContent = t("capturing");
  } else {
    captureButton.removeAttribute("aria-disabled");
    captureButton.removeAttribute("aria-busy");
    captureButton.disabled = !configured;
    captureButton.querySelector("[data-i18n]").textContent = t("captureUpload");
    if (restoreFocusToCapture && !captureButton.hidden) {
      captureButton.focus();
    }
  }
}

function showResult(url) {
  urlInput.value = url;
  result.hidden = false;
  captureButton.hidden = true;
  cancelButton.hidden = true;
  showStatus(status, t("uploadComplete"), "success");
  copyButton.focus();
}

function resetCopy(clearStatus = false) {
  clearTimeout(copyTimer);
  copyButton.querySelector("[data-i18n]").textContent = t("copyUrl");
  delete copyButton.dataset.copied;
  if (clearStatus && status.dataset.state === "success") {
    showStatus(status, "");
  }
}

async function capture(event) {
  event?.preventDefault();
  if (busy || !configured) return;
  owningCapture = true;
  setBusy(true);
  result.hidden = true;
  resetCopy();
  showStatus(status, t("captureWorking"), "working");
  try {
    const payload = {
      type: "CAPTURE_AND_UPLOAD",
      fullPage:
        document.querySelector('[name="scope"]:checked').value === "full",
    };
    if (typeof activeTabId === "number") payload.tabId = activeTabId;
    if (typeof activeWindowId === "number") payload.windowId = activeWindowId;

    const response = await chrome.runtime.sendMessage(payload);
    if (!response?.success) {
      throw new Error(resolveErrorMessage(response, "captureFailed"));
    }
    void clearRemoteSessionState();
    showResult(response.url);
  } catch (error) {
    showStatus(status, error.message || t("captureFailed"), "error");
  } finally {
    owningCapture = false;
    setBusy(false);
  }
}

async function cancelCapture() {
  if (!busy) return;
  try {
    await chrome.runtime.sendMessage({ type: "CANCEL_CAPTURE" });
  } catch {
    // Capture may have already completed or terminated.
  }
}

async function copy() {
  resetCopy();
  try {
    await navigator.clipboard.writeText(urlInput.value);
    copyButton.querySelector("[data-i18n]").textContent = t("copied");
    copyButton.dataset.copied = "true";
    showStatus(status, t("copiedToClipboard"), "success");
    copyTimer = setTimeout(() => resetCopy(true), 2000);
  } catch {
    urlInput.focus();
    urlInput.select();
    showStatus(status, t("copyFailed"), "error");
  }
}

async function readConfig() {
  const config = await loadConfig();
  configured = validateR2Config(config).valid;
  const bucketEl = document.getElementById("bucket");
  bucketEl.textContent = config.bucketName || t("setupRequired");
  bucketEl.title = config.bucketName || "";
  document.getElementById("capture-details").textContent = configured
    ? `JPG ${config.jpgQuality} · ${t("maxScreens")}: ${config.maxScreens}`
    : t("setupHint");
  captureButton.disabled = !configured;
}

function applySessionState(state) {
  if (!state || state.status === "idle") {
    if (busy) {
      setBusy(false);
      showStatus(status, t("errCaptureCancelled"), "error");
    }
    return;
  }
  if (state.status === "working") {
    setBusy(true);
    result.hidden = true;
    showStatus(status, t("captureWorking"), "working");
    return;
  }
  setBusy(false);
  if (state.status === "success" && state.url) {
    void clearRemoteSessionState();
    showResult(state.url);
    return;
  }
  if (state.status === "error") {
    void clearRemoteSessionState();
    showStatus(status, resolveErrorMessage(state, "captureFailed"), "error");
  }
}

async function restoreSessionState() {
  try {
    const response = await chrome.runtime.sendMessage({
      type: "GET_CAPTURE_STATE",
    });
    if (response?.success && response.state) {
      applySessionState(response.state);
    }
  } catch {
    // Ignore when service worker has no session state handler.
  }
}

async function init() {
  document.getElementById("settings").addEventListener("click", async () => {
    try {
      await chrome.runtime.openOptionsPage();
    } catch {
      showStatus(status, t("openSettingsFailed"), "error");
    }
  });
  captureForm.addEventListener("submit", capture);
  cancelButton.addEventListener("click", cancelCapture);
  copyButton.addEventListener("click", copy);
  document.getElementById("new").addEventListener("click", () => {
    result.hidden = true;
    captureButton.hidden = false;
    urlInput.value = "";
    resetCopy();
    showStatus(status, "");
    void clearRemoteSessionState();
    captureButton.focus();
  });
  try {
    await initUI();
    await readConfig();
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (tab) {
      activeTabId = tab.id;
      activeWindowId = tab.windowId;
      const titleEl = document.getElementById("page-title");
      const hostEl = document.getElementById("page-host");
      const titleText = tab.title || t("currentPage");
      const hostText = formatPageHost(tab.url);
      titleEl.textContent = titleText;
      titleEl.title = titleText;
      hostEl.textContent = hostText;
      hostEl.title = hostText;
    }
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.r2config) {
        readConfig().catch((error) =>
          showStatus(status, error.message, "error"),
        );
      }
      if (area === "session" && "r2shot_capture_state" in changes) {
        if (owningCapture) return;
        applySessionState(changes.r2shot_capture_state.newValue);
      }
    });
    await restoreSessionState();
  } catch (error) {
    showStatus(status, error.message || t("loadFailed"), "error");
  }
}

export const ready = init();
