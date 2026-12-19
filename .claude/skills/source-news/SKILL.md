---
name: source-news
description: 为科技周报大范围搜集候选新闻：读订阅 newsletter + 多个 subagent 分方向搜 HN / GitHub / 官方博客 / 社区，去掉已收录的，汇总成推荐表交给用户挑，挑完走 /collect-news。当用户说「新的一周」「收集 candidates」「找找这周的新闻」时使用。
argument-hint: [天数，默认 7；停更后可以给 14、21、30]
allowed-tools: Bash(deno:*), Bash(himalaya:*), Bash(curl:*), Bash(gh:*), Bash(jq:*), Bash(date:*), WebFetch, WebSearch, Agent
---

# 搜集周报候选

只负责找和推荐，**不入库**。用户挑完后，用 `/collect-news` 收录。

## 0. 定时间窗

- 窗口 = 今天往前 N 天（参数，默认 7）。停更过就按用户说的拉长。
- HN Algolia 要用 unix 时间戳，用 macOS date 算：`date -j -u -f %Y-%m-%d <起始日> +%s`，再用 `date -r <ts>` 反查确认。
- 中间文件都放本会话的 scratchpad，下面记作 `$S`。

## 1. 生成去重名单

```bash
cd mcp-servers && deno run -A --node-modules-dir=auto ../.claude/skills/source-news/scripts/list-recent.ts 90 > $S/exclude.tsv
```

回看 90 天，比窗口长得多：同一个项目隔几周会再火一次，已经收过的不要再报。同一项目出了新的大版本可以报，但要注明以前收过。

本轮已经报给用户、但还没入库的候选，也追加到 `$S/exclude.tsv`。这样用户要求「再找一些」时不会重复。

## 2. 读订阅 newsletter（主线程做）

邮箱 smartx 账号，按发件人逐个搜，时间取窗口起点：

```bash
for q in console.dev hackernewsletter tldrnewsletter ui.dev cooperpress kaitchup turingpost; do
  himalaya envelope search -a smartx -s 30 --json after <起始日> and from $q 2>/dev/null \
    | jq -r --arg q $q '(.envelopes[]? // .[]?) | "\($q)\t\(.id)\t\(.date[0:10])\t\(.subject)"'
done
himalaya message read -a smartx <id> > $S/mail/<id>.txt
```

- console.dev 和 Hacker Newsletter 最重要，Show HN 这一段尤其要看。
- 正文只取 `text/plain` 段。链接很长，先用 sed 替换掉再看；跳转短链用 `curl -s -o /dev/null -w '%{redirect_url}'` 解开。
- 先把这里拿到的候选列出来，也追加进 exclude，避免 subagent 重复去找。

## 3. 分方向派 subagent（并行，一条消息发出）

用 `subagent_type: sonnet55`，跑在后台，5 个方向各一个。用户的长期偏好是：**非 AI 的、有意思、有深度的内容要够多，好玩实用的工具要够多**，AI 内容不能把列表占满。

| 方向 | 重点渠道 |
|---|---|
| AI 模型与 Agent 工具 | 模型厂商博客（含 DeepSeek、Qwen、Kimi、GLM、MiniMax 等国内厂商）、HF trending、arXiv 热门、GitHub trending 里的 AI 项目 |
| 开源开发工具与语言运行时 | GitHub trending（日、周，分语言看）、`gh search repos --created ">起始日" --sort stars`、Show HN、各语言和框架官方博客的版本发布 |
| 非 AI 深度：系统、基础设施、安全、硬件 | OS/内核、数据库、编译器、网络、安全研究、逆向/复古计算；Cloudflare、Fly、Tailscale、Oxide、LWN 等工程博客；云厂商对开发者有意义的发布 |
| 好玩实用的工具 | Show HN（Algolia 搜 `tags=show_hn`）、Product Hunt、r/selfhosted、r/commandline、Mac 应用、终端小玩具、浏览器扩展、硬件小制作。AI 味的最多 3 条，判断标准是「观众今天想装上试试吗」 |
| 社区热点与中文源 | HN 高分帖（Algolia `tags=story`，points>300）、Lobsters、Reddit（r/programming、r/LocalLLaMA）；中文源：V2EX、少数派、InfoQ 中文、阮一峰周刊、国产开源项目和国内公司的技术发布 |

每个 subagent 的 prompt 用下面的骨架，把方向和渠道填进去：

```
你在为一份中文科技周报（Koala 周报，受众是开发者，按视频口播）找候选新闻。时间窗：<起始日> 至 <今天>。你的方向：<方向>。

要求：
- 渠道：<重点渠道>。WebSearch 默认用 standard 模式，近期内容难找再用 extended；配合 WebFetch、curl、gh。
- HN 用 Algolia：curl -s 'https://hn.algolia.com/api/v1/search?tags=story&numericFilters=created_at_i><起始时间戳>,points>300&hitsPerPage=100'
- GitHub 仓库用 gh api repos/O/R --jq '"\(.stargazers_count) \(.license.spdx_id) \(.created_at[0:10])"' 核实。
- 本地网络不稳定（curl rc=35、TLS eof、超时），重试即可。
- 每条都要亲自打开原始页面，确认发布或走红的日期落在窗口内；拿不准的标注出来。
- 优先：开源、开发者能上手、有具体数字或技术亮点的。去掉纯融资、营销稿、传闻、纯观点文章、小修小补的版本。
- 去重：读 $S/exclude.tsv（id、日期、url、标题），已收录的项目不要再报；同项目出了新的大版本可以报，但要注明。
- 不要写文件，不要入库。

交回 8–12 条，按推荐度排序，每条一行：
名称 | 原始 URL（优先仓库或官方公告，不要给 HN 链接） | 日期及依据 | 热度（HN 分数、star 数等） | 一句话：是什么 + 为什么值得关注（带具体数字或技术点） | 建议 tags（AI/HARDWARE/FRONTEND/BACKEND/SECURITY/IOT/CLOUD/STARTUPS/DATA/TOOL）
最后一行列出搜过但放弃的显眼条目，以及放弃原因。中文回答。
```

窗口超过两周时，让每个 subagent 交回 15–25 条。

等 subagent 期间，主线程自己补两个源：HN Algolia `tags=show_hn&numericFilters=created_at_i>…,points>60`，以及 GitHub trending 周榜（总榜加 go、rust、typescript、python、swift）。

## 4. 汇总给用户

所有 subagent 回来后，跨方向去重（同一事件只留一条，多个来源可以合成一条），再对照 exclude 核一遍，然后输出：

- **推荐**，约 10 条，用表格：`# | 条目（日期，热度）| 一句话（带数字）| 链接`。排序时兼顾配比：AI 不超过三分之一，至少有 3 条非 AI 的深度内容、2–3 条好玩工具。
- **备选**：一条一行，简短。
- **不推荐**：写清楚原因，比如权重没放出、只有二手报道、超出时间窗、原文打不开。
- **覆盖说明**：如实写出哪块搜得薄，比如中文社区、Reddit 抓不到。
- 结尾提示用户：挑好后把编号或链接发过来，再走 `/collect-news`。

用户说「某类太少」时，针对那一类再派一个 subagent 补搜，先把本轮已经列出的候选追加进 exclude。
