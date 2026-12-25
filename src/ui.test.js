import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "bun:test";
import { readFileSync } from "node:fs";
import { installDomEnv } from "../tests/dom-env";
import { DEFAULT_R2_CONFIG } from "./core/r2-config";

let restoreDom;
beforeAll(() => {
  restoreDom = installDomEnv();
});
afterAll(() => {
  restoreDom?.();
});

const messages = JSON.parse(
  readFileSync("public/_locales/en/messages.json", "utf8"),
);
const config = {
  ...DEFAULT_R2_CONFIG,
  endpoint: "https://test.r2.cloudflarestorage.com",
  bucketName: "my-screenshots",
  accessKeyId: "example-key",
  secretAccessKey: "example-secret",
  customDomain: "images.example.com",
};
const get = (id) => document.getElementById(id);
const text = (id) => get(id).textContent.trim();
const input = (id, value) => {
  get(id).value = value;
  get(id).dispatchEvent(new Event("input", { bubbles: true }));
};
const click = (id) => get(id).click();
const submit = (formId = "settings-form") =>
  get(formId).dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
let stored;
let listeners;
let clipboard;

async function setup(
  kind,
  overrides = {},
  loadError,
  tabs = [
    {
      id: 1,
      windowId: 7,
      url: "https://example.com/article?token=secret#section",
      title: "A useful article",
    },
  ],
) {
  localStorage.clear();
  stored = structuredClone({
    r2config: config,
    r2shot_theme: "light",
    ...overrides,
  });
  listeners = [];
  document.body.innerHTML = readFileSync(
    kind === "popup" ? "popup.html" : "settings.html",
    "utf8",
  )
    .split(/<body[^>]*>/)[1]
    .split("</body>")[0]
    .split("<script")[0];
  const storage = {
    get: vi.fn(async () => {
      if (loadError) throw loadError;
      return structuredClone(stored);
    }),
    set: vi.fn(async (values) => {
      const changes = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key,
          { oldValue: stored[key], newValue: value },
        ]),
      );
      Object.assign(stored, structuredClone(values));
      for (const listener of listeners) listener(changes, "local");
    }),
    remove: vi.fn(async (keys) => {
      const list = Array.isArray(keys) ? keys : [keys];
      const changes = {};
      for (const key of list) {
        changes[key] = { oldValue: stored[key], newValue: undefined };
        delete stored[key];
      }
      for (const listener of listeners) listener(changes, "local");
    }),
  };
  const sendMessage = vi.fn(async (message) => {
    if (message?.type === "GET_CAPTURE_STATE") {
      return { success: true, state: { status: "idle", updatedAt: 0 } };
    }
    if (
      message?.type === "CLEAR_CAPTURE_STATE" ||
      message?.type === "CANCEL_CAPTURE"
    ) {
      return { success: true };
    }
    return {
      success: true,
      url: "https://images.example.com/2026-09-14/shot.jpg",
    };
  });
  vi.stubGlobal("chrome", {
    i18n: {
      getMessage: vi.fn((key) => messages[key]?.message || ""),
      getUILanguage: () => "en-US",
    },
    runtime: {
      getManifest: () => ({ version: "2.1.0" }),
      openOptionsPage: vi.fn().mockResolvedValue(undefined),
      sendMessage,
    },
    storage: {
      local: storage,
      onChanged: { addListener: (listener) => listeners.push(listener) },
    },
    tabs: { query: vi.fn().mockResolvedValue(tabs) },
  });
  clipboard = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: clipboard },
  });
  const module =
    kind === "popup"
      ? await import("./popup/main.js")
      : await import("./settings/main.js");
  await module.ready;
}

