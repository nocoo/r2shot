import {
  normalizePublicDomain,
  parseR2Endpoint,
  validateR2Config,
} from "../core/r2-config";
import { loadConfig, saveConfig } from "../core/storage";
import { initUI, setTheme, showStatus, t } from "../shared/ui";

const keys = [
  "endpoint",
  "bucketName",
  "accessKeyId",
  "secretAccessKey",
  "customDomain",
  "jpgQuality",
  "maxScreens",
];
const fields = Object.fromEntries(
  keys.map((key) => [key, document.getElementById(key)]),
);
const form = document.getElementById("settings-form");
const saveButton = document.getElementById("save");
const saveStatus = document.getElementById("save-status");
const testButton = document.getElementById("test-connection");
const connectionStatus = document.getElementById("connection-status");
const qualityRange = document.getElementById("quality-range");
let testRevision = 0;

function changed() {
  testRevision++;
  showStatus(saveStatus, t("unsavedChanges"));
  showStatus(connectionStatus, "");
  document.getElementById("output-url").textContent =
    `${fields.customDomain.value || "images.example.com"}/YYYY-MM-DD/uuid.jpg`;
}

function normalizeEndpoint() {
  const parsed = parseR2Endpoint(fields.endpoint.value);
  fields.endpoint.value = parsed.endpoint;
  if (parsed.bucketName) fields.bucketName.value = parsed.bucketName;
}

function readConfig() {
  normalizeEndpoint();
  fields.customDomain.value = normalizePublicDomain(fields.customDomain.value);
  return Object.fromEntries(
    keys.map((key) => [
      key,
      key === "jpgQuality" || key === "maxScreens"
        ? Number(fields[key].value)
        : fields[key].value.trim(),
    ]),
  );
}

function validate(config) {
  const result = validateR2Config(config);
  for (const key of keys) {
    document.getElementById(`${key}-error`).textContent =
      result.errors[key] || "";
    fields[key].setAttribute(
      "aria-invalid",
      String(Boolean(result.errors[key])),
    );
    fields[key].setAttribute("aria-describedby", `${key}-error`);
  }
  if (!result.valid) fields[Object.keys(result.errors)[0]].focus();
  return result.valid;
}

async function save(event) {
  event.preventDefault();
  if (saveButton.disabled) return;
  const config = readConfig();
  if (!validate(config)) {
    showStatus(saveStatus, t("checkFields"), "error");
    return;
  }
  saveButton.disabled = true;
  saveButton.setAttribute("aria-busy", "true");
  showStatus(saveStatus, t("loading"), "working");
  try {
    await saveConfig(config);
    showStatus(saveStatus, t("settingsSaved"), "success");
  } catch (error) {
    showStatus(saveStatus, error.message || t("saveFailed"), "error");
  } finally {
    saveButton.disabled = false;
    saveButton.removeAttribute("aria-busy");
  }
}

async function testConnection() {
  const config = readConfig();
  if (!validate(config)) {
    showStatus(connectionStatus, t("checkFields"), "error");
    return;
  }
  const revision = ++testRevision;
  testButton.disabled = true;
  testButton.setAttribute("aria-busy", "true");
  testButton.querySelector("[data-i18n]").textContent = t("testing");
  showStatus(connectionStatus, t("testing"), "working");
  try {
    const response = await chrome.runtime.sendMessage({
      type: "VERIFY_CONNECTION",
      config,
    });
    if (revision !== testRevision) return;
    if (!response?.success)
      throw new Error(response?.error || t("connectionError"));
    showStatus(connectionStatus, t("connectionSuccess"), "success");
  } catch (error) {
    if (revision === testRevision)
      showStatus(
        connectionStatus,
        error.message || t("connectionError"),
        "error",
      );
  } finally {
    testButton.disabled = false;
    testButton.removeAttribute("aria-busy");
    testButton.querySelector("[data-i18n]").textContent = t("testConnection");
  }
}

async function init() {
  form.addEventListener("submit", save);
  form.addEventListener("input", (event) => {
    if (event.target.id === "theme") return;
    changed();
    if (keys.includes(event.target.id)) {
      document.getElementById(`${event.target.id}-error`).textContent = "";
      event.target.removeAttribute("aria-invalid");
    }
  });
  fields.endpoint.addEventListener("change", normalizeEndpoint);
  qualityRange.addEventListener("input", () => {
    fields.jpgQuality.value = qualityRange.value;
  });
  fields.jpgQuality.addEventListener("input", () => {
    if (fields.jpgQuality.checkValidity())
      qualityRange.value = fields.jpgQuality.value;
  });
  testButton.addEventListener("click", testConnection);
  document
    .getElementById("toggle-secret")
    .addEventListener("click", (event) => {
      const show = fields.secretAccessKey.type === "password";
      fields.secretAccessKey.type = show ? "text" : "password";
      event.currentTarget.querySelector("[data-i18n]").textContent = t(
        show ? "hide" : "show",
      );
      event.currentTarget.setAttribute("aria-pressed", String(show));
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
      for (const item of document.querySelectorAll("nav a"))
        item.classList.toggle("active", item === link);
    });
  }
  try {
    await initUI();
    const config = await loadConfig();
    for (const key of keys) fields[key].value = config[key];
    qualityRange.value = config.jpgQuality;
    document.getElementById("output-url").textContent =
      `${config.customDomain || "images.example.com"}/YYYY-MM-DD/uuid.jpg`;
    document.getElementById("settings-fields").disabled = false;
    saveButton.disabled = false;
  } catch (error) {
    showStatus(saveStatus, error.message || t("loadFailed"), "error");
  }
}

export const ready = init();
