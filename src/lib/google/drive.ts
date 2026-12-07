import "server-only";
import { log } from "@/lib/log";
import { refreshAccessToken } from "./oauth";
import type { DriveFile } from "./types";

const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const BUFFER_MS = 60_000;

export class DriveManager {
  private refreshToken: string;
  private cachedAccessToken: string | null;
  private cachedExpiresAt: number;

  constructor(refreshToken: string, accessToken?: string, expiresAt?: number) {
    this.refreshToken = refreshToken;
    this.cachedAccessToken = accessToken ?? null;
    this.cachedExpiresAt = expiresAt ?? 0;
  }

  private async getToken(): Promise<string> {
    if (this.cachedAccessToken && Date.now() < this.cachedExpiresAt - BUFFER_MS) {
      return this.cachedAccessToken;
    }
    log.debug("google.drive: refreshing access token");
    const { accessToken, expiresAt } = await refreshAccessToken(this.refreshToken);
    this.cachedAccessToken = accessToken;
    this.cachedExpiresAt = expiresAt;
    return accessToken;
  }

  async createFolder(name: string, parentId?: string): Promise<DriveFile> {
    const token = await this.getToken();
    const body: Record<string, unknown> = { name, mimeType: FOLDER_MIME };
    if (parentId) body.parents = [parentId];

    log.debug("google.drive: createFolder", { name, parentId });
    const res = await fetch(`${FILES_URL}?fields=id,name,mimeType,webViewLink`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`createFolder failed (${res.status}): ${text}`);
    }
    return (await res.json()) as DriveFile;
  }

  async uploadPdf(fileName: string, pdfBuffer: Buffer, folderId: string): Promise<DriveFile> {
    const token = await this.getToken();
    const metadata = JSON.stringify({ name: fileName, parents: [folderId] });
    const boundary = "coppa_boundary_pdf_upload";

    const metaPart = [
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      metadata,
    ].join("\r\n");

    const pdfPart = [
      `--${boundary}`,
      "Content-Type: application/pdf",
      "",
    ].join("\r\n");

    const closing = `\r\n--${boundary}--`;

    const metaBytes = Buffer.from(metaPart + "\r\n", "utf-8");
    const pdfHeader = Buffer.from(pdfPart + "\r\n", "utf-8");
    const closingBytes = Buffer.from(closing, "utf-8");
    const multipart = Buffer.concat([metaBytes, pdfHeader, pdfBuffer, closingBytes]);

    log.debug("google.drive: uploadPdf", { fileName, folderId, bytes: pdfBuffer.length });
    const res = await fetch(`${UPLOAD_URL}&fields=id,name,mimeType,webViewLink`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
        "Content-Length": String(multipart.length),
      },
      body: multipart,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`uploadPdf failed (${res.status}): ${text}`);
    }
    return (await res.json()) as DriveFile;
  }

  async createCourseFolder(rootFolderId: string, courseCode: string, date: string): Promise<DriveFile> {
    const name = `${courseCode}_${date}`;
    log.debug("google.drive: createCourseFolder", { name, rootFolderId });
    return this.createFolder(name, rootFolderId);
  }
}
