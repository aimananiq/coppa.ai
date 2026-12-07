import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DriveManager } from "@/lib/google/drive";

// Provide required env vars so serverEnv() doesn't throw during token refresh calls
beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sbp_test_key_that_is_long_enough";
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
  process.env.GOOGLE_REDIRECT_URI = "https://app.example.com/api/google/callback";
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_REDIRECT_URI;
});

function mockFetch(...responses: Array<{ status?: number; body?: unknown }>) {
  let call = 0;
  return vi.fn().mockImplementation(() => {
    const r = responses[call++] ?? { status: 200, body: {} };
    const status = r.status ?? 200;
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(r.body ?? {}),
      text: () => Promise.resolve(JSON.stringify(r.body ?? {})),
    });
  });
}

/** Build a manager with a non-expired token so no refresh is needed. */
function makeManager(overrides?: { accessToken?: string; expiresAt?: number }) {
  return new DriveManager(
    "test-refresh-token",
    overrides?.accessToken ?? "test-access-token",
    overrides?.expiresAt ?? Date.now() + 3_600_000, // 1 hour from now
  );
}

const FOLDER_RESPONSE = {
  id: "folder-id-123",
  name: "Test Folder",
  mimeType: "application/vnd.google-apps.folder",
  webViewLink: "https://drive.google.com/drive/folders/folder-id-123",
};

const PDF_RESPONSE = {
  id: "pdf-file-id-456",
  name: "report.pdf",
  mimeType: "application/pdf",
  webViewLink: "https://drive.google.com/file/d/pdf-file-id-456/view",
};

describe("DriveManager", () => {
  describe("createFolder", () => {
    it("sends a POST to the Drive files endpoint with correct folder metadata and returns a DriveFile", async () => {
      const fetchMock = mockFetch({ status: 200, body: FOLDER_RESPONSE });
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager();
      const result = await manager.createFolder("Test Folder", "parent-id-abc");

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toContain("https://www.googleapis.com/drive/v3/files");
      expect(opts.method).toBe("POST");

      const body = JSON.parse(opts.body as string) as Record<string, unknown>;
      expect(body.name).toBe("Test Folder");
      expect(body.mimeType).toBe("application/vnd.google-apps.folder");
      expect(body.parents).toEqual(["parent-id-abc"]);

      const authHeader = (opts.headers as Record<string, string>)["Authorization"];
      expect(authHeader).toBe("Bearer test-access-token");

      expect(result.id).toBe(FOLDER_RESPONSE.id);
      expect(result.name).toBe(FOLDER_RESPONSE.name);
      expect(result.mimeType).toBe(FOLDER_RESPONSE.mimeType);
      expect(result.webViewLink).toBe(FOLDER_RESPONSE.webViewLink);
    });

    it("creates a folder without a parentId when not supplied", async () => {
      const fetchMock = mockFetch({ status: 200, body: { ...FOLDER_RESPONSE, name: "Root Folder" } });
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager();
      await manager.createFolder("Root Folder");

      const [, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      const body = JSON.parse(opts.body as string) as Record<string, unknown>;
      expect(body.parents).toBeUndefined();
    });
  });

  describe("uploadPdf", () => {
    it("sends a multipart POST to the upload endpoint with application/pdf content-type in the body", async () => {
      const fetchMock = mockFetch({ status: 200, body: PDF_RESPONSE });
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager();
      const buffer = Buffer.from("%PDF-1.4 test pdf content");
      const result = await manager.uploadPdf("report.pdf", buffer, "folder-id-abc");

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toContain("https://www.googleapis.com/upload/drive/v3/files");
      expect(url).toContain("uploadType=multipart");
      expect(opts.method).toBe("POST");

      const contentType = (opts.headers as Record<string, string>)["Content-Type"];
      expect(contentType).toContain("multipart/related");
      expect(contentType).toContain("boundary=");

      // The multipart body is a Buffer; verify it contains both JSON metadata and PDF mime type
      const bodyBuffer = opts.body as Buffer;
      const bodyStr = bodyBuffer.toString("utf-8");
      expect(bodyStr).toContain("application/json");
      expect(bodyStr).toContain("application/pdf");
      expect(bodyStr).toContain('"name":"report.pdf"');

      expect(result.id).toBe(PDF_RESPONSE.id);
      expect(result.name).toBe(PDF_RESPONSE.name);
    });
  });

  describe("createCourseFolder", () => {
    it("creates a subfolder named {courseCode}_{date} under the given root", async () => {
      const expectedName = "CS101_2026-12-04";
      const fetchMock = mockFetch({
        status: 200,
        body: { ...FOLDER_RESPONSE, name: expectedName },
      });
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager();
      const result = await manager.createCourseFolder("root-folder-id", "CS101", "2026-12-04");

      const [, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      const body = JSON.parse(opts.body as string) as Record<string, unknown>;
      expect(body.name).toBe(expectedName);
      expect(body.parents).toEqual(["root-folder-id"]);
      expect(result.name).toBe(expectedName);
    });

    it("uses underscore separator between courseCode and date", async () => {
      const fetchMock = mockFetch({
        status: 200,
        body: { ...FOLDER_RESPONSE, name: "MQA-ACF-001_2026-01-15" },
      });
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager();
      await manager.createCourseFolder("root-id", "MQA-ACF-001", "2026-01-15");

      const [, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      const body = JSON.parse(opts.body as string) as Record<string, unknown>;
      expect(body.name).toBe("MQA-ACF-001_2026-01-15");
    });
  });

  describe("token refresh", () => {
    it("refreshes the access token when the cached token is expired", async () => {
      const refreshResponse = {
        access_token: "new-access-token",
        expires_in: 3600,
      };
      const fetchMock = mockFetch(
        { status: 200, body: refreshResponse },      // POST to token endpoint
        { status: 200, body: FOLDER_RESPONSE },      // POST to drive files
      );
      vi.stubGlobal("fetch", fetchMock);

      // Create manager with an already-expired token
      const manager = new DriveManager(
        "my-refresh-token",
        "expired-token",
        Date.now() - 1000, // expired 1 second ago
      );
      await manager.createFolder("Test", "parent-id");

      expect(fetchMock).toHaveBeenCalledTimes(2);

      // First call must be to the token endpoint
      const [tokenUrl] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");

      // Second call must use the fresh token
      const [, driveOpts] = fetchMock.mock.calls[1] as [string, RequestInit];
      const authHeader = (driveOpts.headers as Record<string, string>)["Authorization"];
      expect(authHeader).toBe("Bearer new-access-token");
    });

    it("uses cached token without refresh when token is still valid", async () => {
      const fetchMock = mockFetch({ status: 200, body: FOLDER_RESPONSE });
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager(); // non-expired token
      await manager.createFolder("Test", "parent-id");

      // Only one fetch call — no token refresh
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toContain("googleapis.com/drive/v3/files");
    });
  });
});
