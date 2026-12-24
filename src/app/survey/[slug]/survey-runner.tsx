"use client";

import { useCallback, useMemo, useState } from "react";
import { Model } from "survey-core";
import { Survey } from "survey-react-ui";
import "survey-core/survey-core.min.css";

interface SurveyRunnerProps {
  slug: string;
  schema: object;
}

export function SurveyRunner({ slug, schema }: SurveyRunnerProps) {
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
