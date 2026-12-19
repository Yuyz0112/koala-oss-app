/**
 * 列出最近已收录的新闻，给找候选时去重用。
 *
 * Usage（在 mcp-servers/ 下跑，读那里的 .env）:
 *   deno run -A --node-modules-dir=auto ../.claude/skills/source-news/scripts/list-recent.ts [回看天数，默认 90] > <scratchpad>/exclude.tsv
 * 输出每行：id \t 日期 \t url \t title
 */
import "jsr:@std/dotenv@0.225.3/load";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const days = Number(Deno.args[0] ?? 90);
if (!Number.isFinite(days) || days <= 0) {
  console.error("Usage: list-recent.ts [回看天数]");
  Deno.exit(1);
}
const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_KEY")!);
const { data, error } = await sb
  .from("news")
  .select("id,created_at,url,title")
  .gte("created_at", since)
  .order("id", { ascending: false })
  .limit(2000);
if (error) {
  console.error(error);
  Deno.exit(1);
}
for (const r of data!) {
  console.log([r.id, String(r.created_at).slice(0, 10), r.url, r.title].join("\t"));
}
console.error(`${data!.length} 条，自 ${since} 起`);