beforeEach(() => {
  vi.resetModules();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("lang");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("native popup", () => {
  it("loads existing configuration, sanitized page host, lang and theme", async () => {
    await setup("popup");
    expect(text("bucket")).toBe(config.bucketName);
    expect(text("page-title")).toBe("A useful article");
    expect(text("page-host")).toBe("example.com/article");
    expect(get("capture").disabled).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem("r2shot_theme")).toBe("light");
    expect(document.querySelector("[data-version]").textContent).toBe("v2.1.0");
    expect(get("capture-status").dataset.state).toBeUndefined();
    click("settings");
    expect(chrome.runtime.openOptionsPage).toHaveBeenCalled();
  });

  it("reports openOptionsPage failures without throwing", async () => {
    await setup("popup");
    chrome.runtime.openOptionsPage.mockRejectedValueOnce(new Error("blocked"));
    click("settings");
    await vi.waitFor(() =>
      expect(text("capture-status")).toBe(messages.openSettingsFailed.message),
    );
  });

  it("opens setup without capturing when there are no credentials", async () => {
    await setup("popup", { r2config: undefined });
    expect(get("capture").disabled).toBe(true);
    expect(text("bucket")).toBe(messages.setupRequired.message);
    submit("capture-form");
    expect(
      chrome.runtime.sendMessage.mock.calls.filter(
        ([m]) => m.type === "CAPTURE_AND_UPLOAD",
      ),
    ).toHaveLength(0);
  });

  it.each([false, true])(
    "captures chosen area (fullPage=%s), passes tabId/windowId, and manages focus",
    async (fullPage) => {
      await setup("popup");
      if (fullPage) document.querySelector('[value="full"]').checked = true;
      submit("capture-form");
      await vi.waitFor(() => expect(get("result").hidden).toBe(false));
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        type: "CAPTURE_AND_UPLOAD",
        fullPage,
        tabId: 1,
        windowId: 7,
      });
      expect(get("result-url").value).toBe(
        "https://images.example.com/2026-09-14/shot.jpg",
      );
      expect(document.activeElement).toBe(get("copy"));
      expect(text("sr-status")).toBe(messages.uploadComplete.message);
      click("new");
      expect(get("result").hidden).toBe(true);
      expect(get("capture").hidden).toBe(false);
      expect(get("result-url").value).toBe("");
      expect(document.activeElement).toBe(get("capture"));
    },
  );

  it("uses aria-disabled during capture, prevents duplicates, and supports cancel", async () => {
    await setup("popup");
    let finish;
    chrome.runtime.sendMessage.mockImplementation((message) => {
      if (message.type === "CAPTURE_AND_UPLOAD") {
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
      return Promise.resolve({ success: true });
    });
    submit("capture-form");
    submit("capture-form");
    expect(
      chrome.runtime.sendMessage.mock.calls.filter(
        ([m]) => m.type === "CAPTURE_AND_UPLOAD",
      ),
    ).toHaveLength(1);
    expect(get("capture-scope").disabled).toBe(true);
    expect(get("capture").disabled).toBe(false);
    expect(get("capture").getAttribute("aria-disabled")).toBe("true");
    expect(get("capture").getAttribute("aria-busy")).toBe("true");
    expect(get("cancel-capture").hidden).toBe(false);
    expect(get("capture-status").dataset.state).toBe("working");
    expect(get("capture").querySelector("[data-i18n]").textContent).toBe(
      messages.capturing.message,
    );

    click("cancel-capture");
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: "CANCEL_CAPTURE",
    });

    finish({
      success: false,
      error: "Capture cancelled.",
      errorCode: "errCaptureCancelled",
    });
    await vi.waitFor(() => expect(get("capture-scope").disabled).toBe(false));
    expect(get("cancel-capture").hidden).toBe(true);
    expect(get("capture").hasAttribute("aria-busy")).toBe(false);
    expect(get("capture").hasAttribute("aria-disabled")).toBe(false);
    expect(text("capture-status")).toBe(messages.errCaptureCancelled.message);
  });

  it("recovers a completed capture from session state when reopened", async () => {
    await setup("popup");
    for (const listener of listeners) {
      listener(
        {
          r2shot_capture_state: {
            newValue: {
              status: "success",
              url: "https://images.example.com/recovered.jpg",
              updatedAt: Date.now(),
            },
          },
        },
        "session",
      );
    }
    expect(get("result").hidden).toBe(false);
    expect(get("result-url").value).toBe(
      "https://images.example.com/recovered.jpg",
    );
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: "CLEAR_CAPTURE_STATE",
    });
  });

  it.each([{ success: false, error: "Upload denied" }, undefined])(
    "shows failed responses without a success URL",
    async (response) => {
      await setup("popup");
      chrome.runtime.sendMessage.mockResolvedValueOnce(response);
      submit("capture-form");
      await vi.waitFor(() =>
        expect(get("capture-status").dataset.state).toBe("error"),
      );
      expect(get("result").hidden).toBe(true);
      expect(get("capture").disabled).toBe(false);
    },
  );

  it("surfaces a rejected message and allows retry", async () => {
    await setup("popup");
    chrome.runtime.sendMessage.mockRejectedValueOnce(new Error("Disconnected"));
    submit("capture-form");
    await vi.waitFor(() => expect(text("capture-status")).toBe("Disconnected"));
    submit("capture-form");
    await vi.waitFor(() => expect(get("result").hidden).toBe(false));
  });

  it("reports copied after clipboard success, re-announces duplicates, then clears feedback", async () => {
    await setup("popup");
    submit("capture-form");
    await vi.waitFor(() => expect(get("result").hidden).toBe(false));
    vi.useFakeTimers();
    click("copy");
    await vi.waitFor(() => expect(text("copy")).toBe(messages.copied.message));
    expect(clipboard).toHaveBeenCalledWith(get("result-url").value);
    expect(get("copy").dataset.copied).toBe("true");
    const firstAnnounce = get("sr-status").textContent;
    click("copy");
    await vi.waitFor(() =>
      expect(get("sr-status").textContent).not.toBe(firstAnnounce),
    );
    await vi.advanceTimersByTimeAsync(2100);
    expect(text("copy")).toBe(messages.copyUrl.message);
    expect(get("copy").dataset.copied).toBeUndefined();
    expect(get("capture-status").dataset.state).toBe("");
  });

  it("clears copied feedback when starting over or a later copy fails", async () => {
    await setup("popup");
    submit("capture-form");
    await vi.waitFor(() => expect(get("result").hidden).toBe(false));
    click("copy");
    await vi.waitFor(() => expect(get("copy").dataset.copied).toBe("true"));
    clipboard.mockRejectedValueOnce(new Error("Denied"));
    click("copy");
    await vi.waitFor(() =>
      expect(get("capture-status").dataset.state).toBe("error"),
    );
    expect(get("copy").dataset.copied).toBeUndefined();
    click("new");
    expect(get("capture-status").dataset.state).toBe("");
    expect(text("copy")).toBe(messages.copyUrl.message);
  });

  it("selects the URL for manual copying when clipboard access is denied", async () => {
    await setup("popup");
    submit("capture-form");
    await vi.waitFor(() => expect(get("result").hidden).toBe(false));
    clipboard.mockRejectedValueOnce(new Error("Denied"));
    click("copy");
    await vi.waitFor(() =>
      expect(text("capture-status")).toBe(messages.copyFailed.message),
    );
    expect(document.activeElement).toBe(get("result-url"));
    expect(text("copy")).toBe(messages.copyUrl.message);
  });

  it("updates its destination and theme when settings change", async () => {
    await setup("popup");
    await chrome.storage.local.set({
      r2config: { ...config, bucketName: "new-bucket" },
      r2shot_theme: "dark",
    });
    await vi.waitFor(() => expect(text("bucket")).toBe("new-bucket"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await chrome.storage.local.set({ r2shot_theme: "system" });
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("reports configuration loading failures", async () => {
    await setup("popup", {}, new Error("Storage unavailable"));
    expect(text("capture-status")).toBe("Storage unavailable");
    expect(get("capture").disabled).toBe(true);
  });
});

describe("native settings", () => {
  it("loads the existing schema and shows the manifest version", async () => {
    await setup("settings");
    expect(get("endpoint").value).toBe(config.endpoint);
    expect(get("secretAccessKey").value).toBe(config.secretAccessKey);
    expect(get("maxScreens").value).toBe("5");
    expect(document.querySelector("[data-version]").textContent).toBe("v2.1.0");
  });

  it("announces unsaved changes only once per dirty transition", async () => {
    await setup("settings");
    input("bucketName", "first-edit");
    expect(text("save-status")).toBe(messages.unsavedChanges.message);
    get("sr-status").textContent = "marker";
    input("bucketName", "second-edit");
    expect(get("sr-status").textContent).toBe("marker");
  });

  it("parses a pasted endpoint, clears bucket error, and saves normalized settings", async () => {
    await setup("settings");
    input("bucketName", "");
    submit();
    expect(text("bucketName-error").length).toBeGreaterThan(0);

    input("endpoint", " https://new.r2.cloudflarestorage.com/new-bucket/ ");
    get("endpoint").dispatchEvent(new Event("change"));
    expect(get("endpoint").value).toBe("https://new.r2.cloudflarestorage.com");
    expect(get("bucketName").value).toBe("new-bucket");
    expect(text("bucketName-error")).toBe("");

    input("customDomain", "https://shots.example.com/");
    submit();
    await vi.waitFor(() =>
      expect(stored.r2config.customDomain).toBe("shots.example.com"),
    );
    expect(stored.r2config.secretAccessKey).toBe(config.secretAccessKey);
    await vi.waitFor(() =>
      expect(text("save-status")).toBe(messages.settingsSaved.message),
    );
  });

  it("focuses the first invalid field in DOM order and syncs aria-describedby tokens", async () => {
    await setup("settings");
    input("bucketName", "");
    input("accessKeyId", "");
    submit();
    expect(document.activeElement).toBe(get("bucketName"));
    expect(get("bucketName").getAttribute("aria-describedby")).toBe(
      "bucketName-error",
    );
    expect(get("endpoint").getAttribute("aria-describedby")).toBe(
      "endpoint-hint",
    );
    input("endpoint", "not-a-url");
    submit();
    expect(get("endpoint").getAttribute("aria-describedby")).toBe(
      "endpoint-hint endpoint-error",
    );
    input("endpoint", "https://abc.r2.cloudflarestorage.com");
    expect(get("endpoint").getAttribute("aria-describedby")).toBe(
      "endpoint-hint",
    );
  });

  it.each([
    ["jpgQuality", "0"],
    ["jpgQuality", "101"],
    ["jpgQuality", "1.5"],
    ["maxScreens", ""],
    ["maxScreens", "101"],
    ["endpoint", "not-a-url"],
    ["endpoint", "https://localhost"],
    ["customDomain", "http://insecure.example.com"],
    ["bucketName", ".."],
  ])(
    "rejects invalid %s=%s without overwriting saved settings",
    async (key, value) => {
      await setup("settings");
      input(key, value);
      submit();
      await vi.waitFor(() =>
        expect(text(`${key}-error`).length).toBeGreaterThan(0),
      );
      expect(stored.r2config).toEqual(config);
      expect(get(key).getAttribute("aria-invalid")).toBe("true");
    },
  );

  it("validates a field on blur and clears jpgQuality error when range slider moves", async () => {
    await setup("settings");
    input("jpgQuality", "101");
    get("jpgQuality").dispatchEvent(new Event("blur"));
    expect(text("jpgQuality-error")).toBe(messages.errJpgQualityRange.message);

    input("quality-range", "72");
    expect(get("jpgQuality").value).toBe("72");
    expect(text("jpgQuality-error")).toBe("");
    expect(get("jpgQuality").hasAttribute("aria-invalid")).toBe(false);

    input("jpgQuality", "100");
    expect(get("quality-range").value).toBe("100");
    input("maxScreens", "1");
    submit();
    await vi.waitFor(() => expect(stored.r2config.maxScreens).toBe(1));
    expect(stored.r2config.jpgQuality).toBe(100);
  });

  it("reveals and hides the secret cleanly and auto-hides when tab becomes hidden", async () => {
    await setup("settings");
    expect(get("secretAccessKey").type).toBe("password");
    expect(get("toggle-secret").hasAttribute("aria-pressed")).toBe(false);
    click("toggle-secret");
    expect(get("secretAccessKey").type).toBe("text");
    expect(get("toggle-secret").dataset.visible).toBe("true");
    expect(get("toggle-secret").getAttribute("aria-label")).toBe(
      messages.hideSecretAccessKey.message,
    );

    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(get("secretAccessKey").type).toBe("password");
    expect(get("toggle-secret").dataset.visible).toBe("false");
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
  });

  it("shows accessible saving state with aria-disabled and preserves action icons", async () => {
    await setup("settings");
    let finish;
    chrome.storage.local.set.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    submit();
    expect(get("save").disabled).toBe(false);
    expect(get("save").getAttribute("aria-disabled")).toBe("true");
    expect(get("save").getAttribute("aria-busy")).toBe("true");
    expect(get("save-status").dataset.state).toBe("working");
    expect(text("save-status")).toBe(messages.saving.message);
    submit();
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(1);
    finish();
    await vi.waitFor(() =>
      expect(get("save").hasAttribute("aria-disabled")).toBe(false),
    );
    expect(get("save").hasAttribute("aria-busy")).toBe(false);
    expect(get("save-status").dataset.state).toBe("success");
    expect(get("save").querySelector('[data-lucide="save"]')).not.toBeNull();
  });

  it("clears saved credentials via clear-credentials button", async () => {
    await setup("settings");
    click("clear-credentials");
    await vi.waitFor(() => expect(get("endpoint").value).toBe(""));
    expect(stored.r2config).toBeUndefined();
    expect(get("secretAccessKey").value).toBe("");
    expect(text("save-status")).toBe(messages.credentialsCleared.message);
    expect(document.activeElement).toBe(get("endpoint"));
  });

  it("tests unsaved connection fields without persisting them", async () => {
    await setup("settings");
    input("bucketName", "unsaved-bucket");
    click("test-connection");
    await vi.waitFor(() =>
      expect(text("connection-status")).toBe(
        messages.connectionSuccess.message,
      ),
    );
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: "VERIFY_CONNECTION",
      config: { ...config, bucketName: "unsaved-bucket" },
    });
    expect(stored.r2config.bucketName).toBe(config.bucketName);
  });

  it("invalidates a pending connection test when credentials are edited", async () => {
    await setup("settings");
    let finish;
    chrome.runtime.sendMessage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    click("test-connection");
    expect(get("test-connection").getAttribute("aria-busy")).toBe("true");
    expect(get("test-connection").getAttribute("aria-disabled")).toBe("true");
    expect(get("connection-status").dataset.state).toBe("working");
    input("secretAccessKey", "a-different-secret");
    finish({ success: true });
    await vi.waitFor(() =>
      expect(get("test-connection").hasAttribute("aria-busy")).toBe(false),
    );
    expect(text("connection-status")).toBe("");
  });

  it("shows failed connection results", async () => {
    await setup("settings");
    chrome.runtime.sendMessage.mockResolvedValueOnce({
      success: false,
      error: "Forbidden",
    });
    click("test-connection");
    await vi.waitFor(() => expect(text("connection-status")).toBe("Forbidden"));
    expect(get("test-connection").hasAttribute("aria-disabled")).toBe(false);
  });

  it("does not test invalid configuration", async () => {
    await setup("settings");
    input("accessKeyId", "");
    click("test-connection");
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(text("connection-status")).toBe(messages.checkFields.message);
  });

  it("surfaces failed storage writes without claiming settings were saved", async () => {
    await setup("settings");
    chrome.storage.local.set.mockRejectedValueOnce(new Error("Storage full"));
    submit();
    await vi.waitFor(() => expect(text("save-status")).toBe("Storage full"));
    expect(get("save").hasAttribute("aria-disabled")).toBe(false);
  });

  it("saves the independent theme and syncs sidebar aria-current", async () => {
    await setup("settings");
    input("theme", "dark");
    get("theme").dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(stored.r2shot_theme).toBe("dark"));
    expect(text("save-status")).not.toBe(messages.unsavedChanges.message);
    expect(document.documentElement.dataset.theme).toBe("dark");
    await chrome.storage.local.set({ r2shot_theme: "system" });
    expect(get("theme").value).toBe("system");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    const appearanceLink = document.querySelector('a[href="#appearance"]');
    appearanceLink.click();
    expect(appearanceLink.classList.contains("active")).toBe(true);
    expect(appearanceLink.getAttribute("aria-current")).toBe("location");
    expect(
      document
        .querySelector('a[href="#connection"]')
        .hasAttribute("aria-current"),
    ).toBe(false);
  });

  it("keeps the form disabled after a storage load failure", async () => {
    await setup("settings", {}, new Error("Storage unavailable"));
    expect(get("settings-fields").disabled).toBe(true);
    expect(get("save").disabled).toBe(true);
    expect(text("save-status")).toBe("Storage unavailable");
  });
});

