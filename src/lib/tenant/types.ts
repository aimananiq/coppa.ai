export type WahaStatus = "disconnected" | "pairing" | "connected" | "failed";
export type HermesStatus = "inactive" | "active" | "generating";
export type AiProvider = "platform" | "byok" | "topup";
export type Tier = "free" | "basic" | "pro";
export type GenerationStatus = "started" | "extracting" | "searching" | "generating" | "completed" | "failed";
export type Channel = "whatsapp" | "web";

export interface TenantConfig {
  institutionId: string;
  wahaSessionId: string | null;
  wahaPhone: string | null;
  wahaStatus: WahaStatus;
  wahaLastActive: string | null;
  googleDriveToken: string | null;
  googleDriveFolderId: string | null;
  googleDriveConnected: boolean;
  hermesProfileId: string | null;
  hermesStatus: HermesStatus;
  aiProvider: AiProvider;
  aiApiKey: string | null;
  tier: Tier;
  onboardingComplete: boolean;
}

export interface GenerationEvent {
  id: string;
  institutionId: string;
  userId: string;
  courseCode: string;
  courseName: string;
  channel: Channel;
  status: GenerationStatus;
  documentsGenerated: number;
  avgQualityScore: number | null;
  retriesUsed: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  costMyr: number;
  model: string | null;
  durationMs: number | null;
  driveFolderUrl: string | null;
  startedAt: string;
  completedAt: string | null;
}

export const TIER_LIMITS: Record<
  Tier,
  { maxGenerations: number; maxRetries: number; qualityTarget: number; maxRefs: number }
> = {
  free: { maxGenerations: 2, maxRetries: 0, qualityTarget: 85, maxRefs: 5 },
  basic: { maxGenerations: 10, maxRetries: 3, qualityTarget: 90, maxRefs: 10 },
  pro: { maxGenerations: -1, maxRetries: 5, qualityTarget: 90, maxRefs: 15 },
};
