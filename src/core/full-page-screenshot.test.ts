import { afterAll, beforeEach, describe, expect, it, vi } from "bun:test";
import {
  CapturePageNavigatedError,
  CaptureTabChangedError,
  captureFullPage,
  getPageMetrics,
  restoreScroll,
  scrollTo,
} from "./full-page-screenshot";
import { resetCaptureThrottle } from "./screenshot";

// ── Chrome API mocks ───────────────────────────────────────────────────
const mockExecuteScript = vi.fn();
const mockCaptureVisibleTab = vi.fn();

const mockTabsGet = vi.fn().mockResolvedValue({
  active: true,
  windowId: 1,
  url: "https://example.com/",
});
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
const mockGetContext = vi.fn(() => ({ drawImage: mockDrawImage }));
const mockConvertToBlob = vi.fn();
const MockOffscreenCanvas = vi.fn().mockImplementation(function () {
  return {
    getContext: mockGetContext,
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
    resetCaptureThrottle();
    closeFn.mockReset();
    mockGetContext.mockImplementation(() => ({ drawImage: mockDrawImage }));
    mockTabsGet.mockResolvedValue({
      active: true,
      windowId: 1,
      url: "https://example.com/",
    });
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

    it("should time out restoreScroll if the tab is frozen", async () => {
      mockExecuteScript.mockImplementation(() => new Promise(() => {}));
      const pending = restoreScroll(42, 10, 200);
      pending.catch(() => {});
      await vi.advanceTimersByTimeAsync(16000);
      await expect(pending).rejects.toThrow("Failed to restore scroll");
    });
  });

  // ── captureFullPage ─────────────────────────────────────────────────
  describe("captureFullPage", () => {
    function setupSingleCapture() {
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
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/w==");

      return { metrics };
    }

    function setupMultiCapture() {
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
      mockCaptureVisibleTab.mockResolvedValue("data:image/png;base64,/w==");
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1600, 1536));
      const finalBlob = new Blob(["stitched"], { type: "image/jpeg" });
      mockConvertToBlob.mockResolvedValue(finalBlob);

      return { metrics, finalBlob };
    }

    it("short-circuits single unscaled viewport without double JPEG encoding", async () => {
      setupSingleCapture();

      const result = await captureFullPage(42, 90, 5);

      expect(result).toBeInstanceOf(Blob);
      expect(result.type).toBe("image/jpeg");
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(1);
      expect(mockCaptureVisibleTab).toHaveBeenCalledWith(1, {
        format: "jpeg",
        quality: 90,
      });
      expect(MockOffscreenCanvas).not.toHaveBeenCalled();
    });

    it("should capture multiple viewports with lossless PNG frames and opaque 2D context", async () => {
      const { finalBlob } = setupMultiCapture();

      const resultPromise = captureFullPage(42, 80, 5);
      await vi.advanceTimersByTimeAsync(4000);

      const result = await resultPromise;

      expect(result).toBe(finalBlob);
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(3);
      expect(mockCaptureVisibleTab).toHaveBeenCalledWith(1, { format: "png" });
      expect(MockOffscreenCanvas).toHaveBeenCalledWith(1600, 3840);
      expect(mockGetContext).toHaveBeenCalledWith("2d", { alpha: false });
      expect(mockConvertToBlob).toHaveBeenCalledWith({
        type: "image/jpeg",
        quality: 0.8,
      });
    });

    it("should crop the last partial capture correctly", async () => {
      setupMultiCapture();

      const resultPromise = captureFullPage(42, 85, 5);
      await vi.advanceTimersByTimeAsync(4000);
      await resultPromise;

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
      await vi.advanceTimersByTimeAsync(4000);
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
      setupMultiCapture();

      const resultPromise = captureFullPage(42, 90, 5);
      await vi.advanceTimersByTimeAsync(4000);
      await resultPromise;

      expect(closeFn).toHaveBeenCalledTimes(3);
    });

    it("should restore scroll position after capture", async () => {
      setupMultiCapture();

      const resultPromise = captureFullPage(42, 90, 5);
      await vi.advanceTimersByTimeAsync(4000);
      await resultPromise;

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
      mockCaptureVisibleTab
        .mockResolvedValueOnce("data:image/png;base64,/w==")
        .mockRejectedValueOnce(new Error("Capture failed"));
      mockCreateImageBitmap.mockResolvedValue(makeBitmap(1024, 768));

      const resultPromise = captureFullPage(42, 90, 5);
      resultPromise.catch(() => {});
      await vi.advanceTimersByTimeAsync(4000);

      await expect(resultPromise).rejects.toThrow("Capture failed");
      expect(closeFn).toHaveBeenCalled();
    });

    it("should throw if canvas 2D context is null", async () => {
      setupMultiCapture();
      MockOffscreenCanvas.mockImplementationOnce(function () {
        return {
          getContext: () => null,
          convertToBlob: mockConvertToBlob,
        };
      });

      const resultPromise = captureFullPage(42, 90, 5);
      resultPromise.catch(() => {});
      await vi.advanceTimersByTimeAsync(1000);

      await expect(resultPromise).rejects.toThrow(
        "Failed to create 2D context for stitching",
      );
    });

    it("should still restore scroll even if stitching fails", async () => {
      setupMultiCapture();
      mockConvertToBlob.mockRejectedValue(new Error("convertToBlob failed"));

      const resultPromise = captureFullPage(42, 90, 5);
      resultPromise.catch(() => {});
      await vi.advanceTimersByTimeAsync(4000);

      await expect(resultPromise).rejects.toThrow("convertToBlob failed");

      const restoreCalls = mockExecuteScript.mock.calls.filter(
        (call: unknown[]) => {
          const arg = call[0] as { args?: number[] };
          return arg.args && arg.args[0] === 5 && arg.args[1] === 100;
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
        .mockResolvedValueOnce([{ result: metrics }])
        .mockRejectedValueOnce(new Error("restore failed"));
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/w==");

      const result = await captureFullPage(42, 90, 5);
      expect(result).toBeInstanceOf(Blob);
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
    resetCaptureThrottle();
    closeFn.mockReset();
    mockGetContext.mockImplementation(() => ({ drawImage: mockDrawImage }));
    mockTabsGet.mockResolvedValue({
      active: true,
      windowId: 1,
      url: "https://example.com/",
    });
    mockExecuteScript.mockResolvedValue([{ result: metrics }]);
    mockCaptureVisibleTab.mockResolvedValue("data:image/png;base64,/w==");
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
      await vi.advanceTimersByTimeAsync(20000);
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
      url: "https://example.com/",
    } as chrome.tabs.Tab);
    const result = captureFullPage(42, 90, 5);
    await expect(result).rejects.toBeInstanceOf(CaptureTabChangedError);
    expect(mockCaptureVisibleTab).not.toHaveBeenCalled();
  });

  it("stops and skips restoreScroll if the tab navigates mid-capture", async () => {
    mockTabsGet
      .mockResolvedValueOnce({
        active: true,
        windowId: 1,
        url: "https://example.com/start",
      })
      .mockResolvedValueOnce({
        active: true,
        windowId: 1,
        url: "https://example.com/navigated",
      });
    const result = captureFullPage(42, 90, 5);
    result.catch(() => {});
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).rejects.toBeInstanceOf(CapturePageNavigatedError);
    const restoreCalls = mockExecuteScript.mock.calls.filter(
      (call: unknown[]) => {
        const arg = call[0] as { args?: number[] };
        return arg.args && arg.args.length === 2;
      },
    );
    expect(restoreCalls).toHaveLength(0);
  });

  it("stops before scrolling the next frame if the tab navigated between frames", async () => {
    mockTabsGet
      .mockResolvedValueOnce({
        active: true,
        windowId: 1,
        url: "https://example.com/start",
      })
      .mockResolvedValueOnce({
        active: true,
        windowId: 1,
        url: "https://example.com/start",
      })
      .mockResolvedValueOnce({
        active: true,
        windowId: 1,
        url: "https://example.com/start",
      })
      .mockResolvedValueOnce({
        active: true,
        windowId: 1,
        url: "https://example.com/navigated",
      });
    const result = captureFullPage(42, 90, 5);
    result.catch(() => {});
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).rejects.toBeInstanceOf(CapturePageNavigatedError);
    // Only getPageMetrics (no args) should have run — frame 2 scrollTo must not run on the new page
    const scrollCalls = mockExecuteScript.mock.calls.filter(
      (call: unknown[]) => {
        const arg = call[0] as { args?: number[] };
        return arg.args && arg.args.length === 1;
      },
    );
    expect(scrollCalls).toHaveLength(0);
  });

  it("aborts cleanly when signal is triggered mid-capture", async () => {
    const controller = new AbortController();
    mockCaptureVisibleTab.mockImplementationOnce(async () => {
      controller.abort(new DOMException("Capture cancelled", "AbortError"));
      return "data:image/png;base64,/w==";
    });
    const result = captureFullPage(42, 90, 5, controller.signal);
    result.catch(() => {});
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).rejects.toThrow("Capture cancelled");
  });

  it("releases each viewport before capturing the next one", async () => {
    mockCaptureVisibleTab.mockImplementation(async () => {
      if (mockCaptureVisibleTab.mock.calls.length > 1)
        expect(closeFn.mock.calls.length).toBeGreaterThan(0);
      return "data:image/png;base64,/w==";
    });
    const result = captureFullPage(42, 90, 5);
    await vi.advanceTimersByTimeAsync(4000);
    await result;
    expect(mockDrawImage).toHaveBeenCalledTimes(3);
    expect(closeFn).toHaveBeenCalledTimes(3);
  });
});
