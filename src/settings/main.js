import {
  DEFAULT_R2_CONFIG,
  normalizePublicDomain,
  parseR2Endpoint,
  validateR2Config,
} from "../core/r2-config";
import { clearConfig, loadConfig, saveConfig } from "../core/storage";
import {
  initUI,
  resolveErrorMessage,
  setTheme,
  showStatus,
  t,
} from "../shared/ui";

const keys = [
  "endpoint",
  "bucketName",
  "accessKeyId",
  "secretAccessKey",
  "customDomain",
  "jpgQuality",
  "maxScreens",
];
const hintIds = {
  endpoint: "endpoint-hint",
  customDomain: "domain-hint",
  maxScreens: "maxScreens-hint",
};
const fields = Object.fromEntries(
  keys.map((key) => [key, document.getElementById(key)]),
);
const form = document.getElementById("settings-form");
const saveButton = document.getElementById("save");
const saveStatus = document.getElementById("save-status");
const testButton = document.getElementById("test-connection");
const clearButton = document.getElementById("clear-credentials");
const clearDialog = document.getElementById("clear-dialog");
const confirmClearButton = document.getElementById("confirm-clear");
const cancelClearButton = document.getElementById("cancel-clear");
const toggleSecretButton = document.getElementById("toggle-secret");
const connectionStatus = document.getElementById("connection-status");
const qualityRange = document.getElementById("quality-range");
let testRevision = 0;
let dirty = false;
let saving = false;
let testing = false;

function syncFieldError(key, message) {
  const errorId = `${key}-error`;
  const errorEl = document.getElementById(errorId);
  const field = fields[key];
  errorEl.textContent = message || "";
  const described = [];
  if (hintIds[key]) described.push(hintIds[key]);
  if (message) {
    field.setAttribute("aria-invalid", "true");
    described.push(errorId);
  } else {
    field.removeAttribute("aria-invalid");
  }
  if (described.length > 0) {
    field.setAttribute("aria-describedby", described.join(" "));
  } else {
    field.removeAttribute("aria-describedby");
  }
}

function clearFieldError(key) {
  syncFieldError(key, "");
}

function updateOutputPreview() {
  const domain = normalizePublicDomain(fields.customDomain.value);
  document.getElementById("output-url").textContent =
    `${domain || "images.example.com"}/YYYY-MM-DD/uuid.jpg`;
}

function changed() {
  testRevision++;
  showStatus(connectionStatus, "");
  if (!dirty) {
    dirty = true;
    showStatus(saveStatus, t("unsavedChanges"));
  }
  updateOutputPreview();
}

function normalizeEndpoint() {
  const parsed = parseR2Endpoint(fields.endpoint.value);
  fields.endpoint.value = parsed.endpoint;
  if (parsed.bucketName) {
    fields.bucketName.value = parsed.bucketName;
    clearFieldError("bucketName");
  }
}

function readRawConfig() {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      key === "jpgQuality" || key === "maxScreens"
        ? Number(fields[key].value)
        : fields[key].value.trim(),
    ]),
  );
}

function readConfig() {
  normalizeEndpoint();
  fields.customDomain.value = normalizePublicDomain(fields.customDomain.value);
  return readRawConfig();
}

function resolveFieldError(result, key) {
  const code = result.errorCodes?.[key];
  if (code) {
    const localized = chrome.i18n.getMessage(code);
    if (localized) return localized;
  }
  return result.errors[key] || "";
}

function validate(config) {
  const result = validateR2Config(config);
  for (const key of keys) {
    syncFieldError(key, resolveFieldError(result, key));
  }
  if (!result.valid) {
    const firstInvalid = keys.find((key) => Boolean(result.errors[key]));
    if (firstInvalid) fields[firstInvalid].focus();
  }
  return result.valid;
}

function validateSingleField(key) {
  if (key === "endpoint") normalizeEndpoint();
  if (key === "customDomain") {
    fields.customDomain.value = normalizePublicDomain(
      fields.customDomain.value,
    );
    updateOutputPreview();
  }
  const result = validateR2Config(readRawConfig());
  syncFieldError(key, resolveFieldError(result, key));
}

function setSecretVisible(visible) {
  fields.secretAccessKey.type = visible ? "text" : "password";
  toggleSecretButton.dataset.visible = String(visible);
  toggleSecretButton.querySelector("[data-i18n]").textContent = t(
    visible ? "hide" : "show",
  );
  toggleSecretButton.setAttribute(
    "aria-label",
    t(visible ? "hideSecretAccessKey" : "showSecretAccessKey"),
  );
}

function setActiveNav(targetId) {
  for (const item of document.querySelectorAll("nav a")) {
    const active = item.getAttribute("href") === `#${targetId}`;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "location");
    else item.removeAttribute("aria-current");
  }
}

async function save(event) {
  event.preventDefault();
  if (saving || saveButton.disabled) return;
  const config = readConfig();
  if (!validate(config)) {
    showStatus(saveStatus, t("checkFields"), "error");
    return;
  }
  saving = true;
  saveButton.setAttribute("aria-disabled", "true");
  saveButton.setAttribute("aria-busy", "true");
  showStatus(saveStatus, t("saving"), "working");
  try {
    await saveConfig(config);
    dirty = false;
    showStatus(saveStatus, t("settingsSaved"), "success");
  } catch (error) {
    showStatus(saveStatus, error.message || t("saveFailed"), "error");
  } finally {
    saving = false;
    saveButton.removeAttribute("aria-disabled");
    saveButton.removeAttribute("aria-busy");
  }
}

