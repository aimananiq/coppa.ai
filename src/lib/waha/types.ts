export type WahaSessionStatus = "STARTING" | "SCAN_QR_CODE" | "WORKING" | "FAILED" | "STOPPED";

export interface WahaSession {
  name: string;
  status: WahaSessionStatus;
  me?: { id: string; pushName: string };
}

export interface WahaConfig {
  apiUrl: string;
  apiKey: string;
}
