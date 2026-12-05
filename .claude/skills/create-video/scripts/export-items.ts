/**
 * 把一期周报的条目从 Supabase 导出成 JSON，给 auto-video-demo 的 scripts/weekly-new.mjs 用。
 *
 * Usage（在 mcp-servers/ 下跑，读那里的 .env）:
 *   deno run -A --node-modules-dir=auto ../.claude/skills/create-video/scripts/export-items.ts <ids> <out.json>
 *   <ids>：1795-1802 或 1795,1797,1799（出场顺序就是这里写的顺序）
 */
import "jsr:@std/dotenv@0.225.3/load";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const [spec, out] = Deno.args;
if (!spec || !out) {
  console.error("Usage: export-items.ts <1795-1802 | 1795,1797> <out.json>");
  Deno.exit(1);
}
const ids = spec.split(",").flatMap((part) => {
  const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
  if (!m) throw new Error(`看不懂的 id：${part}`);
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
});

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_KEY")!);
const { data, error } = await sb.from("news").select("id,url,title,content,tags").in("id", ids);
if (error) {
  console.error(error);
  Deno.exit(1);
}
const byId = new Map(data!.map((r) => [r.id, r]));
const missing = ids.filter((id) => !byId.has(id));
if (missing.length) {
  console.error(`库里没有：${missing.join(", ")}`);
  Deno.exit(1);
}
const items = ids.map((id) => byId.get(id)!);
for (const r of items) {
  if (!/\n\s*点评[:：]/.test(r.content)) console.error(`注意：${r.id} 没有「点评：」段，整条会当介绍段`);
}
await Deno.writeTextFile(out, JSON.stringify(items, null, 2) + "\n");
for (const r of items) console.log(`${r.id}\t${r.title}`);
console.log(`→ ${out}`);
