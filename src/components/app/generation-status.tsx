"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { ScoreRing } from "@/components/m3/score-ring";

interface GenerationEvent {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string;
  documents_generated: number;
  avg_quality_score: number | null;
  duration_ms: number | null;
  started_at: string;
  completed_at: string | null;
  channel: string | null;
}

interface StatusResponse {
  active: boolean;
  event: GenerationEvent | null;
}

/* ---------- SSE types ---------- */

interface SseProgressData {
  stage: string;
  message: string;
  percent: number;
  docIndex?: number;
  score?: number;
  done?: boolean;
}

interface SseCompleteData {
  generationId: string;
  courseCode: string;
  courseName: string;
  avgScore: number;
  documentsGenerated: number;
  driveFolderUrl?: string;
}

interface CompletedStep {
  message: string;
  score?: number;
}

export interface GenerationStatusProps {
  /** When provided, the component consumes this SSE stream instead of polling. */
  sseResponse?: Response | null;
  /** Called when the SSE stream emits a `complete` event. */
  onComplete?: (result: { generationId: string; avgScore: number; courseCode: string }) => void;
}

/* ---------- Helpers ---------- */

function elapsed(startedAt: string): string {
  const ms = Date.now() - new Date(startedAt).getTime();
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "started": return "Starting...";
    case "extracting": return "Extracting course data...";
    case "searching": return "Searching references...";
    case "generating": return "Generating documents...";
    case "completed": return "Complete";
    case "failed": return "Failed";
    default: return status;
  }
}

/**
 * Parse a chunk of SSE text into individual frames.
 * Each frame has an `event` name and a JSON `data` string.
 */
function parseSseFrames(text: string): Array<{ event: string; data: string }> {
  const frames: Array<{ event: string; data: string }> = [];
  const blocks = text.split(/\n\n+/);
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    let event = "message";
    let data = "";
    for (const line of trimmed.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice("event:".length).trim();
      } else if (line.startsWith("data:")) {
        data = line.slice("data:".length).trim();
      }
    }
    if (data) {
      frames.push({ event, data });
    }
  }
  return frames;
}

/* ---------- Component ---------- */

