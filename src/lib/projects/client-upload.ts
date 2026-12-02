/** Browser helpers shared by the Project panel and the chat paperclip (no server imports). */

/** "DBA4123_Table_4.docx" → "DBA4123 Table 4" (a readable project title from the first uploaded file). */
export function projectTitleFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return (base.length >= 3 ? base : `Academic project ${new Date().toISOString().slice(0, 10)}`).slice(0, 200);
}

export async function createProjectRequest(title: string): Promise<{ id: string } | { error: string }> {
  try {
    const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
    const body = (await res.json()) as { project?: { id: string }; error?: { message?: string } };
    return res.ok && body.project ? { id: body.project.id } : { error: body.error?.message ?? "Could not create the project." };
  } catch {
    return { error: "Network error while creating the project." };
  }
}

/** Upload one file with progress; resolves with an error message or null on success. */
export function uploadProjectDocument(projectId: string, file: File, onProgress?: (pct: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/projects/${projectId}/documents`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(null);
      try {
        resolve((JSON.parse(xhr.responseText) as { error?: { message?: string } }).error?.message ?? `Upload failed (${xhr.status})`);
      } catch {
        resolve(`Upload failed (${xhr.status})`);
      }
    };
    xhr.onerror = () => resolve("Network error during upload.");
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
