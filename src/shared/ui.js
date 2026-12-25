import { getVersion } from "./version";

let lastEmitted = "";
let pendingAnnounceFrame = null;

export function t(key, substitutions) {
  return chrome.i18n.getMessage(key, substitutions) || key;
}

export function resolveErrorMessage(response, fallbackKey) {
  if (response?.errorCode) {
    const localized = chrome.i18n.getMessage(response.errorCode);
    if (localized) return localized;
  }
  return response?.error || t(fallbackKey);
}

export function announce(message) {
  const region = document.getElementById("sr-status");
  if (!region) return;
  if (
    pendingAnnounceFrame !== null &&
    typeof cancelAnimationFrame === "function"
  ) {
    cancelAnimationFrame(pendingAnnounceFrame);
    pendingAnnounceFrame = null;
  }
  if (!message) {
    region.textContent = "";
    lastEmitted = "";
    return;
  }
  const text = message === lastEmitted ? `${message}\u00A0` : message;
  lastEmitted = text;
  region.textContent = "";
  if (typeof requestAnimationFrame === "function") {
    pendingAnnounceFrame = requestAnimationFrame(() => {
      pendingAnnounceFrame = null;
      region.textContent = text;
    });
  } else {
    region.textContent = text;
  }
}

export function showStatus(element, message, state = "idle") {
  const target = element.querySelector("[data-status-message]");
  const hadMessage = Boolean(target.textContent);
  target.textContent = message;
  element.dataset.state = message ? state : "";
  if (message) {
    announce(message);
  } else if (hadMessage) {
    announce("");
  }
}

export function applyTheme(theme) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
    if (meta) meta.setAttribute("content", theme);
    try {
      localStorage.setItem("r2shot_theme", theme);
    } catch {
      // Ignore storage failures in sandboxed contexts.
    }
  } else {
    delete document.documentElement.dataset.theme;
    if (meta) meta.setAttribute("content", "light dark");
    try {
      localStorage.removeItem("r2shot_theme");
    } catch {
      // Ignore storage failures in sandboxed contexts.
    }
  }
}

export async function setTheme(theme) {
  await chrome.storage.local.set({ r2shot_theme: theme });
  applyTheme(theme);
}

export async function initUI() {
  for (const [data, attribute] of [
    ["i18n", ""],
    ["i18n-placeholder", "placeholder"],
    ["i18n-title", "title"],
    ["i18n-aria-label", "aria-label"],
  ]) {
    for (const element of document.querySelectorAll(`[data-${data}]`)) {
      const message = t(element.getAttribute(`data-${data}`));
      if (attribute) element.setAttribute(attribute, message);
      else element.textContent = message;
    }
  }
  const localeLang = chrome.i18n.getMessage("htmlLang");
  document.documentElement.lang =
    localeLang || chrome.i18n.getUILanguage().replaceAll("_", "-") || "en";
  for (const element of document.querySelectorAll("[data-version]"))
    element.textContent = `v${getVersion()}`;
  const stored = await chrome.storage.local.get(["r2shot_theme"]);
  applyTheme(stored.r2shot_theme);
  const select = document.getElementById("theme");
  if (select)
    select.value = ["light", "dark"].includes(stored.r2shot_theme)
      ? stored.r2shot_theme
      : "system";
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.r2shot_theme) {
      applyTheme(changes.r2shot_theme.newValue);
      if (select) select.value = changes.r2shot_theme.newValue || "system";
    }
  });
}
