import { afterAll, beforeEach, describe, expect, it, vi } from "bun:test";
import {
  captureFullPage,
  getPageMetrics,
  restoreScroll,
  scrollTo,
} from "./full-page-screenshot";

// ── Chrome API mocks ───────────────────────────────────────────────────
const mockExecuteScript = vi.fn();
const mockCaptureVisibleTab = vi.fn();

const mockTabsGet = vi.fn().mockResolvedValue({ active: true, windowId: 1 });
vi.stubGlobal("chrome", {
  scripting: { executeScript: mockExecuteScript },
  tabs: {
    captureVisibleTab: mockCaptureVisibleTab,
    get: mockTabsGet,
  },
});

// ── ImageBitmap / OffscreenCanvas mocks ────────────────────────────────
const closeFn = vi.fn();
function makeBitmap(width: number, height: number) {
  return { width, height, close: closeFn };
}

const mockCreateImageBitmap = vi.fn();
vi.stubGlobal("createImageBitmap", mockCreateImageBitmap);

const mockDrawImage = vi.fn();
const mockConvertToBlob = vi.fn();
const MockOffscreenCanvas = vi.fn().mockImplementation(function () {
  return {
    getContext: () => ({ drawImage: mockDrawImage }),
    convertToBlob: mockConvertToBlob,
  };
});
vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);

// ── Timers ──────────────────────────────────────────────────────────────
vi.useFakeTimers();

