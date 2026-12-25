import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

const mockCaptureVisibleTab = vi.fn();
let captureVisibleTab: typeof import("./screenshot").captureVisibleTab;
let dataUrlToBlob: typeof import("./screenshot").dataUrlToBlob;
let resetCaptureThrottle: typeof import("./screenshot").resetCaptureThrottle;
let abortableDelay: typeof import("./screenshot").abortableDelay;
let withTimeout: typeof import("./screenshot").withTimeout;

describe("screenshot", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
    vi.unstubAllGlobals();
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.stubGlobal("chrome", {
      tabs: {
        captureVisibleTab: mockCaptureVisibleTab,
      },
    });
    ({
      captureVisibleTab,
      dataUrlToBlob,
      resetCaptureThrottle,
      abortableDelay,
      withTimeout,
    } = await import("./screenshot"));
    resetCaptureThrottle();
  });

  describe("captureVisibleTab", () => {
    it("should call chrome.tabs.captureVisibleTab with jpeg format", async () => {
      const fakeDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD";
      mockCaptureVisibleTab.mockResolvedValue(fakeDataUrl);

      const result = await captureVisibleTab(90);

      expect(mockCaptureVisibleTab).toHaveBeenCalledWith(undefined, {
        format: "jpeg",
        quality: 90,
      });
      expect(result).toBe(fakeDataUrl);
    });

    it("should pass custom quality or png format to capture options", async () => {
      mockCaptureVisibleTab.mockResolvedValue("data:image/png;base64,abc");

      await captureVisibleTab(75, 7);
      expect(mockCaptureVisibleTab).toHaveBeenCalledWith(7, {
        format: "jpeg",
        quality: 75,
      });

      await captureVisibleTab(90, 7, { format: "png" });
      expect(mockCaptureVisibleTab).toHaveBeenCalledWith(7, {
        format: "png",
      });
    });

    it("should throttle the 3rd capture within the 1050ms sliding window", async () => {
      vi.useFakeTimers();
      mockCaptureVisibleTab.mockResolvedValue("data:image/jpeg;base64,/w==");

      await captureVisibleTab(90);
      await captureVisibleTab(90);
      let thirdResolved = false;
      const third = captureVisibleTab(90).then(() => {
        thirdResolved = true;
      });
      await Promise.resolve();
      expect(thirdResolved).toBe(false);

      await vi.advanceTimersByTimeAsync(1100);
      await third;
      expect(thirdResolved).toBe(true);
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(3);
    });

    it("should back off and retry once on MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND", async () => {
      vi.useFakeTimers();
      mockCaptureVisibleTab
        .mockRejectedValueOnce(
          new Error(
            "This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota.",
          ),
        )
        .mockResolvedValueOnce("data:image/jpeg;base64,/w==");

      const pending = captureVisibleTab(90);
      await vi.advanceTimersByTimeAsync(700);
      await expect(pending).resolves.toBe("data:image/jpeg;base64,/w==");
      expect(mockCaptureVisibleTab).toHaveBeenCalledTimes(2);
    });

    it("should propagate non-rate-limit errors from chrome API", async () => {
      mockCaptureVisibleTab.mockRejectedValue(new Error("Cannot capture tab"));

      await expect(captureVisibleTab(90)).rejects.toThrow("Cannot capture tab");
    });

    it("should abort when signal is cancelled", async () => {
      const controller = new AbortController();
      controller.abort(new DOMException("Capture cancelled", "AbortError"));
      await expect(
        captureVisibleTab(90, undefined, { signal: controller.signal }),
      ).rejects.toThrow("Capture cancelled");
    });
  });

  describe("abortableDelay & withTimeout", () => {
    it("resolves immediately for non-positive delay and aborts pending delay", async () => {
      await expect(abortableDelay(0)).resolves.toBeUndefined();
      const controller = new AbortController();
      const waiting = abortableDelay(5000, controller.signal);
      controller.abort(new DOMException("stop", "AbortError"));
      await expect(waiting).rejects.toThrow("stop");
    });

    it("rejects with timeout message when operation hangs", async () => {
      vi.useFakeTimers();
      const hanging = new Promise<string>(() => {});
      const raced = withTimeout(hanging, 500, "Timed out!");
      raced.catch(() => {});
      await vi.advanceTimersByTimeAsync(600);
      await expect(raced).rejects.toThrow("Timed out!");
    });

    it("rejects with abort reason when signal aborts during withTimeout", async () => {
      const controller = new AbortController();
      const hanging = new Promise<string>(() => {});
      const raced = withTimeout(hanging, 5000, "Timed out!", controller.signal);
      controller.abort(new DOMException("Cancelled", "AbortError"));
      await expect(raced).rejects.toThrow("Cancelled");
    });
  });

  describe("dataUrlToBlob", () => {
    it("should convert a valid data URL to a Blob", async () => {
      const dataUrl = "data:image/jpeg;base64,/w==";
      const blob = dataUrlToBlob(dataUrl);

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe("image/jpeg");
      expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
        new Uint8Array([0xff]),
      );
    });

    it("should fall back to atob when Uint8Array.fromBase64 is absent", async () => {
      const orig = (Uint8Array as unknown as { fromBase64?: unknown })
        .fromBase64;
      Object.defineProperty(Uint8Array, "fromBase64", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      try {
        const blob = dataUrlToBlob("data:image/png;base64,/w==");
        expect(blob.type).toBe("image/png");
        expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
          new Uint8Array([0xff]),
        );
      } finally {
        Object.defineProperty(Uint8Array, "fromBase64", {
          configurable: true,
          writable: true,
          value: orig,
        });
      }
    });

    it.each([
      "not-a-data-url",
      "data:",
      "data:image/jpeg,",
      "data:;base64,/w==",
      "data:image/jpeg;base64,",
    ])("should throw on invalid data URL %s", (value) => {
      expect(() => dataUrlToBlob(value)).toThrow("Invalid data URL");
    });
  });
});
