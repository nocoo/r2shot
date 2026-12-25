import type { ExtensionRequest } from "../types/messages";
import {
  clearCaptureSessionState,
  handleMessage,
  isAuthorizedSender,
} from "./message-handler";

chrome.runtime.onStartup?.addListener(() => {
  void clearCaptureSessionState();
});

chrome.runtime.onMessage.addListener(
  (request: ExtensionRequest, sender, sendResponse) => {
    void (async () => {
      try {
        if (!isAuthorizedSender(sender, request)) {
          sendResponse({
            success: false,
            error: "Unauthorized sender",
            errorCode: "errUnauthorizedSender",
          });
          return;
        }
        sendResponse(await handleMessage(request));
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : "Unknown error",
        });
      }
    })();
    return true;
  },
);
