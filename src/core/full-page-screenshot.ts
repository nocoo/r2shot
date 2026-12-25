import {
  abortableDelay,
  captureVisibleTab,
  dataUrlToBlob,
  withTimeout,
} from "./screenshot";

declare global {
  interface Window {
    // Kept in the extension's isolated world, only for the current capture.
    __r2shotScrollTarget?: Element;
  }
}

export class CaptureTabChangedError extends Error {
  constructor() {
    super("The active tab changed. Return to the page and capture again.");
    this.name = "CaptureTabChangedError";
  }
}

export class CapturePageNavigatedError extends Error {
  constructor() {
    super("The page navigated during capture. Please try again.");
    this.name = "CapturePageNavigatedError";
  }
}

/**
 * Page metrics returned by the injected content script.
 */
export interface PageMetrics {
  scrollWidth: number;
  scrollHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  originalScrollX: number;
  originalScrollY: number;
  devicePixelRatio: number;
  scrollArea?: { top: number; height: number };
}

const SCRIPT_TIMEOUT_MS = 15000;

/**
 * Inject a content script that scrolls to the very top of the page
 * and returns the page dimensions.
 */
export async function getPageMetrics(
  tabId: number,
  signal?: AbortSignal,
): Promise<PageMetrics> {
  const results = await withTimeout(
    chrome.scripting.executeScript({
      target: { tabId },
      // v8 ignore next: content script runs in page context, not testable in Node
      func: /* v8 ignore start */ async () => {
        delete window.__r2shotScrollTarget;
        const root = document.scrollingElement ?? document.documentElement;
        let target: Element | undefined;
        const yieldFrame = async () => {
          const sched = (
            globalThis as { scheduler?: { yield?: () => Promise<void> } }
          ).scheduler;
          if (typeof sched?.yield === "function") {
            await sched.yield();
          } else {
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          }
        };
        if (root.scrollHeight <= window.innerHeight + 1) {
          let largestArea = 0;
          let sliceStart = performance.now();
          let inspected = 0;
          // ponytail: use the largest visible scroller; independent panes would need target selection.
          for (const element of document.querySelectorAll("body, body *")) {
            inspected++;
            if (inspected % 128 === 0 && performance.now() - sliceStart > 45) {
              await yieldFrame();
              sliceStart = performance.now();
            }
            if (
              element.scrollHeight <= element.clientHeight + 1 ||
              element.clientHeight < window.innerHeight / 2 ||
              element.clientWidth < 1
            )
              continue;
            const rect = element.getBoundingClientRect();
            const top = rect.top + element.clientTop;
            const visibleWidth =
              Math.min(window.innerWidth, rect.right) - Math.max(0, rect.left);
            const style = getComputedStyle(element);
            if (
              top < 0 ||
              top + element.clientHeight > window.innerHeight + 1 ||
              visibleWidth <= 0 ||
              style.visibility !== "visible" ||
              !/^(auto|scroll|overlay)$/.test(style.overflowY)
            )
              continue;
            const area = visibleWidth * element.clientHeight;
            if (area > largestArea) {
              target = element;
              largestArea = area;
            }
          }
        }
        const metrics = {
          scrollWidth: root.scrollWidth,
          scrollHeight: target
            ? target.scrollHeight + window.innerHeight - target.clientHeight
            : root.scrollHeight,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          originalScrollX: target?.scrollLeft ?? window.scrollX,
          originalScrollY: target?.scrollTop ?? window.scrollY,
          devicePixelRatio: window.devicePixelRatio,
          scrollArea: target
            ? {
                top: target.getBoundingClientRect().top + target.clientTop,
                height: target.clientHeight,
              }
            : undefined,
        };
        window.__r2shotScrollTarget = target;
        // Scroll to top before capturing
        (target ?? window).scrollTo({ left: 0, top: 0, behavior: "instant" });
        return metrics;
      } /* v8 ignore stop */,
    }),
    SCRIPT_TIMEOUT_MS,
    "Failed to read page dimensions.",
    signal,
  );

  if (!results || results.length === 0 || !results[0].result) {
    throw new Error("Failed to get page metrics");
  }

  return results[0].result as PageMetrics;
}

