import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WahaManager, createWahaManager } from "@/lib/waha/manager";
import type { WahaSession } from "@/lib/waha/types";

const BASE_URL = "http://waha.local:3000";
const API_KEY = "test-api-key";

function makeManager() {
  return new WahaManager({ apiUrl: BASE_URL, apiKey: API_KEY });
}

function mockFetch(...responses: Array<{ status?: number; body?: unknown; contentType?: string }>) {
  let call = 0;
  return vi.fn().mockImplementation(() => {
    const r = responses[call++] ?? { status: 200, body: {} };
    const status = r.status ?? 200;
    const body = JSON.stringify(r.body ?? {});
    const contentType = r.contentType ?? "application/json";
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (name: string) => (name === "content-type" ? contentType : null) },
      json: () => Promise.resolve(r.body ?? {}),
      text: () => Promise.resolve(typeof r.body === "string" ? r.body : body),
    });
  });
}

describe("WahaManager", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("createSession", () => {
    it("calls create, start, and request-code endpoints and returns pairingCode", async () => {
      const fetchMock = mockFetch(
        { status: 201, body: { name: "test-session" } },      // POST /api/sessions
        { status: 200, body: {} },                             // POST /api/sessions/test-session/start
        { status: 200, body: { code: "ABC-123-XYZ" } },       // POST /api/test-session/auth/request-code
      );
      vi.stubGlobal("fetch", fetchMock);

      const manager = makeManager();
      const result = await manager.createSession("test-session", "60123456789");

      expect(result.pairingCode).toBe("ABC-123-XYZ");
      expect(fetchMock).toHaveBeenCalledTimes(3);

      // First call: create session
      const [url1, opts1] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url1).toBe(`${BASE_URL}/api/sessions`);
      expect(opts1.method).toBe("POST");
      expect(JSON.parse(opts1.body as string)).toMatchObject({ name: "test-session" });

      // Second call: start session
      const [url2, opts2] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(url2).toBe(`${BASE_URL}/api/sessions/test-session/start`);
      expect(opts2.method).toBe("POST");

      // Third call: request pairing code
      const [url3, opts3] = fetchMock.mock.calls[2] as [string, RequestInit];
      expect(url3).toBe(`${BASE_URL}/api/test-session/auth/request-code`);
      expect(opts3.method).toBe("POST");
      expect(JSON.parse(opts3.body as string)).toMatchObject({ phoneNumber: "60123456789" });
    });
  });

  describe("getSessionStatus", () => {
    it("returns the matching session by name", async () => {
      const sessions: WahaSession[] = [
        { name: "session-a", status: "WORKING" },
        { name: "session-b", status: "STOPPED" },
      ];
      vi.stubGlobal("fetch", mockFetch({ status: 200, body: sessions }));

      const manager = makeManager();
      const result = await manager.getSessionStatus("session-a");

      expect(result).not.toBeNull();
      expect(result!.name).toBe("session-a");
      expect(result!.status).toBe("WORKING");
    });

    it("returns null for an unknown session name", async () => {
      const sessions: WahaSession[] = [
        { name: "session-a", status: "WORKING" },
      ];
      vi.stubGlobal("fetch", mockFetch({ status: 200, body: sessions }));

      const manager = makeManager();
      const result = await manager.getSessionStatus("does-not-exist");

      expect(result).toBeNull();
    });
  });

  describe("listActiveSessions", () => {
    it("filters to WORKING sessions only", async () => {
      const sessions: WahaSession[] = [
        { name: "s1", status: "WORKING" },
        { name: "s2", status: "STOPPED" },
        { name: "s3", status: "STARTING" },
        { name: "s4", status: "WORKING" },
        { name: "s5", status: "FAILED" },
        { name: "s6", status: "SCAN_QR_CODE" },
      ];
      vi.stubGlobal("fetch", mockFetch({ status: 200, body: sessions }));

      const manager = makeManager();
      const active = await manager.listActiveSessions();

      expect(active).toHaveLength(2);
      expect(active.map((s) => s.name)).toEqual(["s1", "s4"]);
      for (const session of active) {
        expect(session.status).toBe("WORKING");
      }
    });

    it("returns empty array when no sessions are WORKING", async () => {
      const sessions: WahaSession[] = [
        { name: "s1", status: "STOPPED" },
        { name: "s2", status: "FAILED" },
      ];
      vi.stubGlobal("fetch", mockFetch({ status: 200, body: sessions }));

      const manager = makeManager();
      const active = await manager.listActiveSessions();

      expect(active).toEqual([]);
    });
  });

  describe("HTTP error handling", () => {
    it("throws on non-ok HTTP response", async () => {
      vi.stubGlobal(
        "fetch",
        mockFetch({ status: 401, body: "Unauthorized" }),
      );

      const manager = makeManager();
      await expect(manager.startSession("my-session")).rejects.toThrow(/401/);
    });

    it("throws on 500 server error", async () => {
      vi.stubGlobal(
        "fetch",
        mockFetch({ status: 500, body: "Internal Server Error" }),
      );

      const manager = makeManager();
      await expect(manager.getSessionStatus("any")).rejects.toThrow(/500/);
    });

    it("includes the path in the error message", async () => {
      vi.stubGlobal(
        "fetch",
        mockFetch({ status: 404, body: "Not Found" }),
      );

      const manager = makeManager();
      await expect(manager.deleteSession("ghost")).rejects.toThrow(/\/api\/sessions\/ghost/);
    });
  });

  describe("startSession / stopSession / deleteSession", () => {
    it("startSession calls the correct endpoint", async () => {
      const fetchMock = mockFetch({ status: 200, body: {} });
      vi.stubGlobal("fetch", fetchMock);

      await makeManager().startSession("my-sess");

      const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(`${BASE_URL}/api/sessions/my-sess/start`);
      expect(opts.method).toBe("POST");
    });

    it("stopSession calls the correct endpoint", async () => {
      const fetchMock = mockFetch({ status: 200, body: {} });
      vi.stubGlobal("fetch", fetchMock);

      await makeManager().stopSession("my-sess");

      const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(`${BASE_URL}/api/sessions/my-sess/stop`);
      expect(opts.method).toBe("POST");
    });

    it("deleteSession calls DELETE on the correct endpoint", async () => {
      const fetchMock = mockFetch({ status: 200, body: {} });
      vi.stubGlobal("fetch", fetchMock);

      await makeManager().deleteSession("my-sess");

      const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(`${BASE_URL}/api/sessions/my-sess`);
      expect(opts.method).toBe("DELETE");
    });
  });

  describe("sendText", () => {
    it("calls POST /api/sendText with correct payload", async () => {
      const fetchMock = mockFetch({ status: 200, body: { sent: true } });
      vi.stubGlobal("fetch", fetchMock);

      await makeManager().sendText("my-sess", "60123456789@c.us", "Hello!");

      const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(`${BASE_URL}/api/sendText`);
      expect(opts.method).toBe("POST");
      expect(JSON.parse(opts.body as string)).toEqual({
        session: "my-sess",
        chatId: "60123456789@c.us",
        text: "Hello!",
      });
    });
  });

  describe("X-Api-Key header", () => {
    it("includes the API key in every request", async () => {
      const fetchMock = mockFetch({ status: 200, body: [] });
      vi.stubGlobal("fetch", fetchMock);

      await makeManager().listActiveSessions();

      const [, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((opts.headers as Record<string, string>)["X-Api-Key"]).toBe(API_KEY);
    });
  });

  describe("createWahaManager factory", () => {
    it("returns null when env vars are absent", () => {
      const originalUrl = process.env.WAHA_API_URL;
      const originalKey = process.env.WAHA_API_KEY;
      delete process.env.WAHA_API_URL;
      delete process.env.WAHA_API_KEY;

      const manager = createWahaManager();
      expect(manager).toBeNull();

      process.env.WAHA_API_URL = originalUrl;
      process.env.WAHA_API_KEY = originalKey;
    });

    it("returns a WahaManager when env vars are set", () => {
      process.env.WAHA_API_URL = "http://localhost:3000";
      process.env.WAHA_API_KEY = "my-key";

      const manager = createWahaManager();
      expect(manager).toBeInstanceOf(WahaManager);

      delete process.env.WAHA_API_URL;
      delete process.env.WAHA_API_KEY;
    });
  });
});
