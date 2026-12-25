const RATE_WINDOW_MS = 1050;
const MAX_CALLS_PER_WINDOW = 2;
const RATE_RETRY_DELAY_MS = 600;
const CAPTURE_IPC_TIMEOUT_MS = 15000;

let completedTimestamps: number[] = [];

export function resetCaptureThrottle(): void {
  completedTimestamps = [];
}

export function abortableDelay(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason ?? new DOMException("Capture cancelled", "AbortError"),
    );
  }
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        signal?.reason ?? new DOMException("Capture cancelled", "AbortError"),
      );
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function withTimeout<T>(
  operation: Promise<T>,
  ms: number,
  timeoutMessage: string,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException("Capture cancelled", "AbortError");
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
        if (signal) {
          onAbort = () =>
            reject(
              signal.reason ??
                new DOMException("Capture cancelled", "AbortError"),
            );
          signal.addEventListener("abort", onAbort, { once: true });
        }
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

function isRateLimitError(err: unknown): boolean {
  return (
    err instanceof Error &&
    /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(err.message)
  );
}

export interface CaptureVisibleOptions {
  format?: "jpeg" | "png";
  signal?: AbortSignal;
}

async function waitForCaptureSlot(signal?: AbortSignal): Promise<void> {
  for (;;) {
    const now = performance.now();
    completedTimestamps = completedTimestamps.filter(
      (ts) => now - ts < RATE_WINDOW_MS,
    );
    if (completedTimestamps.length < MAX_CALLS_PER_WINDOW) return;
    const waitMs = Math.ceil(completedTimestamps[0] + RATE_WINDOW_MS - now);
    await abortableDelay(Math.max(1, waitMs), signal);
  }
}

export async function captureVisibleTab(
  quality: number,
  windowId?: number,
  options?: CaptureVisibleOptions,
): Promise<string> {
  const format = options?.format ?? "jpeg";
  const signal = options?.signal;
  signal?.throwIfAborted();
  const captureOptions:
    { format: "png" } | { format: "jpeg"; quality: number } =
    format === "png" ? { format: "png" } : { format: "jpeg", quality };

  await waitForCaptureSlot(signal);
  signal?.throwIfAborted();

  const runCapture = () =>
    withTimeout(
      chrome.tabs.captureVisibleTab(windowId as number, captureOptions),
      CAPTURE_IPC_TIMEOUT_MS,
      "Tab capture timed out.",
      signal,
    );

  try {
    const dataUrl = await runCapture();
    completedTimestamps.push(performance.now());
    return dataUrl;
  } catch (err) {
    if (isRateLimitError(err)) {
      await abortableDelay(RATE_RETRY_DELAY_MS, signal);
      const dataUrl = await runCapture();
      completedTimestamps.push(performance.now());
      return dataUrl;
    }
    throw err;
  }
}

type Uint8ArrayWithBase64 = Uint8ArrayConstructor & {
  fromBase64?: (base64: string) => Uint8Array<ArrayBuffer>;
};

export function dataUrlToBlob(dataUrl: string): Blob {
  if (!dataUrl.startsWith("data:")) {
    throw new Error("Invalid data URL");
  }
  const comma = dataUrl.indexOf(",");
  if (comma <= 5) {
    throw new Error("Invalid data URL");
  }
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  if (!header.endsWith(";base64") || !payload) {
    throw new Error("Invalid data URL");
  }
  const mime = header.slice(0, -7);
  if (!mime) {
    throw new Error("Invalid data URL");
  }

  const fromBase64 = (Uint8Array as Uint8ArrayWithBase64).fromBase64;
  let bytes: Uint8Array<ArrayBuffer>;
  if (typeof fromBase64 === "function") {
    bytes = fromBase64(payload);
  } else {
    const byteString = atob(payload);
    bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i++) {
      bytes[i] = byteString.charCodeAt(i);
    }
  }

  return new Blob([bytes], { type: mime });
}
