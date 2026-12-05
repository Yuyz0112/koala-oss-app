---
name: create-video
description: 把一期已经定稿的科技周报（CMS 里的若干条新闻）做成 Koala 周报视频：配音 + 代码画面 + 片头片尾。当用户想把某一周 / 某些 id 的周报做成视频时使用。
argument-hint: <ids，如 1795-1802 或 1795,1797> [片名 weekly-<年>w<周>]
allowed-tools: Bash(deno:*), Bash(node:*), Bash(npx:*), Bash(gh:*), Bash(ffmpeg:*), Bash(ffprobe:*)
---

# 把周报做成视频

视频工程在 `/Users/yanzhen/fiddle/auto-video-demo`（下面叫「视频仓库」，Remotion）。动手前先读它的 `CLAUDE.md` 和 `remotion/weekly/WEEKLY.md`（画面标准、章节写法、素材和读音规矩都在里面，这里不重复）。样板是第 47 周 `films/weekly-2026w47/`。

前提：用户已经在 CMS 里把这几条的文字改定了。视频不改文字；觉得哪句不好念或不好演，提给用户，由用户改库，再重新导出。

## 0. 参数

- `ids`：出场顺序就是写的顺序。
- 片名：没给就按今天的 ISO 周：`weekly-$(date +%G)w$(date +%V | sed 's/^0//')`。和已有的片重名就停下问用户。

## 1. 导出条目

```bash
cd mcp-servers && deno run -A --node-modules-dir=auto ../.claude/skills/create-video/scripts/export-items.ts <ids> <scratchpad>/items.json
```

## 2. 搭骨架

```bash
cd /Users/yanzhen/fiddle/auto-video-demo
HTTPS_PROXY=http://127.0.0.1:7897 node scripts/weekly-new.mjs <片名> <scratchpad>/items.json
```

生成 `film.json` 旁白草稿、`script/sources/` 一手资料、每章一个占位画面，并在 `remotion/Root.tsx` 挂上。抓不到的资料脚本会说，手动补。

## 3. 过一遍旁白

打开 `films/<片名>/script/film.json`，只看两件事，不改字：

- **断句**：每行一个意思，别太长（字幕 30 字一屏）；太碎的小句并回去。停顿（`gap`）脚本已按逗号 0.3 / 句号 0.55 / 进点评 0.9 填好。
- **读音**：英文缩写、型号、带数字的名字。`SAY` 表里有的已经自动写进 `say`；新出现又拿不准的，合成两三种写法给用户听（MiniMax 单句合成），用户选定后写进 `say`，并加到 `scripts/weekly-new.mjs` 的 `SAY` 表。

## 4. 配音

```bash
node scripts/narrate.mjs <片名>
```

直接用正式的 Koala 嗓音（MiniMax，`film.json` 里没有 `voice` 项）：文字已定稿，跳过 MiMo 调试期，免得换嗓音后时间轴变、画面重排。报 `1008 insufficient balance` 就停下请用户充值，充好后重跑（已合成的句子有缓存，不重复收费；`.cache/<片名>/vo` 别删）。

## 5. 做画面（一章一个 fork，并行）

先把每条的资料扫一遍（`script/sources/*.md`、`.meta`），给每章想好：这条最能"演"的是什么（真实界面复刻、项目自己的图/视频、按数据复刻的图表），点评段要指着什么说话。然后一章派一个 fork，同一条消息里全部发出，brief 照下面的模板填：

```
你是 fork。任务：把周报第 N 条 cNN · <项目名>（CMS <id>，组件 <Comp>，文件 films/<片名>/scenes/<slug>.tsx，META n=N）从占位画面做成动态章节。先读 remotion/weekly/WEEKLY.md，结构照抄 films/weekly-2026w47/scenes/unkernel.tsx。旁白和时间轴已就绪（film.lines("cNN")，共 K 句，cNN_RR 起是点评）。

规则：
- 只改你自己的 scenes/<slug>.tsx，素材放 public/<片名>/<slug>/。不要动 parts.tsx、look.ts、index.tsx、film.json、timeline.ts、remotion/stage 或其他章节。
- 事实来源：films/<片名>/script/sources/<slug>.md（.meta）；不够就用 gh api 或走代理 http://127.0.0.1:7897 抓 <官网/仓库>。
- 这条的画面想法：<你想好的主画面、可用的素材、点评要指的东西>。
- 出静图用自己的 BUNDLE_DIR=.cache/bundle-<slug>。
- 验证：npx tsc --noEmit -p . 通过；node scripts/stills.mjs <片名>-cNN <片名>-cNN <每个镜头 1–2 帧> 出图并亲眼看 sheet.jpg，修掉重叠、出框、换行。不要渲染视频。
- 汇报（简洁，中文）：每句旁白对应的画面、用了哪些素材及出处、哪些是示意 / 自算数字、遗留问题、sheet.jpg 路径。
```

fork 交回来后自己看一遍每章的 `sheet.jpg`，不合格的用 SendMessage 打回同一个 fork 改。

## 6. 给用户看

先渲 720p 草稿给用户看（比出一堆静图更直观）：

```bash
node scripts/render.mjs <片名> --draft
```

把 `out/<片名>/draft/film.mp4` 给用户，附每章一两句说明和待确认清单（见第 8 步）。按反馈改，改哪章就只重渲哪章（`render.mjs <片名> cNN --draft`）。

## 7. 出成片

```bash
node scripts/render.mjs <片名>
node scripts/check-render.mjs <片名>
```

片头片尾用 `prerendered/` 里的成品直接拼，不重渲。改过 `say` 或旁白后时长会变，受影响的章都要重渲；check-render 报不一致就重渲那一章。只换了片头片尾时用 `--join`。

## 8. 交付

告诉用户成片路径、时长，并列出需要用户确认的：

- 第三方视频 / 照片素材（版权）
- 画面里标了「示意」的内容
- 自己算出来的数字（倍数、百分比、数量）
- 拿不准的读音

用户说提交再提交（commit message 不加 Claude 署名）。
