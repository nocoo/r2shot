import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import type { R2Config } from "./r2-config";
import * as s3Client from "./s3-client";
import { buildPublicUrl, generateObjectKey, uploadToR2 } from "./uploader";

describe("uploader", () => {
  let requestSpy: ReturnType<typeof spyOn<typeof s3Client, "requestR2">>;
  beforeEach(() => {
    requestSpy = spyOn(s3Client, "requestR2").mockResolvedValue(undefined);
  });
  afterEach(() => {
    requestSpy.mockRestore();
  });

  describe("generateObjectKey", () => {
    it("should generate key with date folder and .jpg extension", () => {
      const key = generateObjectKey(new Date("2026-02-19T10:30:00Z"));
      expect(key).toMatch(/^2026-02-19\/[a-f0-9-]+\.jpg$/);
    });

    it("should generate unique keys for same date", () => {
      const date = new Date("2026-02-19T10:30:00Z");
      const key1 = generateObjectKey(date);
      const key2 = generateObjectKey(date);
      expect(key1).not.toBe(key2);
    });

    it("should use correct date folder format YYYY-MM-DD", () => {
      const key = generateObjectKey(new Date("2026-01-05T00:00:00Z"));
      expect(key.startsWith("2026-01-05/")).toBe(true);
    });

    it("should use UTC date for folder name", () => {
      // 11pm EST = next day UTC
      const key = generateObjectKey(new Date("2026-02-19T23:30:00-05:00"));
      expect(key.startsWith("2026-02-20/")).toBe(true);
    });
  });

  describe("buildPublicUrl", () => {
    it("should combine domain and object key with https", () => {
      const url = buildPublicUrl("cdn.example.com", "2026-02-19/abc-123.jpg");
      expect(url).toBe("https://cdn.example.com/2026-02-19/abc-123.jpg");
    });

    it("should not double-slash if domain has trailing slash", () => {
      const url = buildPublicUrl("cdn.example.com/", "2026-02-19/abc.jpg");
      expect(url).toBe("https://cdn.example.com/2026-02-19/abc.jpg");
    });

    it("should handle domain with path prefix", () => {
      const url = buildPublicUrl(
        "cdn.example.com/screenshots",
        "2026-02-19/abc.jpg",
      );
      expect(url).toBe(
        "https://cdn.example.com/screenshots/2026-02-19/abc.jpg",
      );
    });

    it("should not double-encode pre-encoded customDomain path segments", () => {
      const url = buildPublicUrl(
        "cdn.example.com/my%20path",
        "2026-12-25/abc.jpg",
      );
      expect(url).toBe("https://cdn.example.com/my%20path/2026-12-25/abc.jpg");
    });

    it("should reject unsafe domains or traversal object keys", () => {
      expect(() =>
        buildPublicUrl("cdn.example.com?", "2026-02-19/abc.jpg"),
      ).toThrow("Invalid public domain");
      expect(() => buildPublicUrl("cdn.example.com", "../secret.jpg")).toThrow(
        "Invalid object key",
      );
    });
  });

  describe("uploadToR2", () => {
    const config: R2Config = {
      endpoint: "https://test-account.r2.cloudflarestorage.com",
      accessKeyId: "test-key-id",
      secretAccessKey: "test-secret",
      bucketName: "test-bucket",
      customDomain: "cdn.test.com",
      jpgQuality: 90,
      maxScreens: 5,
    };

    it("uploads actual JPEG bytes with the configured bucket and a unique key", async () => {
      const blob = new Blob(["fake-image"], { type: "image/jpeg" });
      await uploadToR2(config, blob);
      expect(requestSpy).toHaveBeenCalledWith(
        config,
        "PUT",
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}\/[a-f0-9-]+\.jpg$/),
        new TextEncoder().encode("fake-image"),
        undefined,
      );
    });

    it("should return the public URL of the uploaded file", async () => {
      const blob = new Blob(["fake-image"], { type: "image/jpeg" });
      const publicUrl = await uploadToR2(config, blob);

      expect(publicUrl).toMatch(
        /^https:\/\/cdn\.test\.com\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]+\.jpg$/,
      );
    });

    it("should propagate S3 upload errors", async () => {
      requestSpy.mockRejectedValueOnce(new Error("Access denied"));

      const blob = new Blob(["fake-image"], { type: "image/jpeg" });
      await expect(uploadToR2(config, blob)).rejects.toThrow("Access denied");
    });
  });
});
