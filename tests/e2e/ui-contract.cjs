const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

function inspectUI() {
  // Basalt v3.8.0 7-tier canonical font scale at 16px root
  const BASALT_SIZES = ["11px", "12px", "13px", "14px", "15px", "18px", "24px"];
  const visible = (element) => {
    if (element.closest(".visually-hidden")) return false;
    return (
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== "hidden"
    );
  };
  const violations = [...document.querySelectorAll("body, body *")]
    .filter(
      (element) =>
        element.namespaceURI === "http://www.w3.org/1999/xhtml" &&
        !element.matches("script, style, template, dialog") &&
        visible(element) &&
        (element.matches("input, select") ||
          [...element.childNodes].some(
            (node) =>
              node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
          )),
    )
    .flatMap((element) => {
      const size = getComputedStyle(element).fontSize;
      return BASALT_SIZES.includes(size)
        ? []
        : [{ element: element.id || element.tagName, size }];
    });
  const buttons = [...document.querySelectorAll("button")]
    .filter(visible)
    .map((element) => ({
      id: element.id,
      size: getComputedStyle(element).fontSize,
      expected: element.classList.contains("btn-sm") ? "13px" : "14px",
      textTransform: getComputedStyle(element).textTransform,
      icons: [...element.querySelectorAll("svg")].filter(visible).length,
    }));
  const statuses = [...document.querySelectorAll(".status")]
    .filter(visible)
    .map((element) => ({
      id: element.id,
      icons: [...element.querySelectorAll("svg")].filter(visible).length,
    }));
  const icons = [...document.querySelectorAll("svg")].filter(visible);
  return {
    violations,
    buttons,
    statuses,
    iconsValid: icons.every((element) => {
      const style = getComputedStyle(element);
      return (
        Boolean(element.dataset.lucide) &&
        element.getAttribute("viewBox") === "0 0 24 24" &&
        element.getAttribute("aria-hidden") === "true" &&
        ["14px", "16px"].includes(style.width)
      );
    }),
    overflow: document.documentElement.scrollWidth > innerWidth,
  };
}

async function verifyUI(page, label) {
  const result = await page.evaluate(inspectUI);
  assert.deepEqual(result.violations, [], `${label}: Basalt typography`);
  assert.equal(result.overflow, false, `${label}: horizontal overflow`);
  assert.equal(result.iconsValid, true, `${label}: official icon attributes`);
  for (const button of result.buttons) {
    assert.equal(button.size, button.expected, `${label}: ${button.id} size`);
    assert.equal(
      button.textTransform,
      "none",
      `${label}: ${button.id} Basalt non-uppercase button`,
    );
    assert.equal(button.icons, 1, `${label}: ${button.id} visible icon`);
  }
  for (const status of result.statuses)
    assert.equal(status.icons, 1, `${label}: ${status.id} visible status icon`);
}

async function verifyContrast(page, theme) {
  await page.mouse.move(0, 0);
  const colors = await page.evaluate(() => {
    const resolve = (value) => {
      const probe = document.createElement("span");
      probe.style.color = value;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    const primaryBtn = document.querySelector(".btn-primary");
    return {
      primary: resolve("var(--primary)"),
      primaryHover: resolve("var(--primary-hover)"),
      primaryBg: getComputedStyle(primaryBtn).backgroundColor,
      primaryLabel: getComputedStyle(primaryBtn).color,
      link: resolve("var(--link)"),
      danger: resolve("var(--danger)"),
      mutedFg: resolve("var(--muted-fg)"),
      controlBorder: resolve("var(--control-border)"),
      controlFill: resolve("var(--control-fill)"),
      card: resolve("var(--card)"),
      secondary: resolve("var(--secondary)"),
    };
  });
  const luminance = (color) => {
    const channels = color.startsWith("color(srgb")
      ? color
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
      : color
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((value) => Number(value) / 255);
    return channels.reduce(
      (sum, value, index) =>
        sum +
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) *
          [0.2126, 0.7152, 0.0722][index],
      0,
    );
  };
  const ratio = (a, b) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  for (const [foreground, background] of [
    ["primaryLabel", "primary"],
    ["primaryLabel", "primaryHover"],
    ["primaryLabel", "primaryBg"],
    ["link", "card"],
    ["link", "secondary"],
    ["mutedFg", "card"],
    ["mutedFg", "secondary"],
  ]) {
    assert(
      ratio(colors[foreground], colors[background]) >= 4.5,
      `${theme}: ${foreground}/${background} text contrast`,
    );
  }
  assert(
    ratio(colors.controlBorder, colors.controlFill) >= 3.0,
    `${theme}: control border non-text contrast >= 3:1`,
  );
  assert(
    ratio(colors.danger, colors.controlFill) >= 3.0 &&
      ratio(colors.danger, colors.secondary) >= 3.0,
    `${theme}: invalid input border non-text contrast >= 3:1`,
  );
  assert(
    ratio(colors.link, colors.secondary) >= 3.0 &&
      ratio(colors.link, colors.card) >= 3.0,
    `${theme}: accent/active indicator non-text contrast >= 3:1`,
  );
}

