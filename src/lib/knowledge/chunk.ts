export interface ChunkOptions {
  /** Target maximum characters per chunk. */
  size?: number;
  /** Characters of overlap carried from the end of the previous chunk. */
  overlap?: number;
}

/** Normalise whitespace while keeping paragraph breaks. */
export function normaliseText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\f\v ]+/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/^ +| +$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Split text into overlapping chunks on paragraph, then sentence, boundaries.
 * Never drops content: oversize paragraphs are split by sentence, then hard-split.
 */
export function chunkText(text: string, { size = 1200, overlap = 150 }: ChunkOptions = {}): string[] {
  const clean = normaliseText(text);
  if (!clean) return [];
  const pieces: string[] = [];
  for (const para of clean.split(/\n\n+/)) {
    if (para.length <= size) {
      pieces.push(para);
      continue;
    }
    for (const sentence of para.split(/(?<=[.!?])\s+/)) {
      if (sentence.length <= size) pieces.push(sentence);
      else for (let i = 0; i < sentence.length; i += size) pieces.push(sentence.slice(i, i + size));
    }
  }

  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const candidate = current ? `${current}\n\n${piece}` : piece;
    if (candidate.length <= size) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    const tail = overlap > 0 && current ? current.slice(-overlap).replace(/^\S*\s/, "") : "";
    current = tail && tail.length + piece.length + 2 <= size ? `${tail}\n\n${piece}` : piece;
  }
  if (current) chunks.push(current);
  return chunks;
}