afterAll(() => {
  vi.useRealTimers();
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe("full-page-screenshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    closeFn.mockReset();
  });

  // ── getPageMetrics ──────────────────────────────────────────────────
  describe("getPageMetrics", () => {
    it("should return page metrics from injected script", async () => {
      const metrics = {
        scrollWidth: 1024,
        scrollHeight: 3000,
        viewportWidth: 1024,
        viewportHeight: 768,
        originalScrollX: 0,
        originalScrollY: 200,
        devicePixelRatio: 2,
      };
      mockExecuteScript.mockResolvedValue([{ result: metrics }]);

      const result = await getPageMetrics(42);

      expect(result).toEqual(metrics);
      expect(mockExecuteScript).toHaveBeenCalledWith(
        expect.objectContaining({ target: { tabId: 42 } }),
      );
    });

    it("should throw if executeScript returns empty results", async () => {
      mockExecuteScript.mockResolvedValue([]);

      await expect(getPageMetrics(42)).rejects.toThrow(
        "Failed to get page metrics",
      );
    });

    it("should throw if executeScript returns null result", async () => {
      mockExecuteScript.mockResolvedValue([{ result: null }]);

      await expect(getPageMetrics(42)).rejects.toThrow(
        "Failed to get page metrics",
      );
    });

    it("should throw if executeScript returns undefined", async () => {
      mockExecuteScript.mockResolvedValue(undefined);

      await expect(getPageMetrics(42)).rejects.toThrow(
        "Failed to get page metrics",
      );
    });
  });

  // ── scrollTo ────────────────────────────────────────────────────────
  describe("scrollTo", () => {
    it("should inject scroll script with given Y position", async () => {
      mockExecuteScript.mockResolvedValue([]);

      await scrollTo(42, 500);

      expect(mockExecuteScript).toHaveBeenCalledWith(
        expect.objectContaining({
          target: { tabId: 42 },
          args: [500],
        }),
      );
    });
  });

  // ── restoreScroll ───────────────────────────────────────────────────
  describe("restoreScroll", () => {
    it("should inject restore scroll script with original positions", async () => {
      mockExecuteScript.mockResolvedValue([]);

      await restoreScroll(42, 10, 200);

      expect(mockExecuteScript).toHaveBeenCalledWith(
        expect.objectContaining({
          target: { tabId: 42 },
          args: [10, 200],
        }),
      );
    });
  });

  // ── captureFullPage ─────────────────────────────────────────────────
  describe("captureFullPage", () => {
    function setupSingleCapture() {
      // Page fits in one viewport — no scrolling needed
      const metrics = {
        scrollWidth: 1024,
        scrollHeight: 768,
        viewportWidth: 1024,
        viewportHeight: 768,
        originalScrollX: 0,
        originalScrollY: 0,
        devicePixelRatio: 1,
      };

      // First call: getPageMetrics, subsequent calls: restoreScroll
      mockExecuteScript.mockResolvedValue([{ result: metrics }]);
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,abc");
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1024, 768));
      const finalBlob = new Blob(["final"], { type: "image/jpeg" });
      mockConvertToBlob.mockResolvedValue(finalBlob);

      return { metrics, finalBlob };
    }

    function setupMultiCapture() {
      // Page is 2.5 viewports tall → 3 captures
      const metrics = {
        scrollWidth: 800,
        scrollHeight: 1920,
        viewportWidth: 800,
        viewportHeight: 768,
        originalScrollX: 5,
        originalScrollY: 100,
        devicePixelRatio: 2,
      };

      mockExecuteScript.mockResolvedValue([{ result: metrics }]);
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,xyz");
      // Full viewport bitmaps: 1600×1536 (800×2, 768×2)
      // The last capture will be cropped
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1600, 1536));
      const finalBlob = new Blob(["stitched"], { type: "image/jpeg" });
      mockConvertToBlob.mockResolvedValue(finalBlob);

      return { metrics, finalBlob };
    }

    it("should capture single viewport and return stitched blob", async () => {
      const { finalBlob } = setupSingleCapture();

      const resultPromise = captureFullPage(42, 90, 5);
      // Advance past SCROLL_SETTLE_MS delay after getPageMetrics + capture throttle
      await vi.advanceTimersByTimeAsync(1000);

      const result = await resultPromise;

      expect(result).toBe(finalBlob);
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(1);
      expect(MockOffscreenCanvas).toHaveBeenCalledWith(1024, 768);
      expect(mockConvertToBlob).toHaveBeenCalledWith({
        type: "image/jpeg",
        quality: 0.9,
      });
    });

    it("should capture multiple viewports with scrolling", async () => {
      const { finalBlob } = setupMultiCapture();

      const resultPromise = captureFullPage(42, 80, 5);
      // Need enough time for: settle after metrics + 3 captures × (settle + throttle)
      await vi.advanceTimersByTimeAsync(3000);

      const result = await resultPromise;

      expect(result).toBe(finalBlob);
      // 3 captures for 1920 / 768 = 2.5 → ceil = 3
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(3);
      // Canvas at 2× DPR: 1600 × 3840
      expect(MockOffscreenCanvas).toHaveBeenCalledWith(1600, 3840);
      expect(mockConvertToBlob).toHaveBeenCalledWith({
        type: "image/jpeg",
        quality: 0.8,
      });
    });

    it("should crop the last partial capture correctly", async () => {
      setupMultiCapture();

      const resultPromise = captureFullPage(42, 85, 5);
      await vi.advanceTimersByTimeAsync(3000);
      await resultPromise;

      // Draw only the new bottom half of the last viewport, after Chrome clamps scrolling.
      expect(mockDrawImage).toHaveBeenLastCalledWith(
        expect.objectContaining({ width: 1600, height: 1536 }),
        0,
        768,
        1600,
        768,
        0,
        3072,
        1600,
        768,
      );
    });

    it("stitches an inner scroller with one header and footer and no gaps", async () => {
      const { metrics } = setupMultiCapture();
      mockExecuteScript.mockResolvedValue([
        {
          result: {
            ...metrics,
            scrollHeight: 2060,
            viewportHeight: 800,
            devicePixelRatio: 1,
            scrollArea: { top: 80, height: 640 },
          },
        },
      ]);
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(800, 800));

      const result = captureFullPage(42, 90, 5);
      await vi.advanceTimersByTimeAsync(3000);
      await result;

      expect(MockOffscreenCanvas).toHaveBeenCalledWith(800, 2060);
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(3);
      const slices = mockDrawImage.mock.calls.map((call) => {
        const [bitmap, , sourceY, , sourceHeight, , y, , height] = call;
        expect(sourceY).toBeGreaterThanOrEqual(0);
        expect(sourceY + sourceHeight).toBeLessThanOrEqual(bitmap.height);
        return { y, height };
      });
      slices.sort((a, b) => a.y - b.y);
      let end = 0;
      for (const slice of slices) {
        expect(slice.y).toBe(end);
        end += slice.height;
      }
      expect(end).toBe(2060);
    });

    it("should close all bitmaps after drawing", async () => {
      setupSingleCapture();

      const resultPromise = captureFullPage(42, 90, 5);
      await vi.advanceTimersByTimeAsync(1000);
      await resultPromise;

      // close() called at least once for each bitmap drawn
      expect(closeFn).toHaveBeenCalled();
    });

    it("should restore scroll position after capture", async () => {
      setupMultiCapture();

      const resultPromise = captureFullPage(42, 90, 5);
      await vi.advanceTimersByTimeAsync(3000);
      await resultPromise;

      // restoreScroll calls executeScript with args [5, 100]
      const restoreCalls = mockExecuteScript.mock.calls.filter(
        (call: unknown[]) => {
          const arg = call[0] as { args?: number[] };
          return arg.args && arg.args.length === 2;
        },
      );
      expect(restoreCalls.length).toBeGreaterThan(0);
      const lastRestoreCall = restoreCalls[restoreCalls.length - 1];
      expect((lastRestoreCall[0] as { args: number[] }).args).toEqual([5, 100]);
    });

    it("should clean up bitmaps on capture error", async () => {
      const metrics = {
        scrollWidth: 1024,
        scrollHeight: 1536,
        viewportWidth: 1024,
        viewportHeight: 768,
        originalScrollX: 0,
        originalScrollY: 0,
        devicePixelRatio: 1,
      };

      mockExecuteScript.mockResolvedValue([{ result: metrics }]);
      // First capture succeeds
      mockCaptureVisibleTab
        .mockResolvedValueOnce("data:image/jpeg;base64,ok")
        .mockRejectedValueOnce(new Error("Capture failed"));
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1024, 768));

      const resultPromise = captureFullPage(42, 90, 5);
      // Prevent unhandled rejection warning
      resultPromise.catch(() => {});
      await vi.advanceTimersByTimeAsync(3000);

      await expect(resultPromise).rejects.toThrow("Capture failed");
      // Should have called close on the bitmap from the successful capture
      expect(closeFn).toHaveBeenCalled();
    });

    it("should throw if canvas 2D context is null", async () => {
      const metrics = {
        scrollWidth: 1024,
        scrollHeight: 768,
        viewportWidth: 1024,
        viewportHeight: 768,
        originalScrollX: 0,
        originalScrollY: 0,
        devicePixelRatio: 1,
      };

      mockExecuteScript.mockResolvedValue([{ result: metrics }]);
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,abc");
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1024, 768));

      // Override OffscreenCanvas to return null context
      MockOffscreenCanvas.mockImplementationOnce(function () {
        return {
          getContext: () => null,
          convertToBlob: mockConvertToBlob,
        };
      });

      const resultPromise = captureFullPage(42, 90, 5);
      // Prevent unhandled rejection warning
      resultPromise.catch(() => {});
      await vi.advanceTimersByTimeAsync(1000);

      await expect(resultPromise).rejects.toThrow(
        "Failed to create 2D context for stitching",
      );
    });

    it("should still restore scroll even if stitching fails", async () => {
      const metrics = {
        scrollWidth: 1024,
        scrollHeight: 768,
        viewportWidth: 1024,
        viewportHeight: 768,
        originalScrollX: 0,
        originalScrollY: 50,
        devicePixelRatio: 1,
      };

      mockExecuteScript.mockResolvedValue([{ result: metrics }]);
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,abc");
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1024, 768));
      mockConvertToBlob.mockRejectedValue(new Error("convertToBlob failed"));

      const resultPromise = captureFullPage(42, 90, 5);
      // Prevent unhandled rejection warning
      resultPromise.catch(() => {});
      await vi.advanceTimersByTimeAsync(1000);

      await expect(resultPromise).rejects.toThrow("convertToBlob failed");

      // restoreScroll should still have been called (finally block)
      const restoreCalls = mockExecuteScript.mock.calls.filter(
        (call: unknown[]) => {
          const arg = call[0] as { args?: number[] };
          return arg.args && arg.args[0] === 0 && arg.args[1] === 50;
        },
      );
      expect(restoreCalls.length).toBeGreaterThan(0);
    });

    it("should swallow errors thrown by restoreScroll in the finally block", async () => {
      const metrics = {
        scrollWidth: 1024,
        scrollHeight: 768,
        viewportWidth: 1024,
        viewportHeight: 768,
        originalScrollX: 0,
        originalScrollY: 0,
        devicePixelRatio: 1,
      };

      mockExecuteScript
        .mockResolvedValueOnce([{ result: metrics }]) // getPageMetrics
        .mockRejectedValueOnce(new Error("restore failed")); // restoreScroll
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,abc");
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1024, 768));
      const finalBlob = new Blob(["final"], { type: "image/jpeg" });
      mockConvertToBlob.mockResolvedValue(finalBlob);

      const resultPromise = captureFullPage(42, 90, 5);
      await vi.advanceTimersByTimeAsync(1000);

      // The captureFullPage promise should still resolve to the stitched blob
      // because restore failures are intentionally swallowed.
      await expect(resultPromise).resolves.toBe(finalBlob);
    });
  });
});

