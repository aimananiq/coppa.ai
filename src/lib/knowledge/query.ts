// Note: words that are meaningful in Malay (e.g. "had" = limit) are deliberately NOT treated as stopwords.
const STOPWORDS = new Set(
  (
    // English
    "the a an and or of to in on for with by at from as is are was were be been being this that these those it its " +
    "what which who whom how why when where can could should would will shall may might must do does did done have has " +
    "i me my we our you your they them their he she his her please help tell about into over under than then there here " +
    "any all some each other such only also not no yes just very more most much many make made need needs " +
    // Malay
    "dan atau yang di ke dari untuk dengan pada ini itu adalah ialah akan boleh tidak ada saya kami kita anda mereka " +
    "dia ia tolong apa bagaimana kenapa bila mana sila juga lagi sahaja hanya dalam oleh bagi"
  ).split(" "),
);

/**
 * Turn a natural-language request into an OR query for websearch_to_tsquery:
 * keeps distinctive terms (≥3 chars, not stopwords), max 12, so long messages
 * still match relevant passages; ranking orders results by how many terms match.
 */
export function buildSearchQuery(text: string): string | null {
  const terms: string[] = [];
  for (const raw of text.toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3 || STOPWORDS.has(raw) || terms.includes(raw)) continue;
    terms.push(raw);
    if (terms.length === 12) break;
  }
  return terms.length ? terms.join(" or ") : null;
}
