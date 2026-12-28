"use client";

import { useCallback, useMemo, useState } from "react";
import { Model } from "survey-core";
import { Survey } from "survey-react-ui";
import "survey-core/survey-core.min.css";

/** Slugs that require an access code before the survey loads */
const ACCESS_CODES: Record<string, string> = {
  "expert-review": "IUC2026",
};

function AccessCodeGate({ onCheck }: { onCheck: (code: string) => boolean }) {
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm text-center">
      <div className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-[#1a1a2e]/5 text-[#1a1a2e]">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </div>
      <h2 className="text-lg font-semibold text-gray-900">Access Code Required</h2>
      <p className="mt-1 text-sm text-gray-600">
        This survey is for invited experts only. Please enter the access code you received.
      </p>
      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!onCheck(code)) setWrong(true);
        }}
      >
        <input
          type="text"
          value={code}
          onChange={(e) => { setCode(e.target.value); setWrong(false); }}
          placeholder="Enter access code"
          className={`w-full rounded-lg border px-4 py-2.5 text-center text-sm tracking-widest uppercase text-gray-900 placeholder:text-gray-400 ${wrong ? "border-red-400 bg-red-50" : "border-gray-300"} focus:border-[#1a1a2e] focus:outline-none focus:ring-1 focus:ring-[#1a1a2e]`}
          autoFocus
        />
        {wrong && (
          <p className="mt-2 text-sm text-red-600">Incorrect access code. Please try again.</p>
        )}
        <button
          type="submit"
          className="mt-4 w-full rounded-lg bg-[#1a1a2e] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1a1a2e]/90 transition-colors"
        >
          Continue
        </button>
      </form>
    </div>
  );
}

interface SurveyRunnerProps {
  slug: string;
  schema: object;
}

export function SurveyRunner({ slug, schema }: SurveyRunnerProps) {
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(!ACCESS_CODES[slug]);

  const survey = useMemo(() => {
    const model = new Model(schema);
    return model;
  }, [schema]);

  const handleComplete = useCallback(async (sender: Model) => {
    try {
      const res = await fetch("/api/survey/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          data: sender.data,
          respondentMeta: {
            userAgent: navigator.userAgent,
            timestamp: new Date().toISOString(),
            timeSpentSeconds: sender.timeSpent,
          },
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        setError(err?.error?.message ?? "Failed to submit. Please try again.");
        return;
      }

      setSubmitted(true);
    } catch {
      setError("Network error. Please check your connection and try again.");
    }
  }, [slug]);

  survey.onComplete.add(handleComplete);

  if (!unlocked) {
    return (
      <AccessCodeGate
        onCheck={(code) => {
          if (code.toUpperCase() === ACCESS_CODES[slug]?.toUpperCase()) {
            setUnlocked(true);
            return true;
          }
          return false;
        }}
      />
    );
  }

  if (submitted) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-6 text-center">
        <p className="text-green-800 font-medium">Thank you! Your response has been recorded.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
        <p className="text-red-800">{error}</p>
        <button
          onClick={() => { setError(null); survey.clear(false); }}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-white hover:bg-red-700"
        >
          Try again
        </button>
      </div>
    );
  }

  return <Survey model={survey} />;
}
