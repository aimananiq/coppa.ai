interface ValidationInput {
  courseCode: string;
  creditValue: number;
  clos: Array<{ id: string; statement: string; plo: string }>;
  assessmentWeights: number[];
  sltGrandTotal: number;
  weekCount: number;
}

interface ValidationError {
  field: string;
  issue: string;
  severity: "critical" | "warning";
}

interface ValidationResult {
  passed: boolean;
  errors: ValidationError[];
}

export function validateDocuments(input: ValidationInput): ValidationResult {
  const errors: ValidationError[] = [];

  const weightSum = input.assessmentWeights.reduce((a, b) => a + b, 0);
  if (weightSum !== 100) {
    errors.push({ field: "assessmentWeights", issue: `Weights sum to ${weightSum}%, must be 100%`, severity: "critical" });
  }

  const expectedSlt = input.creditValue * 40;
  if (Math.abs(input.sltGrandTotal - expectedSlt) > 5) {
    errors.push({ field: "sltGrandTotal", issue: `SLT is ${input.sltGrandTotal}, expected ~${expectedSlt} (${input.creditValue} credits x 40)`, severity: "warning" });
  }

  if (input.clos.length === 0) {
    errors.push({ field: "clos", issue: "No CLOs defined", severity: "critical" });
  }

  for (const clo of input.clos) {
    if (!clo.plo || clo.plo.trim() === "") {
      errors.push({ field: `${clo.id}.plo`, issue: `${clo.id} has no PLO mapping`, severity: "critical" });
    }
  }

  if (input.weekCount !== 14) {
    errors.push({ field: "weekCount", issue: `${input.weekCount} weeks, expected 14`, severity: "warning" });
  }

  return { passed: errors.filter(e => e.severity === "critical").length === 0, errors };
}
