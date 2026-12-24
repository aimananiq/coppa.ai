"use client";

import { useState } from "react";
import { Icon } from "@/components/m3/icon";

interface Response {
  id: string;
  data: Record<string, unknown>;
  respondent_meta: Record<string, unknown>;
  submitted_at: string;
}

interface ResponseTableProps {
  responses: Response[];
}

const dateFmt = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short" });

export function SurveyResponseTable({ responses }: ResponseTableProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  // Extract all unique data keys across all responses for column headers
  const allKeys = new Set<string>();
  for (const r of responses) {
    for (const key of Object.keys(r.data)) {
      allKeys.add(key);
    }
  }
  const dataKeys = [...allKeys].sort();

  return (
    <div className="grid gap-4">
      <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
        {responses.length} responses · {dataKeys.length} data fields
      </p>

      <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
        <table className="w-full text-[13px] leading-[20px]">
          <thead>
            <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap sticky left-0 bg-[var(--md-sys-color-surface-container)]">
                #
              </th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                Submitted
              </th>
              {dataKeys.map((key) => (
                <th key={key} className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                  {key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {responses.map((r, idx) => (
              <tr
                key={r.id}
                className="border-t border-[var(--md-sys-color-outline-variant)] hover-row cursor-pointer"
                onClick={() => setExpanded(expanded === r.id ? null : r.id)}
              >
                <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface-variant)] sticky left-0 bg-[var(--md-sys-color-surface)]">
                  {responses.length - idx}
                </td>
                <td className="px-4 py-3 text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                  {dateFmt.format(new Date(r.submitted_at))}
                </td>
                {dataKeys.map((key) => {
                  const val = r.data[key];
                  const display = val === null || val === undefined
                    ? "—"
                    : typeof val === "object"
                      ? JSON.stringify(val)
                      : String(val);
                  return (
                    <td key={key} className="px-4 py-3 text-[var(--md-sys-color-on-surface)] max-w-[200px] truncate" title={display}>
                      {display}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
