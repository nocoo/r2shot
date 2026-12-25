import { getVersion } from "./version";

let lastAnnouncement = "";
let toggleNonce = false;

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
  if (!message) {
    region.textContent = "";
    lastAnnouncement = "";
    return;
  }
  const text =
    message === lastAnnouncement && toggleNonce ? `${message}\u00A0` : message;
  lastAnnouncement = message;
  toggleNonce = !toggleNonce;
  region.textContent = "";
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      region.textContent = text;
    });
  } else {
    region.textContent = text;
  }
}

export function showStatus(element, message, state = "idle") {
  element.querySelector("[data-status-message]").textContent = message;
  element.dataset.state = message ? state : "";
  if (message) announce(message);
}

export function applyTheme(theme) {
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("r2shot_theme", theme);
    } catch {
      // Ignore storage failures in sandboxed contexts.
    }
  } else {
    delete document.documentElement.dataset.theme;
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