async function runUIContract({
  browser,
  extensionId,
  settings,
  content,
  output,
  root,
}) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const url = `chrome-extension://${extensionId}/popup.html`;
  try {
    await page.setViewport({ width: 360, height: 600 });
    await page.goto(url);
    await page.waitForSelector("#capture:not([disabled])");
    await page.evaluate(() => {
      chrome.runtime.sendMessage = (message) => {
        if (message?.type === "CAPTURE_AND_UPLOAD") {
          return new Promise((resolve) => {
            window.finishCapture = resolve;
          });
        }
        return Promise.resolve({ success: true });
      };
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async () => {} },
      });
    });
    await page.focus('[name="scope"][value="visible"]');
    await page.keyboard.press("ArrowRight");
    assert.equal(
      await page.$eval('[name="scope"]:checked', (element) => element.value),
      "full",
    );
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      await verifyUI(page, `Popup ${theme} ready`);
      await verifyContrast(page, theme);
    }
    await page.click("#capture");
    assert.equal(
      await page.$eval("#capture", (element) =>
        element.getAttribute("aria-busy"),
      ),
      "true",
    );
    assert.equal(
      await page.$eval("#cancel-capture", (element) => element.hidden),
      false,
    );
    await verifyUI(page, "Popup pending");
    await page.screenshot({
      path: path.join(output, "r2shot-popup-working.png"),
    });
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
    ]);
    assert.equal(
      await page.$eval(
        ".busy-icon",
        (element) => getComputedStyle(element).animationName,
      ),
      "none",
    );
    await page.evaluate(() =>
      window.finishCapture({ success: false, error: "Upload denied" }),
    );
    await page.waitForFunction(
      () => document.getElementById("capture-status").dataset.state === "error",
    );
    await verifyUI(page, "Popup failed");
    await page.screenshot({
      path: path.join(output, "r2shot-popup-error.png"),
    });
    await page.click("#capture");
    await page.evaluate(() =>
      window.finishCapture({
        success: true,
        url: "https://images.example.com/example.jpg",
      }),
    );
    await page.waitForFunction(() => !document.getElementById("result").hidden);
    await page.click("#copy");
    await page.waitForFunction(
      () => document.getElementById("copy").dataset.copied === "true",
    );
    await verifyUI(page, "Popup copied");
    for (const locale of await fs.readdir(path.join(root, "public/_locales"))) {
      const messages = JSON.parse(
        await fs.readFile(
          path.join(root, "public/_locales", locale, "messages.json"),
          "utf8",
        ),
      );
      await page.evaluate((messages) => {
        for (const element of document.querySelectorAll("[data-i18n]"))
          element.textContent = messages[element.dataset.i18n].message;
        document.querySelector("[data-status-message]").textContent =
          messages.uploadComplete.message;
      }, messages);
      await verifyUI(page, `Popup ${locale}`);
      assert(
        await page.$eval(
          "body",
          (element) => element.getBoundingClientRect().height <= 600,
        ),
        `${locale}: compact result height`,
      );
    }
    for (const theme of ["light", "dark"]) {
      await settings.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      await verifyContrast(settings, theme);
      await settings.focus("#endpoint");
      await settings.keyboard.press("Tab");
      const focusedOutline = await settings.evaluate(() => {
        const active = document.activeElement;
        const style = getComputedStyle(active);
        return {
          id: active?.id,
          outlineWidth: style.outlineWidth,
          outlineStyle: style.outlineStyle,
        };
      });
      assert.equal(
        focusedOutline.id,
        "bucketName",
        `Settings ${theme}: Tab moved focus to #bucketName`,
      );
      assert.equal(
        focusedOutline.outlineStyle,
        "solid",
        `Settings ${theme}: keyboard :focus-visible renders solid outline on inputs`,
      );
      assert.equal(
        focusedOutline.outlineWidth,
        "2px",
        `Settings ${theme}: keyboard :focus-visible renders 2px outline on inputs`,
      );
      for (const width of [1280, 860, 390]) {
        await settings.setViewport({ width, height: 900 });
        await verifyUI(settings, `Settings ${theme} ${width}`);
      }
      assert.notEqual(
        await settings.$eval(
          ".sidebar-footer",
          (element) => getComputedStyle(element).display,
        ),
        "none",
        `Settings ${theme} 390px keeps footer visible`,
      );
    }
    for (const locale of await fs.readdir(path.join(root, "public/_locales"))) {
      const messages = JSON.parse(
        await fs.readFile(
          path.join(root, "public/_locales", locale, "messages.json"),
          "utf8",
        ),
      );
      await settings.evaluate((messages) => {
        for (const element of document.querySelectorAll("[data-i18n]"))
          element.textContent = messages[element.dataset.i18n].message;
        document.querySelector(
          "#save-status [data-status-message]",
        ).textContent = messages.settingsSaved.message;
      }, messages);
      await verifyUI(settings, `Settings ${locale} 390px`);
    }
    await settings.setViewport({ width: 390, height: 900 });
    await settings.screenshot({
      path: path.join(output, "r2shot-settings-mobile-dark.png"),
      fullPage: true,
    });
    await settings.setViewport({ width: 1280, height: 800 });
    const control = await browser.target().createCDPSession();
    try {
      await content.bringToFront();
      const { targetInfos } = await control.send("Target.getTargets", {
        filter: [{ type: "tab" }],
      });
      const tab = targetInfos.find((target) => target.url === content.url());
      await control.send("Extensions.triggerAction", {
        id: extensionId,
        targetId: tab.targetId,
      });
      const target = await browser.waitForTarget(
        (target) =>
          target.type() === "page" &&
          target.url() === url &&
          target !== page.target(),
      );
      const native = await target.asPage();
      native.on("pageerror", (error) => errors.push(error.message));
      try {
        await native.waitForSelector("#capture:not([disabled])");
        await native.waitForFunction(
          () => innerWidth === 360 && innerHeight > 300 && innerHeight <= 600,
        );
        await verifyUI(native, "Native toolbar popup");
        assert.equal(
          await native.$eval(
            ".status",
            (element) => getComputedStyle(element).display,
          ),
          "none",
        );
        assert.equal(
          await native.$eval(
            "[data-version]",
            (element) => element.textContent,
          ),
          `v${require(path.join(root, "package.json")).version}`,
        );
        await native.screenshot({
          path: path.join(output, "r2shot-popup-native-dark.png"),
        });
        await native.evaluate(() => {
          chrome.runtime.sendMessage = (message) => {
            if (message?.type === "CAPTURE_AND_UPLOAD") {
              return new Promise((resolve) => {
                window.finishCapture = resolve;
              });
            }
            return Promise.resolve({ success: true });
          };
        });
        await native.click("#capture");
        await verifyUI(native, "Native popup pending");
        await native.evaluate(() =>
          window.finishCapture({
            success: true,
            url: "https://images.example.com/example.jpg",
          }),
        );
        await native.waitForFunction(
          () => !document.getElementById("result").hidden,
        );
        const geometry = await native.evaluate(() => ({
          viewport: innerHeight,
          body: document.body.getBoundingClientRect().bottom,
          copy: document.getElementById("copy").getBoundingClientRect().bottom,
        }));
        assert(
          geometry.body <= geometry.viewport + 1,
          `Native result geometry: ${JSON.stringify(geometry)}`,
        );
        await verifyUI(native, "Native popup success");
        assert(
          await native.$eval(
            "#copy",
            (element) => element.getBoundingClientRect().bottom <= innerHeight,
          ),
          "Native result keeps Copy URL visible without viewport emulation",
        );
        await native.screenshot({
          path: path.join(output, "r2shot-result-native-dark.png"),
        });
        await native.click("#new");
        assert.equal(
          await native.$eval(
            ".scope-track",
            (element) => getComputedStyle(element).display,
          ),
          "grid",
        );
        assert.equal(
          await native.$eval(
            ".destination",
            (element) => getComputedStyle(element).display,
          ),
          "flex",
        );
        await verifyUI(native, "Native popup New restores capture controls");
      } finally {
        await native.close();
      }
    } finally {
      await control.detach();
    }
    assert.deepEqual(errors, [], "UI contract browser errors");
  } finally {
    await page.close();
  }
}

module.exports = { runUIContract };
