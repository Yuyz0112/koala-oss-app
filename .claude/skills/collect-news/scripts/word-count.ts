/**
 * Word count guard for news content, mirroring the CMS editor's counter
 * (cms/src/pages/NewsEditor.tsx countWords): each CJK char counts 1,
 * each whitespace-separated pure-ASCII-letter token counts 1, the rest 0.
 *
 * Usage (pre-check a draft without side effects):
 *   deno run word-count.ts '<json>'
 */

export const MAX_WORDS = 200;

export function countWords(text: string) {
  const chineseChars = text.match(/[一-龥]/g);
  const englishWords = text
    .split(/\s+/)
    .filter((word) => /^[a-zA-Z]+$/.test(word));
  return (chineseChars ? chineseChars.length : 0) + englishWords.length;
}

/** Exits the process if content exceeds MAX_WORDS. */
export function assertWordLimit(content: string) {
  const n = countWords(content ?? "");
  if (n > MAX_WORDS) {
    console.error(
      `Content too long: ${n} words (limit ${MAX_WORDS}, same count as CMS). Trim ${n - MAX_WORDS}+ words and retry.`,
    );
    Deno.exit(1);
  }
}

if (import.meta.main) {
  const news = JSON.parse(Deno.args[0]);
  const n = countWords(news.content ?? "");
  console.log(`${n}/${MAX_WORDS} ${n > MAX_WORDS ? "OVER" : "OK"}`);
  if (n > MAX_WORDS) Deno.exit(1);
}
