import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "bun:test";
import { readFileSync } from "node:fs";
import { installDomEnv } from "../tests/dom-env";
import { initUI } from "./shared/ui";

let restoreDom;
beforeAll(() => {
  restoreDom = installDomEnv();
});
afterAll(() => {
  restoreDom?.();
});

function shape(element) {
  return {
    tag: element.tagName,
    attributes: Object.fromEntries(
      [...element.attributes]
        .filter(
          ({ name }) => !["class", "data-lucide", "aria-hidden"].includes(name),
        )
        .map(({ name, value }) => [name, value]),
    ),
    children: [...element.children].map(shape),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("official Lucide icons", () => {
  it.each(["popup.html", "settings.html"])(
    "preserves complete geometry and translated action icons in %s",
    async (file) => {
      document.body.innerHTML = readFileSync(file, "utf8")
        .split(/<body[^>]*>/)[1]
        .split("</body>")[0];
      vi.stubGlobal("chrome", {
        i18n: { getMessage: (key) => key, getUILanguage: () => "en-US" },
        runtime: { getManifest: () => ({ version: "2.0.4" }) },
        storage: {
          local: { get: async () => ({}) },
          onChanged: { addListener: vi.fn() },
        },
      });
      await initUI();
      const icons = [...document.querySelectorAll("svg")];
      expect(icons.length).toBeGreaterThan(0);
      for (const icon of icons) {
        const name = icon.dataset.lucide;
        expect(name).toMatch(/^[a-z0-9-]+$/);
        const original = new DOMParser()
          .parseFromString(
            readFileSync(`tests/fixtures/lucide/${name}.svg`, "utf8"),
            "text/html",
          )
          .querySelector("svg");
        expect(shape(icon), name).toEqual(shape(original));
        expect(icon.getAttribute("aria-hidden")).toBe("true");
      }
      for (const button of document.querySelectorAll("button")) {
        expect(
          button.querySelector("svg[data-lucide]"),
          button.id,
        ).not.toBeNull();
        expect(button.hasAttribute("data-i18n")).toBe(false);
      }
    },
  );
});
