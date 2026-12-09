"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Stepper, Card, TextField, IconButton, Icon, Button } from "@/components/m3";

interface Course {
  code?: string | null;
  name?: string | null;
  credits?: number | null;
  level?: string | null;
}

interface Clo {
  code: string;
  description: string;
}

interface Assessment {
  type: string;
  weight: number;
}

interface ProjectMetadata {
  course?: Course;
  clos?: Clo[];
  assessments?: Assessment[];
  slt?: Record<string, number>;
}

interface Project {
  id: string;
  title: string | null;
  metadata: ProjectMetadata | null;
}

interface UploadReviewProps {
  project: Project;
}

export function UploadReview({ project }: UploadReviewProps) {
  const router = useRouter();
  const meta = (project.metadata ?? {}) as ProjectMetadata;

  const [courseCode, setCourseCode] = useState(meta.course?.code ?? "");
  const [courseName, setCourseName] = useState(meta.course?.name ?? "");
  const [credits, setCredits] = useState(String(meta.course?.credits ?? ""));
  const [level, setLevel] = useState(meta.course?.level ?? "");
  const [clos, setClos] = useState<Clo[]>(meta.clos ?? []);
  const [assessments, setAssessments] = useState<Assessment[]>(meta.assessments ?? []);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assessmentTotal = assessments.reduce((sum, a) => sum + (Number(a.weight) || 0), 0);
  const weightWarning = assessments.length > 0 && Math.abs(assessmentTotal - 100) > 0.5;

  function updateClo(index: number, field: keyof Clo, value: string) {
    setClos((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  }

  function removeClo(index: number) {
    setClos((prev) => prev.filter((_, i) => i !== index));
  }

  function addClo() {
    setClos((prev) => [...prev, { code: "", description: "" }]);
  }

  function updateAssessment(index: number, field: keyof Assessment, value: string) {
    setAssessments((prev) =>
      prev.map((a, i) =>
        i === index ? { ...a, [field]: field === "weight" ? Number(value) : value } : a,
      ),
    );
  }

  function removeAssessment(index: number) {
    setAssessments((prev) => prev.filter((_, i) => i !== index));
  }

  function addAssessment() {
    setAssessments((prev) => [...prev, { type: "", weight: 0 }]);
  }

  async function handleGenerate() {
    setIsGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course: { code: courseCode, name: courseName, credits: Number(credits), level },
          clos,
          assessments,
        }),
      });
      const json = (await res.json()) as { generationId?: string; error?: { message: string } };
      if (!res.ok || json.error) {
        setError(json.error?.message ?? `Server error (${res.status}).`);
        return;
      }
      if (json.generationId) {
        router.push(`/workspace/upload/generate?generationId=${json.generationId}`);
      } else {
        router.push("/workspace/coursefiles");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto grid gap-6 p-4 sm:p-6">
      <Stepper steps={["Upload", "Review", "Generate"]} current={1} />

      {/* Course info card */}
      <Card variant="outlined" className="grid gap-4 p-6">
        <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
          Course Information
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Course code"
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
          />
          <TextField
            label="Course name"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
          />
          <TextField
            label="Credits"
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
            type="number"
          />
          <TextField
            label="Level (optional)"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            placeholder="e.g. Bachelor"
          />
        </div>
      </Card>

      {/* CLOs */}
      <Card variant="outlined" className="grid gap-4 p-6">
        <div className="flex items-center justify-between">
          <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
            Course Learning Outcomes
          </p>
          <Button variant="text" icon="add" onClick={addClo} type="button" size="small">
            Add CLO
          </Button>
        </div>
        {clos.length === 0 ? (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            No CLOs detected. Add them manually.
          </p>
        ) : (
          <div className="grid gap-3">
            {clos.map((clo, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="w-24 shrink-0">
                  <TextField
                    label="Code"
                    value={clo.code}
                    onChange={(e) => updateClo(i, "code", e.target.value)}
                  />
                </div>
                <div className="flex-1">
                  <TextField
                    label="Description"
                    value={clo.description}
                    onChange={(e) => updateClo(i, "description", e.target.value)}
                  />
                </div>
                <div className="pt-3">
                  <IconButton icon="delete" label={`Remove CLO ${i + 1}`} onClick={() => removeClo(i)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Assessments */}
      <Card variant="outlined" className="grid gap-4 p-6">
        <div className="flex items-center justify-between">
          <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
            Assessment Strategy
          </p>
          <Button variant="text" icon="add" onClick={addAssessment} type="button" size="small">
            Add assessment
          </Button>
        </div>
        {assessments.length === 0 ? (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            No assessments detected. Add them manually.
          </p>
        ) : (
          <div className="grid gap-3">
            {assessments.map((a, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="flex-1">
                  <TextField
                    label="Type"
                    value={a.type}
                    onChange={(e) => updateAssessment(i, "type", e.target.value)}
                    placeholder="e.g. Final Exam"
                  />
                </div>
                <div className="w-28 shrink-0">
                  <TextField
                    label="Weight (%)"
                    value={String(a.weight)}
                    onChange={(e) => updateAssessment(i, "weight", e.target.value)}
                    type="number"
                  />
                </div>
                <div className="pt-3">
                  <IconButton
                    icon="delete"
                    label={`Remove assessment ${i + 1}`}
                    onClick={() => removeAssessment(i)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        {weightWarning && (
          <div className="flex items-start gap-3 rounded-[12px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] p-4">
            <Icon name="warning" size={20} aria-hidden />
            <p className="text-[14px] leading-[20px]">
              Assessment weights must sum to 100% (currently {assessmentTotal.toFixed(1)}%).
            </p>
          </div>
        )}
      </Card>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] p-4"
        >
          <Icon name="error" size={20} aria-hidden />
          <span className="text-[14px] leading-[20px]">{error}</span>
        </div>
      )}

      {/* Footer */}
      <div className="flex justify-between gap-3 pt-2">
        <Button variant="outlined" onClick={() => router.back()} type="button">
          Back
        </Button>
        <Button
          variant="filled"
          icon="auto_awesome"
          onClick={handleGenerate}
          disabled={isGenerating}
          type="button"
        >
          {isGenerating ? "Starting…" : "Generate"}
        </Button>
      </div>
    </div>
  );
}