describe("full-page memory and page safety", () => {
  const metrics = {
    scrollWidth: 800,
    scrollHeight: 1920,
    viewportWidth: 800,
    viewportHeight: 768,
    originalScrollX: 0,
    originalScrollY: 120,
    devicePixelRatio: 1,
  };
  beforeEach(() => {
    vi.clearAllMocks();
    closeFn.mockReset();
    mockExecuteScript.mockResolvedValue([{ result: metrics }]);
    mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/9j/2Q==");
    mockCreateImageBitmap.mockResolvedValue(makeBitmap(800, 768));
    mockConvertToBlob.mockResolvedValue(new Blob(["image"]));
  });
  it.each([
    {
      viewportWidth: 1920,
      viewportHeight: 1080,
      scrollHeight: 5005,
      devicePixelRatio: 2,
    },
    {
      viewportWidth: 800,
      viewportHeight: 4000,
      scrollHeight: 40005,
      devicePixelRatio: 1,
    },
    {
      viewportWidth: 40000,
      viewportHeight: 800,
      scrollHeight: 1600,
      devicePixelRatio: 1,
    },
    {
      viewportWidth: 1920,
      viewportHeight: 1080,
      scrollHeight: 5005,
      devicePixelRatio: 2,
      scrollArea: { top: 60, height: 980 },
    },
  ])(
    "scales oversized captures without losing page coverage: %j",
    async (dimensions) => {
      const page = { ...metrics, ...dimensions };
      mockExecuteScript.mockResolvedValue([{ result: page }]);
      mockCreateImageBitmap.mockResolvedValue(
        makeBitmap(page.viewportWidth, page.viewportHeight),
      );

      const result = captureFullPage(42, 90, 100);
      result.catch(() => {});
      await vi.advanceTimersByTimeAsync(10000);
      await expect(result).resolves.toBeInstanceOf(Blob);

      const [width, height] = MockOffscreenCanvas.mock.calls[0];
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(width).toBeLessThanOrEqual(32767);
      expect(height).toBeLessThanOrEqual(32767);
      expect(width * height).toBeLessThanOrEqual(32_000_000);
      expect(
        Math.abs(width / page.viewportWidth - height / page.scrollHeight),
      ).toBeLessThanOrEqual(1 / page.viewportWidth + 1 / page.scrollHeight);
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(
        Math.ceil(
          (page.scrollHeight -
            page.viewportHeight +
            (page.scrollArea?.height ?? page.viewportHeight)) /
            (page.scrollArea?.height ?? page.viewportHeight),
        ),
      );
      let end = 0;
      for (const [, , sourceY, , sourceHeight, , y, , sliceHeight] of [
        ...mockDrawImage.mock.calls,
      ].sort((a, b) => a[6] - b[6])) {
        expect(sourceY).toBeGreaterThanOrEqual(0);
        expect(sourceY + sourceHeight).toBeLessThanOrEqual(page.viewportHeight);
        expect(y).toBe(end);
        end += sliceHeight;
      }
      expect(end).toBe(height);
      expect(mockExecuteScript).toHaveBeenLastCalledWith(
        expect.objectContaining({ args: [0, 120] }),
      );
    },
  );
  it.each([
    { viewportWidth: 0 },
    { viewportHeight: 0 },
    { scrollHeight: 0 },
    { viewportWidth: Number.NaN },
    { devicePixelRatio: 0 },
    { devicePixelRatio: Number.POSITIVE_INFINITY },
  ])(
    "rejects invalid page dimensions and restores the page: %j",
    async (override) => {
      mockExecuteScript.mockResolvedValue([
        { result: { ...metrics, ...override } },
      ]);
      const result = captureFullPage(42, 90, 100);
      result.catch(() => {});
      await vi.advanceTimersByTimeAsync(1000);
      await expect(result).rejects.toThrow("Invalid page dimensions");
      expect(mockCaptureVisibleTab).not.toHaveBeenCalled();
      expect(mockExecuteScript).toHaveBeenLastCalledWith(
        expect.objectContaining({ args: [0, 120] }),
      );
    },
  );
  it("stops before capturing a different active tab", async () => {
    mockTabsGet.mockResolvedValueOnce({
      active: false,
      windowId: 1,
    } as chrome.tabs.Tab);
    const result = captureFullPage(42, 90, 5);
    result.catch(() => {});
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).rejects.toThrow("active tab changed");
    expect(mockCaptureVisibleTab).not.toHaveBeenCalled();
  });
  it("releases each viewport before capturing the next one", async () => {
    mockCaptureVisibleTab.mockImplementation(async () => {
      if (mockCaptureVisibleTab.mock.calls.length > 1)
        expect(closeFn.mock.calls.length).toBeGreaterThan(0);
      return "data:image/jpeg;base64,/9j/2Q==";
    });
    const result = captureFullPage(42, 90, 5);
    await vi.advanceTimersByTimeAsync(3000);
    await result;
    expect(mockDrawImage).toHaveBeenCalledTimes(3);
    expect(closeFn).toHaveBeenCalledTimes(3);
  });
});