export function GenerationStatus({ sseResponse, onComplete }: GenerationStatusProps) {
  /* ----- Polling state (existing behaviour) ----- */
  const [data, setData] = useState<StatusResponse | null>(null);
  const [tick, setTick] = useState(0);

  /* ----- SSE state ----- */
  const [percent, setPercent] = useState(0);
  const [currentStage, setCurrentStage] = useState("");
  const [completedSteps, setCompletedSteps] = useState<CompletedStep[]>([]);
  const [sseComplete, setSseComplete] = useState<SseCompleteData | null>(null);
  const [sseError, setSseError] = useState<string | null>(null);
  /** When SSE drops mid-generation, fall back to polling instead of showing error */
  const [sseFallback, setSseFallback] = useState(false);
  const stepsRef = useRef<HTMLDivElement>(null);

  // Stable ref for onComplete so we don't re-run the effect when it changes
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  /* ----- SSE consumer effect ----- */
  useEffect(() => {
    if (!sseResponse) return;

    const body = sseResponse.body;
    if (!body) {
      // Defer state update to avoid synchronous setState in effect
      queueMicrotask(() => setSseError("Response has no body"));
      return;
    }

    const reader = body.getReader();
    const decoder = new TextDecoder();
    let cancelled = false;
    // Buffer for incomplete SSE frames across chunks
    let buffer = "";

    async function consume() {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done || cancelled) break;

          buffer += decoder.decode(value, { stream: true });

          // Only process complete frames (separated by double newline)
          const lastDoubleNewline = buffer.lastIndexOf("\n\n");
          if (lastDoubleNewline === -1) continue;

          const complete = buffer.slice(0, lastDoubleNewline + 2);
          buffer = buffer.slice(lastDoubleNewline + 2);

          const frames = parseSseFrames(complete);
          for (const frame of frames) {
            if (cancelled) break;

            if (frame.event === "progress") {
              try {
                const d = JSON.parse(frame.data) as SseProgressData;
                setPercent(d.percent);
                setCurrentStage(d.message);
                if (d.done) {
                  setCompletedSteps((prev) => [
                    ...prev,
                    { message: d.message, score: d.score },
                  ]);
                }
              } catch { /* skip malformed */ }
            } else if (frame.event === "complete") {
              try {
                const d = JSON.parse(frame.data) as SseCompleteData;
                setSseComplete(d);
                setPercent(100);
                onCompleteRef.current?.({
                  generationId: d.generationId,
                  avgScore: d.avgScore,
                  courseCode: d.courseCode,
                });
              } catch { /* skip malformed */ }
            } else if (frame.event === "error") {
              try {
                const d = JSON.parse(frame.data) as { message: string };
                setSseError(d.message);
              } catch { /* skip malformed */ }
            }
          }
        }
      } catch (err) {
        if (!cancelled && !sseComplete) {
          // SSE stream dropped (timeout, network error) but generation continues server-side.
          // Fall back to polling mode instead of showing an error.
          console.warn("[GenerationStatus] SSE stream dropped, falling back to polling:", err);
          setSseFallback(true);
        }
      }
    }

    void consume();

    return () => {
      cancelled = true;
      reader.cancel().catch(() => {});
    };
  }, [sseResponse]);

  /* Auto-scroll the completed steps log */
  useEffect(() => {
    if (stepsRef.current) {
      stepsRef.current.scrollTop = stepsRef.current.scrollHeight;
    }
  }, [completedSteps]);

  /* ----- Polling effect (existing, skipped when SSE is active unless fallback) ----- */
  useEffect(() => {
    if (sseResponse && !sseFallback) return;

    let mounted = true;
    async function poll() {
      try {
        const res = await fetch("/api/generate/status");
        if (res.ok && mounted) {
          setData(await res.json());
        }
      } catch { /* ignore */ }
    }
    poll();
    // Poll every 5s while active, every 30s otherwise
    const interval = setInterval(poll, data?.active ? 5000 : 30000);
    return () => { mounted = false; clearInterval(interval); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sseResponse, sseFallback, data?.active]);

  /* ========== SSE-mode rendering ========== */

  if (sseResponse && !sseFallback) {
    // Real API error (not a network drop — those fall back to polling)
    if (sseError) {
      return (
        <div
          className="rounded-[16px] border-2 border-[var(--md-sys-color-error)] p-4"
          style={{ background: "var(--md-sys-color-error-container)" }}
          role="alert"
        >
          <div className="flex items-center gap-3">
            <Icon name="error" size={24} className="text-[var(--md-sys-color-error)]" />
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold text-[var(--md-sys-color-on-error-container)]">
                Generation failed
              </p>
              <p className="text-[12px] text-[var(--md-sys-color-on-error-container)]/70 mt-0.5">
                {sseError}
              </p>
            </div>
          </div>
        </div>
      );
    }

    // SSE complete is handled via onComplete callback (parent redirects).
    // If the callback is not set we still render the final state briefly.
    if (sseComplete && !onComplete) {
      return (
        <div
          className="rounded-[16px] border-2 border-[var(--md-sys-color-primary)] p-4"
          style={{ background: "var(--md-sys-color-primary-container)" }}
        >
          <div className="flex items-center gap-3">
            <Icon name="check_circle" size={24} fill className="text-[var(--md-sys-color-primary)]" />
            <p className="text-[14px] font-semibold text-[var(--md-sys-color-on-primary-container)]">
              Generation complete — {sseComplete.courseCode}
            </p>
          </div>
        </div>
      );
    }

    // In-progress SSE rendering
    return (
      <div
        className="rounded-[16px] border-2 border-[var(--md-sys-color-primary)] p-4"
        style={{ background: "var(--md-sys-color-primary-container)" }}
      >
        {/* Progress bar row */}
        <div className="flex items-center gap-3">
          <span
            className="text-[14px] font-semibold tabular-nums text-[var(--md-sys-color-on-primary-container)] min-w-[3ch] text-right"
            aria-label={`${percent}% complete`}
          >
            {percent}%
          </span>
          <div
            className="flex-1 h-2 rounded-full bg-[var(--md-sys-color-on-primary-container)]/10 overflow-hidden"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[var(--md-sys-color-primary)] transition-[width] duration-700"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        {/* Current stage label */}
        {currentStage && (
          <p className="mt-2 text-[14px] font-semibold text-[var(--md-sys-color-on-primary-container)]">
            {currentStage}
          </p>
        )}

        {/* Completed steps log */}
        {completedSteps.length > 0 && (
          <div
            ref={stepsRef}
            className="mt-3 max-h-40 overflow-y-auto space-y-1"
            aria-label="Completed generation steps"
          >
            {completedSteps.map((step, i) => (
              <div key={i} className="flex items-center gap-2">
                <Icon
                  name="check_circle"
                  size={18}
                  fill
                  className="text-[var(--md-sys-color-primary)] shrink-0"
                />
                <span className="text-[12px] text-[var(--md-sys-color-on-primary-container)]/80 flex-1 min-w-0">
                  {step.message}
                </span>
                {step.score != null && (
                  <span className="text-[12px] font-medium tabular-nums text-[var(--md-sys-color-on-primary-container)]">
                    {step.score}/100
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ========== Polling-mode rendering (unchanged) ========== */

  if (!data?.event) return null;

  const e = data.event;

  if (data.active) {
    return (
      <div
        className="rounded-[16px] border-2 border-[var(--md-sys-color-primary)] p-4"
        style={{ background: "var(--md-sys-color-primary-container)" }}
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <Icon name="hourglass_top" size={24} className="text-[var(--md-sys-color-primary)] animate-pulse" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-semibold text-[var(--md-sys-color-on-primary-container)]">
              {statusLabel(e.status)}
            </p>
            <p className="text-[12px] text-[var(--md-sys-color-on-primary-container)]/70">
              {e.course_code} — {e.course_name} · {elapsed(e.started_at)} elapsed
              {e.documents_generated > 0 && ` · ${e.documents_generated}/7 docs`}
            </p>
          </div>
          <div className="text-[12px] text-[var(--md-sys-color-on-primary-container)]/60">
            via {e.channel ?? "web"}
          </div>
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-[var(--md-sys-color-on-primary-container)]/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--md-sys-color-primary)] transition-[width] duration-500"
            style={{ width: `${Math.max(5, (e.documents_generated / 7) * 100)}%` }}
          />
        </div>
      </div>
    );
  }

  // Most recent completed/failed
  if (e.status === "completed") {
    return (
      <Link
        href={`/workspace/coursefiles`}
        className="flex items-center gap-3 rounded-[16px] border border-[var(--md-sys-color-outline-variant)] p-4 hover:bg-[var(--md-sys-color-surface-variant)] transition-colors"
      >
        <ScoreRing score={e.avg_quality_score ?? 0} size={40} />
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
            {e.course_code} — Generation complete
          </p>
          <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
            {e.documents_generated} docs · avg {e.avg_quality_score}/100 · {e.duration_ms ? `${Math.round(e.duration_ms / 60000)}m` : ""}
          </p>
        </div>
        <Icon name="arrow_forward" size={20} className="text-[var(--md-sys-color-on-surface-variant)]" />
      </Link>
    );
  }

  if (e.status === "failed") {
    return (
      <div className="flex items-center gap-3 rounded-[16px] border border-[var(--md-sys-color-error)] p-4">
        <Icon name="error" size={24} className="text-[var(--md-sys-color-error)]" />
        <div className="flex-1">
          <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
            {e.course_code} — Generation failed
          </p>
          <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
            Try uploading again
          </p>
        </div>
      </div>
    );
  }

  return null;
}