describe("browser and storage edge cases", () => {
  for (const [label, tabs] of [
    ["empty list", []],
    ["blank tab metadata", [{ id: 1, title: "", url: "" }]],
    [
      "non-http URL",
      [{ id: 1, title: "Extensions", url: "chrome://extensions" }],
    ],
  ]) {
    it(`handles unavailable or special page context (${label})`, async () => {
      await setup("popup", {}, undefined, tabs);
      expect(text("page-title").length).toBeGreaterThan(0);
    });
  }

  it("uses the system theme and defaults for a fresh install", async () => {
    await setup("settings", { r2shot_theme: undefined, r2config: undefined });
    expect(get("theme").value).toBe("system");
    expect(get("jpgQuality").value).toBe("90");
    expect(text("output-url")).toContain("images.example.com");
    for (const listener of listeners)
      listener({ r2shot_theme: { newValue: undefined } }, "sync");
    for (const listener of listeners)
      listener({ r2shot_theme: { newValue: undefined } }, "local");
    const { t } = await import("./shared/ui");
    chrome.i18n.getMessage.mockReturnValueOnce("");
    expect(t("missingTranslation")).toBe("missingTranslation");
  });

  it("shows later storage failures when the popup refreshes configuration", async () => {
    await setup("popup");
    chrome.storage.local.get.mockRejectedValueOnce(
      new Error("Storage unavailable"),
    );
    await chrome.storage.local.set({
      r2config: { ...config, bucketName: "next" },
    });
    await vi.waitFor(() =>
      expect(text("capture-status")).toBe("Storage unavailable"),
    );
  });

  it("handles a browser message failure with no error text", async () => {
    await setup("popup");
    chrome.runtime.sendMessage.mockRejectedValueOnce(new Error(""));
    submit("capture-form");
    await vi.waitFor(() =>
      expect(text("capture-status")).toBe(messages.captureFailed.message),
    );
  });

  it.each(["popup", "settings"])(
    "shows a useful default for an empty load error in %s",
    async (kind) => {
      await setup(kind, {}, new Error(""));
      expect(text(kind === "popup" ? "capture-status" : "save-status")).toBe(
        messages.loadFailed.message,
      );
      if (kind === "settings") {
        submit();
        expect(chrome.storage.local.set).not.toHaveBeenCalled();
      }
    },
  );

  it("handles an empty save error and a failed theme update", async () => {
    await setup("settings");
    chrome.storage.local.set.mockRejectedValueOnce(new Error(""));
    submit();
    await vi.waitFor(() =>
      expect(text("save-status")).toBe(messages.saveFailed.message),
    );
    chrome.storage.local.set.mockRejectedValueOnce(
      new Error("Theme write failed"),
    );
    get("theme").value = "dark";
    get("theme").dispatchEvent(new Event("change"));
    await vi.waitFor(() =>
      expect(text("save-status")).toBe("Theme write failed"),
    );
    chrome.storage.local.set.mockRejectedValueOnce(new Error(""));
    get("theme").dispatchEvent(new Event("change"));
    await vi.waitFor(() =>
      expect(text("save-status")).toBe(messages.saveFailed.message),
    );
  });

  it.each([undefined, { success: false }])(
    "handles a connection response without details",
    async (response) => {
      await setup("settings");
      chrome.runtime.sendMessage.mockResolvedValueOnce(response);
      click("test-connection");
      await vi.waitFor(() =>
        expect(text("connection-status")).toBe(
          messages.connectionError.message,
        ),
      );
    },
  );

  it("ignores a failed stale connection test", async () => {
    await setup("settings");
    let reject;
    chrome.runtime.sendMessage.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    click("test-connection");
    input("bucketName", "changed-bucket");
    reject(new Error("Old credentials rejected"));
    await vi.waitFor(() =>
      expect(get("test-connection").hasAttribute("aria-busy")).toBe(false),
    );
    expect(text("connection-status")).toBe("");
  });

  it("clears a validation error when the field is edited", async () => {
    await setup("settings");
    input("customDomain", "");
    submit();
    expect(text("customDomain-error")).not.toBe("");
    input("customDomain", "cdn.example.com");
    expect(text("customDomain-error")).toBe("");
    expect(get("customDomain").hasAttribute("aria-invalid")).toBe(false);
  });
});
