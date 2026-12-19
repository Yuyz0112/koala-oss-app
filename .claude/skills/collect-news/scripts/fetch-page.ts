/**
 * 抓网页正文给 collect-news 写文案用，替代 r.jina.ai（省 token）。
 *
 * - GitHub 仓库：gh api 取元数据（star、许可证、建仓日期、简介）+ README 原文
 * - 其他网页：uvx trafilatura 提取正文为 markdown
 * - 正文过短（< 1500 字节）时在 stderr 提示 SHORT，改用 WebFetch 直接抓原 URL 兜底
 *
 * Usage:
 *   deno run -A .claude/skills/collect-news/scripts/fetch-page.ts <url>
 */

const MIN_BYTES = 1500;
const README_MAX = 12000;

const url = Deno.args[0];
if (!url) {
  console.error("Usage: fetch-page.ts <url>");
  Deno.exit(1);
}

async function run(cmd: string, args: string[]): Promise<string> {
  const { code, stdout, stderr } = await new Deno.Command(cmd, { args, stdout: "piped", stderr: "piped" }).output();
  const out = new TextDecoder().decode(stdout);
  if (code !== 0) throw new Error(`${cmd} ${args.join(" ")} 失败：${new TextDecoder().decode(stderr).trim()}`);
  return out;
}

let text: string;
const gh = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)\/?(?:[#?].*)?$/);
if (gh) {
  const repo = `${gh[1]}/${gh[2].replace(/\.git$/, "")}`;
  const meta = JSON.parse(await run("gh", ["api", `repos/${repo}`]));
  let readme = await run("gh", ["api", `repos/${repo}/readme`, "-H", "Accept: application/vnd.github.raw"]);
  if (readme.length > README_MAX) readme = readme.slice(0, README_MAX) + "\n\n…（README 已截断）";
  text = [
    `# ${meta.full_name}`,
    `description: ${meta.description ?? ""}`,
    `stars: ${meta.stargazers_count}  license: ${meta.license?.spdx_id ?? "none"}  created: ${meta.created_at.slice(0, 10)}  pushed: ${meta.pushed_at.slice(0, 10)}`,
    `homepage: ${meta.homepage ?? ""}  language: ${meta.language ?? ""}  topics: ${(meta.topics ?? []).join(", ")}`,
    "",
    readme,
  ].join("\n");
} else {
  text = await run("uvx", ["trafilatura", "-u", url, "--markdown", "--with-metadata"]);
}

console.log(text);
const bytes = new TextEncoder().encode(text).length;
if (bytes < MIN_BYTES) {
  console.error(`SHORT ${bytes} bytes：正文可能没提取全，用 WebFetch 直接抓 ${url} 兜底`);
}