/**
 * Scroll the page to a specific Y position via content script injection.
 */
export async function scrollTo(
  tabId: number,
  y: number,
  signal?: AbortSignal,
): Promise<void> {
  await withTimeout(
    chrome.scripting.executeScript({
      target: { tabId },
      // v8 ignore next: content script runs in page context, not testable in Node
      func: /* v8 ignore start */ (scrollY: number) => {
        (window.__r2shotScrollTarget ?? window).scrollTo({
          left: 0,
          top: scrollY,
          behavior: "instant",
        });
      } /* v8 ignore stop */,
      args: [y],
    }),
    SCRIPT_TIMEOUT_MS,
    "Failed to scroll page.",
    signal,
  );
}

/**
 * Restore the original scroll position after capture is done.
 */
export async function restoreScroll(
  tabId: number,
  x: number,
  y: number,
): Promise<void> {
  await withTimeout(
    chrome.scripting.executeScript({
      target: { tabId },
      // v8 ignore next: content script runs in page context, not testable in Node
      func: /* v8 ignore start */ (sx: number, sy: number) => {
        const target = window.__r2shotScrollTarget ?? window;
        delete window.__r2shotScrollTarget;
        target.scrollTo({ left: sx, top: sy, behavior: "instant" });
      } /* v8 ignore stop */,
      args: [x, y],
    }),
    SCRIPT_TIMEOUT_MS,
    "Failed to restore scroll position.",
  );
}

/** Settle time after each scroll (ms). */
const SCROLL_SETTLE_MS = 300;

async function verifyActiveTabUnchanged(
  tabId: number,
  initialUrl: string | undefined,
): Promise<chrome.tabs.Tab> {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active) {
    throw new CaptureTabChangedError();
  }
  if (initialUrl !== undefined && tab.url !== initialUrl) {
    throw new CapturePageNavigatedError();
  }
  return tab;
}

/**
 * Capture a full-page screenshot by scrolling and stitching.
 *
 * Memory strategy:
 * - Single-viewport unscaled captures return the JPEG directly with no re-encode.
 * - Multi-frame captures use lossless PNG viewports decoded to ImageBitmap and
 *   released immediately after drawing onto an opaque OffscreenCanvas, then
 *   encoded once to JPEG.
 */