async function testConnection() {
  if (testing || document.getElementById("settings-fields").disabled) return;
  const config = readConfig();
  if (!validate(config)) {
    showStatus(connectionStatus, t("checkFields"), "error");
    return;
  }
  const revision = ++testRevision;
  testing = true;
  testButton.setAttribute("aria-disabled", "true");
  testButton.setAttribute("aria-busy", "true");
  testButton.querySelector("[data-i18n]").textContent = t("testing");
  showStatus(connectionStatus, t("testing"), "working");
  try {
    const response = await chrome.runtime.sendMessage({
      type: "VERIFY_CONNECTION",
      config,
    });
    if (revision !== testRevision) return;
    if (!response?.success) {
      throw new Error(resolveErrorMessage(response, "connectionError"));
    }
    showStatus(connectionStatus, t("connectionSuccess"), "success");
  } catch (error) {
    if (revision === testRevision)
      showStatus(
        connectionStatus,
        error.message || t("connectionError"),
        "error",
      );
  } finally {
    testing = false;
    testButton.removeAttribute("aria-disabled");
    testButton.removeAttribute("aria-busy");
    testButton.querySelector("[data-i18n]").textContent = t("testConnection");
  }
}

function isUserInvalid(element) {
  try {
    return element.matches(":user-invalid");
  } catch {
    return false;
  }
}

async function performClearCredentials() {
  try {
    await clearConfig();
    form.reset();
    for (const key of keys) {
      fields[key].value = String(DEFAULT_R2_CONFIG[key]);
      clearFieldError(key);
    }
    qualityRange.value = String(DEFAULT_R2_CONFIG.jpgQuality);
    setSecretVisible(false);
    dirty = false;
    testRevision++;
    updateOutputPreview();
    showStatus(connectionStatus, "");
    showStatus(saveStatus, t("credentialsCleared"), "success");
    fields.endpoint.focus();
  } catch (error) {
    showStatus(saveStatus, error.message || t("saveFailed"), "error");
  }
}

function openClearDialog() {
  if (
    saving ||
    testing ||
    document.getElementById("settings-fields").disabled
  ) {
    return;
  }
  if (typeof clearDialog?.showModal === "function") {
    clearDialog.showModal();
  } else if (
    typeof globalThis.confirm === "function" &&
    globalThis.confirm(t("clearCredentialsConfirm"))
  ) {
    void performClearCredentials();
  }
}

async function init() {
  form.addEventListener("submit", save);
  form.addEventListener("input", (event) => {
    changed();
    if (keys.includes(event.target.id)) {
      clearFieldError(event.target.id);
    }
  });
  for (const key of keys) {
    fields[key].addEventListener("blur", () => {
      if (
        fields[key].value.trim() ||
        fields[key].hasAttribute("aria-invalid") ||
        isUserInvalid(fields[key])
      ) {
        validateSingleField(key);
      }
    });
  }
  fields.endpoint.addEventListener("change", normalizeEndpoint);
  qualityRange.addEventListener("input", () => {
    fields.jpgQuality.value = qualityRange.value;
    clearFieldError("jpgQuality");
  });
  fields.jpgQuality.addEventListener("input", () => {
    if (fields.jpgQuality.checkValidity())
      qualityRange.value = fields.jpgQuality.value;
  });
  testButton.addEventListener("click", testConnection);
  clearButton.addEventListener("click", openClearDialog);
  cancelClearButton?.addEventListener("click", () => clearDialog.close());
  confirmClearButton?.addEventListener("click", async () => {
    clearDialog.close();
    await performClearCredentials();
  });
  toggleSecretButton.addEventListener("click", () => {
    setSecretVisible(fields.secretAccessKey.type === "password");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && fields.secretAccessKey.type !== "password") {
      setSecretVisible(false);
    }
  });
  document.getElementById("theme").addEventListener("change", async (event) => {
    try {
      await setTheme(event.target.value);
    } catch (error) {
      showStatus(saveStatus, error.message || t("saveFailed"), "error");
    }
  });
  for (const link of document.querySelectorAll("nav a")) {
    link.addEventListener("click", () => {
      const targetId = link.getAttribute("href")?.slice(1);
      if (targetId) {
        setActiveNav(targetId);
        document.getElementById(targetId)?.focus({ preventScroll: true });
      }
    });
  }
  if (typeof IntersectionObserver === "function") {
    const sections = ["connection", "capture-preferences", "appearance"]
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target.id) setActiveNav(visible.target.id);
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const section of sections) observer.observe(section);
  }
  try {
    await initUI();
    const config = await loadConfig();
    for (const key of keys) fields[key].value = config[key];
    qualityRange.value = config.jpgQuality;
    updateOutputPreview();
    dirty = false;
    document.getElementById("settings-fields").disabled = false;
    saveButton.disabled = false;
  } catch (error) {
    showStatus(saveStatus, error.message || t("loadFailed"), "error");
  }
}

export const ready = init();
