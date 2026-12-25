import type { R2Config } from "../core/r2-config";

export type MessageType =
  | "CAPTURE_AND_UPLOAD"
  | "CANCEL_CAPTURE"
  | "GET_CAPTURE_STATE"
  | "CLEAR_CAPTURE_STATE"
  | "VERIFY_CONNECTION";

export type BackgroundErrorCode =
  | "errUnauthorizedSender"
  | "errUnknownMessage"
  | "errCaptureInProgress"
  | "errInvalidConfig"
  | "errNoActiveTab"
  | "errRestrictedPage"
  | "errCaptureCancelled"
  | "errTabChanged"
  | "errPageNavigated"
  | "errRequestTimeout"
  | "errConnectionFailed";

export interface CaptureAndUploadRequest {
  type: "CAPTURE_AND_UPLOAD";
  fullPage: boolean;
  tabId?: number;
  windowId?: number;
}

export interface CancelCaptureRequest {
  type: "CANCEL_CAPTURE";
}

export interface GetCaptureStateRequest {
  type: "GET_CAPTURE_STATE";
}

export interface ClearCaptureStateRequest {
  type: "CLEAR_CAPTURE_STATE";
}

export interface VerifyConnectionRequest {
  type: "VERIFY_CONNECTION";
  config?: R2Config;
}

export type ExtensionRequest =
  | CaptureAndUploadRequest
  | CancelCaptureRequest
  | GetCaptureStateRequest
  | ClearCaptureStateRequest
  | VerifyConnectionRequest;

export interface CaptureSessionState {
  status: "idle" | "working" | "success" | "error";
  url?: string;
  error?: string;
  errorCode?: BackgroundErrorCode;
  updatedAt: number;
}

export interface SuccessResponse {
  success: true;
  url: string;
}

export interface ErrorResponse {
  success: false;
  error: string;
  errorCode?: BackgroundErrorCode;
}

export interface ConnectionSuccessResponse {
  success: true;
}

export interface ConnectionErrorResponse {
  success: false;
  error: string;
  errorCode?: BackgroundErrorCode;
}

export interface CaptureStateResponse {
  success: true;
  state: CaptureSessionState;
}

export interface AckResponse {
  success: true;
}

export type CaptureResponse = SuccessResponse | ErrorResponse;
export type ConnectionResponse =
  ConnectionSuccessResponse | ConnectionErrorResponse;
export type ExtensionResponse =
  CaptureResponse | ConnectionResponse | CaptureStateResponse | AckResponse;