export async function captureFullPage(
  tabId: number,
  quality: number,
  maxScreens: number,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  const initialTab = await chrome.tabs.get(tabId);
  if (!initialTab.active) {
    throw new CaptureTabChangedError();
  }
  const initialUrl = initialTab.url;
  const metrics = await getPageMetrics(tabId, signal);
  let canvas: OffscreenCanvas | undefined;
  let navigated = false;
  try {
    if (metrics.originalScrollX !== 0 || metrics.originalScrollY !== 0) {
      await abortableDelay(SCROLL_SETTLE_MS, signal);
    }
    const { viewportWidth, viewportHeight, devicePixelRatio } = metrics;
    const effectiveHeight = Math.min(
      metrics.scrollHeight,
      viewportHeight * maxScreens,
    );
    if (
      ![viewportWidth, viewportHeight, effectiveHeight, devicePixelRatio].every(
        (value) => Number.isFinite(value) && value > 0,
      )
    ) {
      throw new Error("Invalid page dimensions for full-page capture.");
    }
    // Keep the requested page coverage within the canvas memory and size limits.
    const scale = Math.min(
      devicePixelRatio,
      32767 / viewportWidth,
      32767 / effectiveHeight,
      Math.sqrt(32_000_000 / viewportWidth / effectiveHeight),
    );
    const width = Math.max(1, Math.floor(viewportWidth * scale));
    const height = Math.max(1, Math.floor(effectiveHeight * scale));
    const outputScale = height / effectiveHeight;
    const top = metrics.scrollArea?.top ?? 0;
    const step = metrics.scrollArea?.height ?? viewportHeight;
    const bottom = viewportHeight - top - step;
    const contentHeight = effectiveHeight - top - bottom;
    const totalCaptures = Math.ceil(contentHeight / step);

    // Avoid redundant canvas allocation and double JPEG encoding for a single unscaled viewport.
    if (
      totalCaptures === 1 &&
      !metrics.scrollArea &&
      effectiveHeight === viewportHeight &&
      scale === devicePixelRatio
    ) {
      signal?.throwIfAborted();
      const tab = await verifyActiveTabUnchanged(tabId, initialUrl);
      const dataUrl = await captureVisibleTab(quality, tab.windowId, {
        format: "jpeg",
        signal,
      });
      await verifyActiveTabUnchanged(tabId, initialUrl);
      return dataUrlToBlob(dataUrl);
    }

    canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Failed to create 2D context for stitching");
    ctx.imageSmoothingQuality = "high";
    for (let i = 0; i < totalCaptures; i++) {
      signal?.throwIfAborted();
      const y = i * step;
      if (i > 0) {
        await verifyActiveTabUnchanged(tabId, initialUrl);
        await scrollTo(tabId, y, signal);
        await abortableDelay(SCROLL_SETTLE_MS, signal);
      }
      const tab = await verifyActiveTabUnchanged(tabId, initialUrl);
      const dataUrl = await captureVisibleTab(quality, tab.windowId, {
        format: "png",
        signal,
      });
      await verifyActiveTabUnchanged(tabId, initialUrl);
      const bitmap = await createImageBitmap(dataUrlToBlob(dataUrl));
      try {
        // The browser clamps the final scroll to the end of the scroll area.
        const scrollY = Math.min(
          y,
          Math.max(0, metrics.scrollHeight - viewportHeight),
        );
        const sourceScale = bitmap.height / viewportHeight;
        const end = Math.min(y + step, contentHeight);
        const sourceY = Math.round((top + y - scrollY) * sourceScale);
        const destinationY = Math.round((top + y) * outputScale);
        const sliceHeight =
          Math.round((top + end) * outputScale) - destinationY;
        ctx.drawImage(
          bitmap,
          0,
          sourceY,
          bitmap.width,
          Math.round((top + end - scrollY) * sourceScale) - sourceY,
          0,
          destinationY,
          width,
          sliceHeight,
        );
        // Keep the content above/below an inner scroller only once.
        if (i === 0 && top > 0) {
          const headerHeight = Math.round(top * outputScale);
          ctx.drawImage(
            bitmap,
            0,
            0,
            bitmap.width,
            Math.round(top * sourceScale),
            0,
            0,
            width,
            headerHeight,
          );
        }
        if (i === totalCaptures - 1 && bottom > 0) {
          const footerY = Math.round((effectiveHeight - bottom) * outputScale);
          const footerHeight = height - footerY;
          const sourceHeight = Math.round(bottom * sourceScale);
          ctx.drawImage(
            bitmap,
            0,
            bitmap.height - sourceHeight,
            bitmap.width,
            sourceHeight,
            0,
            footerY,
            width,
            footerHeight,
          );
        }
      } finally {
        bitmap.close();
      }
    }
    signal?.throwIfAborted();
    return await canvas.convertToBlob({
      type: "image/jpeg",
      quality: quality / 100,
    });
  } catch (err) {
    if (err instanceof CapturePageNavigatedError) {
      navigated = true;
    }
    throw err;
  } finally {
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
    if (!navigated) {
      await restoreScroll(
        tabId,
        metrics.originalScrollX,
        metrics.originalScrollY,
      ).catch(() => {});
    }
  }
}
