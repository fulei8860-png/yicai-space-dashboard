#!/usr/bin/env node
/**
 * 异彩空间 · Obsidian Vault → 动态看板 JSON + SVG + README 自动同步引擎
 * 零外部依赖，兼容 Node 18+
 *
 * 读取：G:\My Drive\异彩空间-数据中心
 * 输出：
 *   - data/dashboard.json          （看板前端结构化数据源，不含本地隐私路径与完整正文）
 *   - assets/live-overview.svg     （README 顶部动态概览 SVG 卡片）
 *   - README.md 动态区块更新        （<!-- DYNAMIC-DASHBOARD:START/END -->）
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const VAULT_ROOT = process.env.YICAI_VAULT_ROOT || "G:\\My Drive\\异彩空间-数据中心";
const DATA_OUT = path.join(PROJECT_ROOT, "data", "dashboard.json");
const SVG_OUT = path.join(PROJECT_ROOT, "assets", "live-overview.svg");
const README_PATH = path.join(PROJECT_ROOT, "README.md");

const PHILOSOPHER_DICT = [
  { name: "维特根斯坦", group: "西哲", keywords: ["维特根斯坦", "语言游戏"] },
  { name: "罗尔斯", group: "西哲", keywords: ["罗尔斯", "无知之幕"] },
  { name: "福柯", group: "西哲", keywords: ["福柯", "规训"] },
  { name: "斯多葛/爱比克泰德", group: "西哲", keywords: ["斯多葛", "爱比克泰德", "控制二分"] },
  { name: "萨特", group: "西哲", keywords: ["萨特", "存在先于本质"] },
  { name: "加缪", group: "西哲", keywords: ["加缪", "西西弗"] },
  { name: "海德格尔", group: "西哲", keywords: ["海德格尔", "向死而生", "常人", "本真性"] },
  { name: "尼采", group: "西哲", keywords: ["尼采", "价值重估"] },
  { name: "边沁", group: "西哲", keywords: ["边沁", "功利"] },
  { name: "叔本华", group: "西哲", keywords: ["叔本华"] },
  { name: "阿伦特", group: "西哲", keywords: ["阿伦特"] },
  { name: "克尔凯郭尔", group: "西哲", keywords: ["克尔凯郭尔"] },
  { name: "列维纳斯", group: "西哲", keywords: ["列维纳斯", "他者"] },
  { name: "亚里士多德", group: "西哲", keywords: ["亚里士多德", "实践智慧"] },
  { name: "康德", group: "西哲", keywords: ["康德"] },
  { name: "庄子", group: "儒道", keywords: ["庄子", "物物而不物于物", "逍遥", "顺应"] },
  { name: "老子/道家", group: "儒道", keywords: ["老子", "道家", "无为", "知止"] },
  { name: "王阳明", group: "儒道", keywords: ["王阳明", "致良知", "知行合一", "心学"] },
  { name: "孟子", group: "儒道", keywords: ["孟子", "反求诸己"] },
  { name: "孔子/儒家", group: "儒道", keywords: ["孔子", "儒家", "论语", "修身"] },
  { name: "佛学·缘起", group: "佛学", keywords: ["缘起", "众缘和合"] },
  { name: "佛学·无常", group: "佛学", keywords: ["无常"] },
  { name: "佛学·我执/空性", group: "佛学", keywords: ["我执", "空性", "放下执念", "中道"] },
  { name: "佛学·自他交换", group: "佛学", keywords: ["自他交换", "寂天", "慈悲"] },
];

// ---------- Helpers ----------

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: raw };
  const lines = m[1].split(/\r?\n/);
  const data = {};
  let currentKey = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const listItem = line.match(/^\s+-\s+(.*)$/);
    if (listItem && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      data[currentKey].push(stripQuotes(listItem[1].trim()));
      continue;
    }
    const kv = line.match(/^([^:#][^:]*):\s*(.*)$/);
    if (kv) {
      const key = kv[1].trim();
      const val = kv[2].trim();
      currentKey = key;
      if (val === "") {
        data[key] = [];
      } else if (val === "[]") {
        data[key] = [];
      } else if (val.startsWith("[") && val.endsWith("]")) {
        data[key] = val
          .slice(1, -1)
          .split(",")
          .map((s) => stripQuotes(s.trim()))
          .filter(Boolean);
      } else {
        data[key] = stripQuotes(val);
      }
    }
  }
  return { data, body: m[2] || "" };
}

function stripQuotes(s) {
  if (!s) return "";
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  return s;
}

function stripWiki(s) {
  if (!s) return "";
  return String(s).replace(/^\[\[/, "").replace(/\]\]$/, "").split("|")[0].trim();
}

function toNum(v) {
  if (v === undefined || v === null) return 0;
  const cleaned = String(v).replace(/[,\s*+]/g, "").match(/-?\d+(\.\d+)?/);
  return cleaned ? Number(cleaned[0]) : 0;
}

function cleanText(s) {
  if (!s) return "";
  return String(s)
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .trim();
}

function detectPhilosophers(text) {
  const found = [];
  for (const p of PHILOSOPHER_DICT) {
    if (p.keywords.some((kw) => text.includes(kw))) {
      found.push({ name: p.name, group: p.group });
    }
  }
  return found;
}

function extractMarkdownLinks(s) {
  const m = String(s || "").match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
  return m ? { text: m[1].trim(), url: m[2].trim() } : null;
}

function thumbFileName(coverPath) {
  if (!coverPath) return "";
  const cleaned = stripWiki(coverPath).replace(/\\/g, "/");
  // Turn assets/2026-12-29/cover-chess-stone-table.jpg -> 2026-12-29--cover-chess-stone-table.jpg
  const rel = cleaned.replace(/^assets\//, "");
  return rel.replace(/\//g, "--").replace(/\.(png|webp)$/i, ".jpg");
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function safeReadDir(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs.readdirSync(dirPath).filter((f) => f.endsWith(".md")).sort();
}

function parseTableSnapshots(body, reviewDate) {
  const lines = body.split(/\r?\n/);
  const items = [];
  let headers = null;
  let inTable = false;

  for (const line of lines) {
    if (!line.trim().startsWith("|")) {
      inTable = false;
      headers = null;
      continue;
    }
    const cells = line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

    // Skip separator row
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;

    if (!inTable) {
      if (cells.some((c) => /展现/.test(c)) && cells.some((c) => /阅读|浏览/.test(c))) {
        headers = cells;
        inTable = true;
      }
      continue;
    }

    if (headers && cells.length >= 4) {
      const getCol = (re) => {
        const idx = headers.findIndex((h) => re.test(h));
        return idx >= 0 ? cells[idx] || "" : "";
      };
      const timeStr = cleanText(getCol(/发布时间|日期/));
      const rawType = cleanText(getCol(/类型/));
      const rawTitle = getCol(/标题|摘要|内容/);
      const linkObj = extractMarkdownLinks(rawTitle);
      const title = cleanText(rawTitle);
      const impressions = toNum(getCol(/展现|曝光/));
      const reads = toNum(getCol(/阅读|浏览/));
      const likes = toNum(getCol(/点赞|赞/));
      const comments = toNum(getCol(/评论/));
      const status = cleanText(getCol(/状态|标记/));

      const dm = timeStr.match(/(?:(\d{4})-)?(\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?/);
      if (!dm) continue;
      let year = dm[1] || reviewDate.slice(0, 4);
      if (!dm[1] && dm[2] > reviewDate.slice(5, 10)) {
        year = String(Number(year) - 1);
      }
      const pubDate = `${year}-${dm[2]}`;
      const pubTime = dm[3] || "";
      const isMicro = /微头条|想法/.test(rawType);
      const isNonAuto =
        /非自动|历史遗留|短句|回复同步/.test(rawType + status) ||
        /^亲情是无数|^个人的亲情是无法用金钱/.test(title);
      const isLong = /长文|文章|回答/.test(rawType) && !isMicro;
      const workType = isNonAuto ? "短句微头条(非自动)" : isMicro ? "定制微头条" : isLong ? "深度长文" : rawType || "其他";

      items.push({
        platform: "今日头条",
        reviewDate,
        publishDate: pubDate,
        publishTime: pubTime,
        workType,
        isNonAuto,
        title: title.length > 72 ? title.slice(0, 72) + "…" : title,
        fullTitle: title,
        url: linkObj?.url || "",
        impressions,
        reads,
        likes,
        comments,
        ctr: impressions > 0 ? Number(((reads / impressions) * 100).toFixed(2)) : 0,
        status,
        source: "table",
      });
    }
  }
  return items;
}

function parseBulletSnapshots(body, reviewDate) {
  const items = [];
  const lines = body.split(/\r?\n/);
  const year = reviewDate.slice(0, 4);
  let sectionPlatform = "今日头条";

  for (const line of lines) {
    if (/^###\s+.*知乎/.test(line)) {
      sectionPlatform = "知乎";
      continue;
    }
    if (/^###\s+.*头条/.test(line)) {
      sectionPlatform = "今日头条";
      continue;
    }
    if (sectionPlatform !== "今日头条") continue;

    // Pattern 1: - **12-18 微头条《装修增项三万》**：展现 **3,468** · 阅读 **32** · 点赞 **3** · 评论 **8**
    const m1 = line.match(
      /^-\s*\*\*(\d{2}-\d{2})\s+(微头条|长文|定制微头条)([^*\n]*)\*\*[：:]\s*展现\s*\**([\d,]+)\**[^\d]*(?:（[^）]*）)?[\s·|｜]*阅读\s*\**([\d,]+)\**(?:[\s·|｜]*点赞\s*\**([\d,]+)\**)?(?:[\s·|｜]*评论\s*\**([\d,]+)\**)?/
    );
    if (m1) {
      let yr = year;
      if (m1[1] > reviewDate.slice(5, 10)) yr = String(Number(yr) - 1);
      const pubDate = `${yr}-${m1[1]}`;
      const workType = m1[2].includes("微头条") ? "定制微头条" : "深度长文";
      const title = cleanText(m1[3]).replace(/^[《「“]+|[》」”]+$/g, "").trim();
      const impressions = toNum(m1[4]);
      const reads = toNum(m1[5]);
      const likes = toNum(m1[6] || 0);
      const comments = toNum(m1[7] || 0);

      items.push({
        platform: "今日头条",
        reviewDate,
        publishDate: pubDate,
        publishTime: "",
        workType,
        isNonAuto: false,
        title,
        fullTitle: title,
        url: "",
        impressions,
        reads,
        likes,
        comments,
        ctr: impressions > 0 ? Number(((reads / impressions) * 100).toFixed(2)) : 0,
        status: line.includes("归档") ? "已归档" : "已发布",
        source: "bullet",
      });
      continue;
    }

    // Pattern 2 (2026-12-15 format): - **12-14**《把人生算到86.4分：...》：展现 167｜阅读 1｜点赞 0｜评论 0
    const m2 = line.match(
      /^-\s*\*\*(\d{2}-\d{2})\*\*\s*(微头条|长文|定制微头条)?\s*《([^》\n]+)》\s*[：:]\s*展现\s*\**([\d,]+)\**(?:[\s·|｜,，]*阅读\s*\**([\d,]+)\**)?(?:[\s·|｜,，]*点赞\s*\**([\d,]+)\**)?(?:[\s·|｜,，]*评论\s*\**([\d,]+)\**)?/
    );
    if (!m2) continue;
    let yr2 = year;
    if (m2[1] > reviewDate.slice(5, 10)) yr2 = String(Number(yr2) - 1);
    const pubDate = `${yr2}-${m2[1]}`;
    const workType = (m2[2] || "").includes("微头条") ? "定制微头条" : "深度长文";
    const title = cleanText(m2[3]).replace(/^[《「“]+|[》」”]+$/g, "").trim();
    const impressions = toNum(m2[4]);
    const reads = toNum(m2[5] || 0);
    const likes = toNum(m2[6] || 0);
    const comments = toNum(m2[7] || 0);

    items.push({
      platform: "今日头条",
      reviewDate,
      publishDate: pubDate,
      publishTime: "",
      workType,
      isNonAuto: false,
      title,
      fullTitle: title,
      url: "",
      impressions,
      reads,
      likes,
      comments,
      ctr: impressions > 0 ? Number(((reads / impressions) * 100).toFixed(2)) : 0,
      status: line.includes("归档") ? "已归档" : "已发布",
      source: "bullet",
    });
  }
  return items;
}

function parseLegacyProseSnapshots(data, body, reviewDate, platform, linked) {
  // Handle early single-post patrol reviews (2026-12-06 ~ 2026-12-08) whose metrics live in prose / frontmatter
  if (!linked || linked.length !== 1) return [];
  if (!["今日头条", "小红书"].includes(platform)) return [];
  const linkedId = linked[0];
  const dm = linkedId.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!dm) return [];
  const pubDate = dm[1];
  const text = `${String(data["复盘结论"] || "")}\n${body}`;
  const headlineReads = toNum(data["曝光阅读量"]);
  const likes = toNum(data["点赞"]);
  const favorites = toNum(data["收藏"]);
  const comments = toNum(data["评论数"]);
  const title = cleanText(String(data["标题"] || linkedId))
    .replace(/^\[\d{4}-\d{2}-\d{2}\]\[[^\]]+\]\s*/, "")
    .replace(/（(?:首轮|24h|48h)(?:巡检|复盘)[^）]*）\s*$/, "")
    .trim();

  if (platform === "今日头条") {
    const imprM = text.match(/展现\s*\*{0,2}([\d,]+)\*{0,2}/);
    const readM = text.match(/阅读\s*\*{0,2}([\d,]+)\*{0,2}/);
    const impressions = imprM ? toNum(imprM[1]) : 0;
    const reads = readM ? toNum(readM[1]) : headlineReads;
    if (impressions === 0 && reads === 0 && likes === 0 && comments === 0) return [];
    const likeM = text.match(/点赞\s*\*{0,2}([\d,]+)\*{0,2}/);
    const cmtM = text.match(/评论\s*\*{0,2}([\d,]+)\*{0,2}/);
    return [
      {
        platform: "今日头条",
        reviewDate,
        publishDate: pubDate,
        publishTime: "",
        workType: "深度长文",
        isNonAuto: false,
        title,
        fullTitle: title,
        url: "",
        impressions,
        reads,
        likes: likeM ? toNum(likeM[1]) : likes,
        comments: cmtM ? toNum(cmtM[1]) : comments,
        ctr: impressions > 0 ? Number(((reads / impressions) * 100).toFixed(2)) : 0,
        status: "已归档",
        source: "legacy-prose",
      },
    ];
  }

  if (platform === "小红书") {
    const viewM = text.match(/观看(?:量)?(?:由\s*\d+\s*升至|升至|\s*)\s*\*{0,2}([\d,]+)\*{0,2}/);
    const views = Math.max(headlineReads, viewM ? toNum(viewM[1]) : 0);
    const shareM = text.match(/(?:分享|主动分享)\s*\*{0,2}([\d,]+)\*{0,2}|([\d,]+)\s*次主动分享/);
    const shares = shareM ? toNum(shareM[1] || shareM[2]) : 0;
    if (views === 0 && likes === 0 && favorites === 0 && comments === 0 && shares === 0) return [];
    return [
      {
        platform: "小红书",
        reviewDate,
        publishDate: pubDate,
        publishTime: "",
        workType: "图文笔记",
        isNonAuto: false,
        title,
        fullTitle: title,
        url: "",
        impressions: views,
        reads: views,
        likes,
        favorites,
        shares,
        comments,
        ctr: 0,
        status: text.includes("未通过") ? "未通过" : "已归档",
        source: "legacy-prose",
      },
    ];
  }
  return [];
}

function parseZhihuSnapshots(body, reviewDate) {
  const items = [];
  const year = reviewDate.slice(0, 4);
  const resolveYear = (mmdd) => (mmdd > reviewDate.slice(5, 10) ? String(Number(year) - 1) : year);
  const lines = body.split(/\r?\n/);

  for (const line of lines) {
    // 1. Combined 2026-12-19 line: - **12-16 / 12-17 / 12-18 独立专栏文章**：均卡在 **1 阅读**
    const multiM = line.match(/\*\*((?:\d{2}-\d{2}\s*\/\s*)+\d{2}-\d{2})\s+独立专栏文章\*\*[：:].*?(\d+)\s*阅读/);
    if (multiM) {
      const reads = toNum(multiM[2]);
      for (const d of multiM[1].split("/").map((s) => s.trim())) {
        items.push({ platform: "知乎", reviewDate, publishDate: `${resolveYear(d)}-${d}`, reads, likes: 0, comments: 0 });
      }
      continue;
    }

    // 2. Single bullet: - **12-21 专栏文章《...》**：**1 阅读** · **1 赞同** · **1 评论**
    const singleM = line.match(/^-\s*\*\*(\d{2}-\d{2})\s+专栏文章[^*]*\*\*[：:]\s*\**([\d,]+)\s*阅读\**(?:[\s·|｜]*\**([\d,]+)\s*赞同\**)?(?:[\s·|｜]*\**([\d,]+)\s*评论\**)?/);
    if (singleM) {
      items.push({
        platform: "知乎",
        reviewDate,
        publishDate: `${resolveYear(singleM[1])}-${singleM[1]}`,
        reads: toNum(singleM[2]),
        likes: toNum(singleM[3] || 0),
        comments: toNum(singleM[4] || 0),
      });
      continue;
    }

    // 3. Prose mention in 2026-12-18 review: （如 12-13 文章 50 阅读 + 1 赞同...）
    const proseM = line.match(/(\d{2}-\d{2})\s*文章\s*([\d,]+)\s*阅读(?:\s*\+\s*([\d,]+)\s*赞同)?/);
    if (proseM) {
      items.push({
        platform: "知乎",
        reviewDate,
        publishDate: `${resolveYear(proseM[1])}-${proseM[1]}`,
        reads: toNum(proseM[2]),
        likes: toNum(proseM[3] || 0),
        comments: 0,
      });
      continue;
    }

    // 4. Table row: | 12-22 19:51 | 专栏文章 | ... | 1 | 0 | 0 | ... |
    if (line.trim().startsWith("|") && /\|\s*专栏文章\s*\|/.test(line)) {
      const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const dm = (cells[0] || "").match(/(?:(\d{4})-)?(\d{2}-\d{2})/);
      if (dm && cells.length >= 6) {
        const reads = toNum(cells[3]);
        const likes = toNum(cells[4]);
        const comments = toNum(cells[5]);
        if (cells[3] !== "—" && !/^草稿/.test(cells[1])) {
          items.push({
            platform: "知乎",
            reviewDate,
            publishDate: `${dm[1] || resolveYear(dm[2])}-${dm[2]}`,
            reads,
            likes,
            comments,
          });
        }
      }
    }
  }
  return items;
}

function extractHighlightsFromReview(body) {
  const creatorDayMatch = body.match(/创作第\s*\*{0,2}(\d+)\*{0,2}\s*天/);
  const totalWorksMatch = body.match(/(?:共|总数突破?)\s*\*{0,2}(\d+)\*{0,2}\s*条/);
  const levelMatch = body.match(/当前等级\s*\*{0,2}([^*\s｜|]+)\*{0,2}/);
  const medalMatches = [...body.matchAll(/【([^】]{2,8})】\s*(?:专属)?勋章/g)].map((m) => m[1]);
  const zhihuScoreMatch = body.match(/创作分\s*(?:升至)?\s*\*{0,2}([\d,]+)\*{0,2}/);
  const bonusMatches = [...body.matchAll(/\+(\d+)\s*额外流量奖励|带来\s*\*{0,2}(\d+)\s*额外流量奖励/g)];
  const bonusTotal = bonusMatches.reduce((acc, m) => acc + toNum(m[1] || m[2]), 0);

  return {
    creatorDay: creatorDayMatch ? Number(creatorDayMatch[1]) : null,
    totalPlatformWorks: totalWorksMatch ? Number(totalWorksMatch[1]) : null,
    authorLevel: levelMatch ? levelMatch[1] : null,
    medals: medalMatches,
    zhihuScore: zhihuScoreMatch ? toNum(zhihuScoreMatch[1]) : null,
    bonusTraffic: bonusTotal || 0,
  };
}

function extractStyleQuotes(styleGuidePath) {
  if (!fs.existsSync(styleGuidePath)) return [];
  const raw = fs.readFileSync(styleGuidePath, "utf8");
  const quotes = [];
  const secMatch = raw.match(/## 3\.[^\n]*\r?\n([\s\S]*?)(?:\r?\n## \d)/);
  if (!secMatch) return [];
  for (const line of secMatch[1].split(/\r?\n/)) {
    const m = line.match(/^-\s*\*\*《([^》]+)》(?:（([^）]+)）)?\*\*[：:]\s*[“"](.+)[”"]$/);
    if (m) {
      quotes.push({
        story: m[1].trim(),
        theme: (m[2] || "").trim(),
        quote: m[3].trim(),
      });
    }
  }
  return quotes;
}

function extractEditorialNotes(body) {
  const m = body.match(/总编把关改造点[^：:]*[：:]([\s\S]*?)(?:\r?\n>\s*-\s*\*\*官方活动|\r?\n>\s*-\s*\*\*正式链接|\r?\n## )/);
  if (!m) return [];
  return m[1]
    .split(/\r?\n/)
    .map((l) => l.replace(/^>\s*/, "").replace(/^\s*\d+\.\s*/, "").replace(/^\s*-\s*/, "").trim())
    .map((l) => cleanText(l))
    .filter((l) => l.length > 6)
    .slice(0, 4);
}

function extractScore(body) {
  const m = body.match(/自评\s*(\d+)\s*\/\s*10/);
  return m ? Number(m[1]) : null;
}

function extractWordCount(body) {
  const m = body.match(/正文\s*([\d,]+)\s*字/);
  if (m) return toNum(m[1]);
  // Fallback estimate from section 1 body
  const storyPart = body.split(/##\s+一、/)[1]?.split(/##\s+二、/)[0] || body;
  const cnChars = (storyPart.match(/[\u4e00-\u9fa5]/g) || []).length;
  return cnChars > 100 ? cnChars : 0;
}

// ---------- Main Parse Pipeline ----------

function main() {
  if (!fs.existsSync(VAULT_ROOT)) {
    console.error(`[ERROR] 无法访问数据中心: ${VAULT_ROOT}`);
    console.error("请确认 Google Drive 桌面盘已挂载，或通过 YICAI_VAULT_ROOT 环境变量指定路径。");
    process.exit(1);
  }

  // 1. Parse Materials
  const matDir = path.join(VAULT_ROOT, "01-素材与灵感库");
  const materials = [];
  const emotionCount = {};
  const philosopherCount = {};

  for (const file of safeReadDir(matDir)) {
    const raw = fs.readFileSync(path.join(matDir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const id = file.replace(/\.md$/, "");
    const emotionTags = Array.isArray(data["情绪标签"])
      ? data["情绪标签"]
      : data["情绪标签"]
      ? [String(data["情绪标签"])]
      : [];
    const linkedDrafts = (Array.isArray(data["产出内容"]) ? data["产出内容"] : []).map(stripWiki).filter(Boolean);
    const phils = detectPhilosophers(`${data["主题"] || ""} ${data["核心摘要"] || ""} ${body.slice(0, 1800)}`);

    for (const tag of emotionTags) {
      emotionCount[tag] = (emotionCount[tag] || 0) + 1;
    }
    for (const p of phils) {
      const key = p.name;
      if (!philosopherCount[key]) philosopherCount[key] = { name: p.name, group: p.group, count: 0, dates: [] };
      philosopherCount[key].count++;
      if (data["抓取日期"]) philosopherCount[key].dates.push(String(data["抓取日期"]));
    }

    materials.push({
      id,
      title: String(data["标题"] || id),
      sourceType: String(data["来源类型"] || "未分类"),
      date: String(data["抓取日期"] || id.slice(0, 10)),
      hotspotIndex: String(data["热点指数"] || ""),
      status: String(data["处理状态"] || "已归档"),
      theme: String(data["主题"] || ""),
      summary: cleanText(String(data["核心摘要"] || "")).slice(0, 220),
      emotionTags,
      philosophers: phils.map((x) => x.name),
      linkedDrafts,
    });
  }
  materials.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  // Index materials by id for quick linking
  const matById = Object.fromEntries(materials.map((m) => [m.id, m]));

  // 2. Parse Reviews (and collect per-work snapshots)
  const revDir = path.join(VAULT_ROOT, "03-互动与复盘库");
  const reviews = [];
  const allWorkSnapshots = [];
  const xhsSnapshots = [];
  const zhihuSnapshots = [];
  let latestMeta = {
    creatorDay: 23,
    totalPlatformWorks: 52,
    authorLevel: "成长作者",
    medals: [],
    zhihuPeakScore: 0,
    totalBonusTraffic: 0,
  };
  const bonusEvents = [];

  for (const file of safeReadDir(revDir)) {
    const raw = fs.readFileSync(path.join(revDir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const id = file.replace(/\.md$/, "");
    const date = String(data["统计日期"] || id.slice(0, 10));
    const platform = String(data["平台"] || "今日头条");
    const linked = (Array.isArray(data["关联内容"]) ? data["关联内容"] : []).map(stripWiki).filter(Boolean);

    const tableRows = parseTableSnapshots(body, date);
    const bulletRows = tableRows.length > 0 ? [] : parseBulletSnapshots(body, date);
    const legacyRows =
      tableRows.length === 0 && bulletRows.length === 0
        ? parseLegacyProseSnapshots(data, body, date, platform, linked)
        : [];
    const rows = [...tableRows, ...bulletRows, ...legacyRows];
    for (const r of rows) {
      if (r.platform === "小红书") xhsSnapshots.push(r);
      else allWorkSnapshots.push(r);
    }
    if (platform.includes("知乎")) {
      zhihuSnapshots.push(...parseZhihuSnapshots(body, date));
    }

    const meta = extractHighlightsFromReview(body);
    if (meta.creatorDay && meta.creatorDay > (latestMeta.creatorDay || 0)) latestMeta.creatorDay = meta.creatorDay;
    if (meta.totalPlatformWorks && meta.totalPlatformWorks > (latestMeta.totalPlatformWorks || 0))
      latestMeta.totalPlatformWorks = meta.totalPlatformWorks;
    if (meta.authorLevel) latestMeta.authorLevel = meta.authorLevel;
    for (const medal of meta.medals || []) {
      if (!latestMeta.medals.includes(medal)) latestMeta.medals.push(medal);
    }
    if (meta.zhihuScore && meta.zhihuScore > latestMeta.zhihuPeakScore) latestMeta.zhihuPeakScore = meta.zhihuScore;
    if (meta.bonusTraffic > 0) {
      latestMeta.totalBonusTraffic += meta.bonusTraffic;
      bonusEvents.push({ date, amount: meta.bonusTraffic, reviewId: id });
    }

    // Aggregate per-review totals cleanly
    const headlineImpressions = toNum(data["曝光阅读量"]);
    const headlineLikes = toNum(data["点赞"]);
    const headlineFavorites = toNum(data["收藏"]);
    const headlineComments = toNum(data["评论数"]);
    const sumReads = rows.reduce((s, r) => s + (r.isNonAuto ? 0 : r.reads), 0);
    const sumImpr = rows.reduce((s, r) => s + (r.isNonAuto ? 0 : r.impressions), 0);

    // Extract action items (numbered list under 下期优化动作)
    const actionMatch = body.match(/##\s+.*?优化动作[^\n]*\r?\n([\s\S]*?)(?:\r?\n## |$)/);
    const actions = actionMatch
      ? actionMatch[1]
          .split(/\r?\n/)
          .filter((l) => /^\s*\d+\./.test(l))
          .map((l) => cleanText(l.replace(/^\s*\d+\.\s*/, "")))
          .slice(0, 4)
      : [];

    reviews.push({
      id,
      date,
      platform,
      title: String(data["标题"] || id),
      impressions: headlineImpressions,
      readsFromRows: sumReads,
      impressionsFromRows: sumImpr,
      likes: headlineLikes,
      favorites: headlineFavorites,
      comments: headlineComments,
      interactionStatus: String(data["互动状态"] || ""),
      conclusion: cleanText(String(data["复盘结论"] || "")),
      actions,
      linkedPosts: linked,
      snapshotCount: rows.length,
      snapshots: rows,
    });
  }
  reviews.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  // Deduplicate per-work snapshots by (platform, publishDate, normalized kind)
  // For non-auto short sync posts keep distinct by publishTime; for normal 长文/微头条 merge bullets + table rows + pre/post-URL entries cleanly!
  const workMap = new Map();
  for (const snap of allWorkSnapshots) {
    const normKind = snap.isNonAuto ? `nonauto:${snap.publishTime || snap.title.slice(0, 6)}` : snap.workType === "定制微头条" ? "micro" : "long";
    const targetKey = `tt:${snap.publishDate}:${normKind}`;

    const prev = workMap.get(targetKey);
    if (!prev) {
      workMap.set(targetKey, {
        key: targetKey,
        ...snap,
        history: [
          {
            reviewDate: snap.reviewDate,
            impressions: snap.impressions,
            reads: snap.reads,
            likes: snap.likes,
            comments: snap.comments,
          },
        ],
      });
    } else {
      // Keep max / latest metrics
      prev.history.push({
        reviewDate: snap.reviewDate,
        impressions: snap.impressions,
        reads: snap.reads,
        likes: snap.likes,
        comments: snap.comments,
      });
      if (snap.reviewDate >= prev.reviewDate || snap.impressions > prev.impressions) {
        prev.impressions = Math.max(prev.impressions, snap.impressions);
        prev.reads = Math.max(prev.reads, snap.reads);
        prev.likes = Math.max(prev.likes, snap.likes);
        prev.comments = Math.max(prev.comments, snap.comments);
        prev.ctr = prev.impressions > 0 ? Number(((prev.reads / prev.impressions) * 100).toFixed(2)) : 0;
        prev.reviewDate = snap.reviewDate > prev.reviewDate ? snap.reviewDate : prev.reviewDate;
        if (snap.url && !prev.url) prev.url = snap.url;
        if (snap.publishTime && !prev.publishTime) prev.publishTime = snap.publishTime;
        if (snap.fullTitle.length > prev.fullTitle.length) {
          prev.fullTitle = snap.fullTitle;
          prev.title = snap.title;
        }
        if (snap.status) prev.status = snap.status;
      }
    }
  }

  // Sort each work's history
  const trackedWorks = [...workMap.values()]
    .map((w) => ({
      ...w,
      history: w.history
        .sort((a, b) => a.reviewDate.localeCompare(b.reviewDate))
        .filter((h, i, arr) => i === 0 || h.reviewDate !== arr[i - 1].reviewDate),
    }))
    .sort((a, b) => b.publishDate.localeCompare(a.publishDate) || (b.publishTime || "").localeCompare(a.publishTime || ""));

  // Index best Xiaohongshu snapshot per publishDate
  const xhsMap = new Map();
  for (const snap of xhsSnapshots) {
    const prev = xhsMap.get(snap.publishDate);
    if (!prev) {
      xhsMap.set(snap.publishDate, { ...snap });
    } else {
      prev.impressions = Math.max(prev.impressions, snap.impressions);
      prev.reads = Math.max(prev.reads, snap.reads);
      prev.likes = Math.max(prev.likes, snap.likes);
      prev.favorites = Math.max(prev.favorites || 0, snap.favorites || 0);
      prev.shares = Math.max(prev.shares || 0, snap.shares || 0);
      prev.comments = Math.max(prev.comments, snap.comments);
      if (snap.reviewDate >= prev.reviewDate) {
        prev.reviewDate = snap.reviewDate;
        if (snap.status) prev.status = snap.status;
      }
    }
  }

  const zhihuMap = new Map();
  for (const snap of zhihuSnapshots) {
    const prev = zhihuMap.get(snap.publishDate);
    if (!prev) {
      zhihuMap.set(snap.publishDate, { ...snap });
    } else {
      prev.reads = Math.max(prev.reads, snap.reads);
      prev.likes = Math.max(prev.likes, snap.likes);
      prev.comments = Math.max(prev.comments, snap.comments);
    }
  }

  // 3. Parse Publishing Drafts
  const pubDir = path.join(VAULT_ROOT, "02-发布终稿库");
  const posts = [];

  for (const file of safeReadDir(pubDir)) {
    const raw = fs.readFileSync(path.join(pubDir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const id = file.replace(/\.md$/, "");
    const date = String(data["计划发布时间"] || id.slice(0, 10));
    const platform = String(data["目标平台"] || "");
    const rawCover = stripWiki(data["封面图"] || "");
    const coverThumb = rawCover ? `assets/thumbs/${thumbFileName(rawCover)}` : "";
    const linkedMats = (Array.isArray(data["关联素材"]) ? data["关联素材"] : []).map(stripWiki).filter(Boolean);
    const linkedRevs = (Array.isArray(data["互动复盘"]) ? data["互动复盘"] : []).map(stripWiki).filter(Boolean);
    const hashtags = (Array.isArray(data["话题标签"]) ? data["话题标签"] : [])
      .map((t) => String(t).replace(/^#+|#$/g, "").trim())
      .filter(Boolean);

    // Match linked material emotion tags & philosophers
    const emotionTags = new Set();
    const philosophers = new Set();
    for (const mid of linkedMats) {
      const m = matById[mid];
      if (m) {
        m.emotionTags.forEach((t) => emotionTags.add(t));
        m.philosophers.forEach((p) => philosophers.add(p));
      }
    }

    // Attach latest tracked metrics for Toutiao & Xiaohongshu posts
    let metrics = null;
    if (platform === "今日头条") {
      const pubUrl = String(data["发布后链接"] || "");
      const matchedLong = trackedWorks.find(
        (w) =>
          (pubUrl && w.url && pubUrl.includes(w.url.match(/\/item\/(\d+)/)?.[1] || "___NONE___")) ||
          (w.publishDate === date && w.workType === "深度长文")
      );
      const matchedMicro = trackedWorks.find(
        (w) => w.publishDate === date && w.workType === "定制微头条"
      );
      if (matchedLong || matchedMicro) {
        metrics = {
          long: matchedLong
            ? {
                impressions: matchedLong.impressions,
                reads: matchedLong.reads,
                likes: matchedLong.likes,
                comments: matchedLong.comments,
                ctr: matchedLong.ctr,
              }
            : null,
          micro: matchedMicro
            ? {
                impressions: matchedMicro.impressions,
                reads: matchedMicro.reads,
                likes: matchedMicro.likes,
                comments: matchedMicro.comments,
                ctr: matchedMicro.ctr,
                title: matchedMicro.title,
              }
            : null,
          totalImpressions: (matchedLong?.impressions || 0) + (matchedMicro?.impressions || 0),
          totalReads: (matchedLong?.reads || 0) + (matchedMicro?.reads || 0),
          totalLikes: (matchedLong?.likes || 0) + (matchedMicro?.likes || 0),
          totalComments: (matchedLong?.comments || 0) + (matchedMicro?.comments || 0),
        };
      }
    } else if (platform === "小红书") {
      const snap = xhsMap.get(date);
      if (snap) {
        metrics = {
          metricUnit: "观看",
          long: {
            impressions: snap.impressions,
            reads: snap.reads,
            likes: snap.likes,
            comments: snap.comments,
            shares: snap.shares || 0,
            ctr: 0,
          },
          micro: null,
          totalImpressions: snap.impressions,
          totalReads: snap.reads,
          totalLikes: snap.likes,
          totalComments: snap.comments,
          shares: snap.shares || 0,
        };
      }
    } else if (platform === "知乎") {
      const snap = zhihuMap.get(date);
      if (snap) {
        metrics = {
          metricUnit: "知乎阅读",
          long: {
            impressions: 0,
            reads: snap.reads,
            likes: snap.likes,
            comments: snap.comments,
            ctr: 0,
          },
          micro: null,
          totalImpressions: snap.reads,
          totalReads: snap.reads,
          totalLikes: snap.likes,
          totalComments: snap.comments,
        };
      }
    }

    posts.push({
      id,
      date,
      title: String(data["标题"] || id),
      platform,
      contentType: String(data["内容类型"] || "长文故事"),
      publishStatus: String(data["发布状态"] || "已发布"),
      engagementStatus: String(data["互动巡检状态"] || "已完成"),
      coverCopy: String(data["封面文案"] || ""),
      url: String(data["发布后链接"] || ""),
      coverThumb,
      hashtags,
      linkedMaterials: linkedMats,
      linkedReviews: linkedRevs,
      emotionTags: [...emotionTags],
      philosophers: [...philosophers],
      editorialVersion: date >= "2026-12-25" && platform === "今日头条" ? "v4.0" : "v3.x",
      editorialScore: extractScore(body),
      editorialNotes: extractEditorialNotes(body),
      wordCount: extractWordCount(body),
      metrics,
    });
  }
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.platform.localeCompare(b.platform));

  // 4. Daily Trend Series (from Toutiao / dual-platform headline reviews, grouped by date keeping highest/latest)
  const dailyMap = new Map();
  for (const r of reviews) {
    if (r.platform === "小红书") continue;
    const existing = dailyMap.get(r.date);
    if (!existing || r.impressions > existing.impressions) {
      dailyMap.set(r.date, {
        date: r.date,
        platform: r.platform,
        impressions: r.impressions,
        reads: r.readsFromRows || 0,
        likes: r.likes,
        comments: r.comments,
        conclusion: r.conclusion,
      });
    }
  }
  const dailyTrend = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  // 5. KPI Summary (clearly distinguishing unique deduplicated tracked works vs rolling 72h window)
  const coreWorks = trackedWorks.filter((w) => !w.isNonAuto);
  const nonAutoWorks = trackedWorks.filter((w) => w.isNonAuto);

  const uniqueImpressions = coreWorks.reduce((s, w) => s + w.impressions, 0);
  const uniqueReads = coreWorks.reduce((s, w) => s + w.reads, 0);
  const uniqueLikes = coreWorks.reduce((s, w) => s + w.likes, 0);
  const uniqueComments = coreWorks.reduce((s, w) => s + w.comments, 0);

  const microWorks = coreWorks.filter((w) => w.workType === "定制微头条");
  const longWorks = coreWorks.filter((w) => w.workType === "深度长文");

  const v3Micro = microWorks.filter((w) => w.publishDate < "2026-12-25" && w.impressions > 0);
  const v4Micro = microWorks.filter((w) => w.publishDate >= "2026-12-25" && w.impressions > 0);
  const v3Long = longWorks.filter((w) => w.publishDate < "2026-12-25" && w.impressions > 0);
  const v4Long = longWorks.filter((w) => w.publishDate >= "2026-12-25" && w.impressions > 0);

  const avg = (arr, fn) => (arr.length ? Number((arr.reduce((s, x) => s + fn(x), 0) / arr.length).toFixed(2)) : 0);

  const topByComments = [...coreWorks].sort((a, b) => b.comments - a.comments || b.impressions - a.impressions)[0] || null;
  const topByImpressions = [...coreWorks].sort((a, b) => b.impressions - a.impressions)[0] || null;
  const topByCtr = [...coreWorks].filter((w) => w.impressions >= 200).sort((a, b) => b.ctr - a.ctr)[0] || null;

  const platformBreakdown = posts.reduce((acc, p) => {
    acc[p.platform] = (acc[p.platform] || 0) + 1;
    return acc;
  }, {});

  const latestReview = reviews.find((r) => r.platform.includes("头条")) || reviews[0] || null;

  // Build publishing calendar heatmap data (2026-12-01 to latest date)
  const latestDateStr = posts[0]?.date || latestReview?.date || "2026-12-29";
  const calendarMap = new Map();
  for (const p of posts) {
    if (!calendarMap.has(p.date)) calendarMap.set(p.date, { date: p.date, posts: [], impressions: 0, comments: 0, materials: 0 });
    const cell = calendarMap.get(p.date);
    cell.posts.push({ title: p.title, platform: p.platform, status: p.publishStatus, id: p.id });
    if (p.metrics) {
      cell.impressions += p.metrics.totalImpressions;
      cell.comments += p.metrics.totalComments;
    }
  }
  for (const m of materials) {
    if (!calendarMap.has(m.date)) calendarMap.set(m.date, { date: m.date, posts: [], impressions: 0, comments: 0, materials: 0 });
    calendarMap.get(m.date).materials++;
  }
  const calendar = [...calendarMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const quotes = extractStyleQuotes(path.join(VAULT_ROOT, "00-文风宪法", "个人文风宪法（Style Guide）.md"));

  // Compute unique publishing days & active streak
  const pubDates = [...new Set(posts.filter((p) => p.publishStatus === "已发布").map((p) => p.date))].sort();
  let streak = 0;
  if (pubDates.length) {
    let cursor = new Date(pubDates[pubDates.length - 1] + "T00:00:00Z");
    const dateSet = new Set(pubDates);
    while (dateSet.has(cursor.toISOString().slice(0, 10))) {
      streak++;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
  }

  // Strategic Milestones timeline
  const milestones = [
    { date: "2026-12-06", title: "异彩空间首航上线", detail: "今日头条 + 小红书首次试跑，确立西哲逻辑 × 东方儒释道定位。", tag: "启动" },
    { date: "2026-12-12", title: "切换知乎双平台矩阵", detail: "停用小红书自动化，升级今日头条 × 知乎双阵地深度内容。", tag: "战略" },
    { date: "2026-12-18", title: "首条微头条突破 3,400+ 展现", detail: "《装修增项三万》验证「具体生活痛点 + 官方活动标签」高杠杆。", tag: "突破" },
    { date: "2026-12-22", title: "数据中心迁移 Obsidian + Google Drive", detail: "彻底停用 Notion，建立单一权威数据源与自动去重体系。", tag: "架构" },
    { date: "2026-12-23", title: "《34岁精算师》斩获 36 评论爆点", detail: "母亲那句“她还多订了你的座”验证活人对手戏极强评论拉动。", tag: "爆款" },
    { date: "2026-12-24", title: "知乎违规暂停，聚焦单阵地", detail: "暂停知乎全部访问与发布，集中火力深耕今日头条。", tag: "调整" },
    { date: "2026-12-25", title: "v4.0 情感共鸣把关 + 全自动直发", detail: "上线 6 条情感把关红线（去说理、加活人对话），开启免确认直发。", tag: "升级" },
    { date: "2026-12-28", title: "作品突破 50 条 · 获【流量捕手】勋章", detail: "创作第 22 天，12-26 卖包子微头条再爆 20 评论并获官方流量奖励。", tag: "里程碑" },
  ];

  const payload = {
    meta: {
      brand: "异彩空间",
      tagline: "西哲逻辑拆解 × 东方儒释道精神托举 · 强共鸣现实故事馆",
      generatedAt: new Date().toISOString(),
      dataSource: "Obsidian + Google Drive 单一数据源",
      dateRange: {
        start: materials[materials.length - 1]?.date || "2026-12-02",
        end: latestDateStr,
      },
      platforms: {
        active: ["今日头条"],
        paused: ["知乎"],
        disabled: ["小红书", "微信公众号"],
      },
      creator: {
        ...latestMeta,
        activeStreakDays: streak,
        totalPublishDays: pubDates.length,
        targetLevel: "潜力作者",
        bonusEvents,
      },
    },
    kpis: {
      totalDrafts: posts.length,
      publishedDrafts: posts.filter((p) => p.publishStatus === "已发布").length,
      failedDrafts: posts.filter((p) => p.publishStatus === "发布失败").length,
      totalMaterials: materials.length,
      totalReviews: reviews.length,
      uniqueTrackedWorks: coreWorks.length,
      nonAutoExcluded: nonAutoWorks.length,
      uniqueImpressions,
      uniqueReads,
      uniqueLikes,
      uniqueComments,
      overallCtr: uniqueImpressions > 0 ? Number(((uniqueReads / uniqueImpressions) * 100).toFixed(2)) : 0,
      latest72h: latestReview
        ? {
            date: latestReview.date,
            impressions: latestReview.impressions,
            reads: latestReview.readsFromRows,
            likes: latestReview.likes,
            comments: latestReview.comments,
            conclusion: latestReview.conclusion,
          }
        : null,
      platformBreakdown,
      topByComments: topByComments ? { title: topByComments.title, comments: topByComments.comments, impressions: topByComments.impressions, reads: topByComments.reads, publishDate: topByComments.publishDate, workType: topByComments.workType } : null,
      topByImpressions: topByImpressions ? { title: topByImpressions.title, impressions: topByImpressions.impressions, reads: topByImpressions.reads, comments: topByImpressions.comments, publishDate: topByImpressions.publishDate, workType: topByImpressions.workType } : null,
      topByCtr: topByCtr ? { title: topByCtr.title, ctr: topByCtr.ctr, impressions: topByCtr.impressions, reads: topByCtr.reads, publishDate: topByCtr.publishDate, workType: topByCtr.workType } : null,
      formatComparison: {
        micro: {
          count: microWorks.length,
          impressions: microWorks.reduce((s, w) => s + w.impressions, 0),
          reads: microWorks.reduce((s, w) => s + w.reads, 0),
          likes: microWorks.reduce((s, w) => s + w.likes, 0),
          comments: microWorks.reduce((s, w) => s + w.comments, 0),
          avgImpressions: avg(microWorks.filter((w) => w.impressions > 0), (w) => w.impressions),
          avgComments: avg(microWorks.filter((w) => w.impressions > 0), (w) => w.comments),
          ctr: microWorks.reduce((s, w) => s + w.impressions, 0) > 0
            ? Number(((microWorks.reduce((s, w) => s + w.reads, 0) / microWorks.reduce((s, w) => s + w.impressions, 0)) * 100).toFixed(2))
            : 0,
        },
        long: {
          count: longWorks.length,
          impressions: longWorks.reduce((s, w) => s + w.impressions, 0),
          reads: longWorks.reduce((s, w) => s + w.reads, 0),
          likes: longWorks.reduce((s, w) => s + w.likes, 0),
          comments: longWorks.reduce((s, w) => s + w.comments, 0),
          avgImpressions: avg(longWorks.filter((w) => w.impressions > 0), (w) => w.impressions),
          avgComments: avg(longWorks.filter((w) => w.impressions > 0), (w) => w.comments),
          ctr: longWorks.reduce((s, w) => s + w.impressions, 0) > 0
            ? Number(((longWorks.reduce((s, w) => s + w.reads, 0) / longWorks.reduce((s, w) => s + w.impressions, 0)) * 100).toFixed(2))
            : 0,
        },
      },
      abComparison: {
        v3Micro: { count: v3Micro.length, avgImpressions: avg(v3Micro, (w) => w.impressions), avgReads: avg(v3Micro, (w) => w.reads), avgComments: avg(v3Micro, (w) => w.comments) },
        v4Micro: { count: v4Micro.length, avgImpressions: avg(v4Micro, (w) => w.impressions), avgReads: avg(v4Micro, (w) => w.reads), avgComments: avg(v4Micro, (w) => w.comments) },
        v3Long: { count: v3Long.length, avgImpressions: avg(v3Long, (w) => w.impressions), avgReads: avg(v3Long, (w) => w.reads), avgComments: avg(v3Long, (w) => w.comments) },
        v4Long: { count: v4Long.length, avgImpressions: avg(v4Long, (w) => w.impressions), avgReads: avg(v4Long, (w) => w.reads), avgComments: avg(v4Long, (w) => w.comments) },
      },
    },
    emotions: Object.entries(emotionCount)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    philosophers: Object.values(philosopherCount).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    milestones,
    quotes,
    dailyTrend,
    calendar,
    trackedWorks: coreWorks,
    posts,
    materials,
    reviews,
  };

  fs.mkdirSync(path.dirname(DATA_OUT), { recursive: true });
  fs.writeFileSync(DATA_OUT, JSON.stringify(payload, null, 2), "utf8");

  // 6. Generate Dynamic SVG Overview Card for README
  generateLiveSvg(payload);

  // 7. Update README dynamic block
  updateReadmeBlock(payload);

  console.log(`[OK] 同步完成 → ${DATA_OUT}`);
  console.log(`     素材: ${materials.length} | 终稿档案: ${posts.length} (已发布 ${payload.kpis.publishedDrafts}) | 复盘: ${reviews.length}`);
  console.log(`     去重追踪核心作品: ${coreWorks.length} 条 | 累计展现: ${fmtNum(uniqueImpressions)} | 阅读: ${fmtNum(uniqueReads)} | 点赞: ${fmtNum(uniqueLikes)} | 评论: ${fmtNum(uniqueComments)}`);
}

function generateLiveSvg(data) {
  const { kpis, meta, dailyTrend } = data;
  const recent = dailyTrend.slice(-10);
  const maxVal = Math.max(...recent.map((d) => d.impressions), 100);

  // Build sparkline SVG path
  const sx = 545, sy = 112, sw = 300, sh = 56;
  const pts = recent.map((d, i) => {
    const x = sx + (recent.length > 1 ? (i / (recent.length - 1)) * sw : sw / 2);
    const y = sy + sh - (d.impressions / maxVal) * (sh - 8);
    return [x, y, d];
  });
  const linePath = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const areaPath = pts.length
    ? `${linePath} L${pts[pts.length - 1][0].toFixed(1)},${(sy + sh).toFixed(1)} L${pts[0][0].toFixed(1)},${(sy + sh).toFixed(1)} Z`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="210" viewBox="0 0 880 210" role="img" aria-label="异彩空间动态数据概览">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#11141B"/>
      <stop offset="60%" stop-color="#161A23"/>
      <stop offset="100%" stop-color="#1E1915"/>
    </linearGradient>
    <linearGradient id="amberLine" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#5B9A8B"/>
      <stop offset="100%" stop-color="#D99B4E"/>
    </linearGradient>
    <linearGradient id="amberArea" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#D99B4E" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#D99B4E" stop-opacity="0.02"/>
    </linearGradient>
  </defs>

  <rect x="0.5" y="0.5" width="879" height="209" rx="16" fill="url(#bg)" stroke="#2C303A"/>
  <circle cx="820" cy="30" r="95" fill="#D99B4E" fill-opacity="0.06"/>

  <!-- Header -->
  <text x="28" y="36" fill="#D99B4E" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="13" font-weight="600" letter-spacing="1.2">异彩空间 · 实时数据脉冲</text>
  <text x="28" y="57" fill="#9BA1AE" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11.5">活跃平台：今日头条（${escapeXml(meta.creator.authorLevel)} · 创作第 ${meta.creator.creatorDay} 天） · 统计区间 ${escapeXml(meta.dateRange.start)} ~ ${escapeXml(meta.dateRange.end)}</text>
  <rect x="742" y="22" width="110" height="24" rx="12" fill="#5B9A8B" fill-opacity="0.18" stroke="#5B9A8B" stroke-opacity="0.5"/>
  <circle cx="758" cy="34" r="3.5" fill="#6FD1B8"/>
  <text x="769" y="38" fill="#B8EDE0" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11" font-weight="600">连续日更 ${meta.creator.activeStreakDays} 天</text>

  <!-- Divider -->
  <line x1="28" y1="74" x2="852" y2="74" stroke="#282C36" stroke-width="1"/>

  <!-- 4 KPI Columns -->
  <g transform="translate(28, 102)">
    <text x="0" y="0" fill="#8C93A2" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11.5">累计已发布终稿</text>
    <text x="0" y="34" fill="#F3EFE6" font-family="Georgia, PingFang SC, sans-serif" font-size="30" font-weight="700">${kpis.publishedDrafts}</text>
    <text x="0" y="56" fill="#5B9A8B" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11">平台作品总计 ${meta.creator.totalPlatformWorks}+ 条</text>
  </g>

  <g transform="translate(158, 102)">
    <text x="0" y="0" fill="#8C93A2" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11.5">去重追踪展现量</text>
    <text x="0" y="34" fill="#D99B4E" font-family="Georgia, PingFang SC, sans-serif" font-size="30" font-weight="700">${fmtNum(kpis.uniqueImpressions)}</text>
    <text x="0" y="56" fill="#9BA1AE" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11">${kpis.uniqueTrackedWorks} 篇头条作品去重</text>
  </g>

  <g transform="translate(308, 102)">
    <text x="0" y="0" fill="#8C93A2" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11.5">累计评论互动</text>
    <text x="0" y="34" fill="#E07A5F" font-family="Georgia, PingFang SC, sans-serif" font-size="30" font-weight="700">${fmtNum(kpis.uniqueComments)}</text>
    <text x="0" y="56" fill="#9BA1AE" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11">最高单篇 ${kpis.topByComments?.comments || 0} 条评论</text>
  </g>

  <g transform="translate(432, 102)">
    <text x="0" y="0" fill="#8C93A2" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11.5">素材储备库</text>
    <text x="0" y="34" fill="#F3EFE6" font-family="Georgia, PingFang SC, sans-serif" font-size="30" font-weight="700">${kpis.totalMaterials}</text>
    <text x="0" y="56" fill="#9BA1AE" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11">${kpis.totalReviews} 份巡检复盘</text>
  </g>

  <!-- Vertical separator -->
  <line x1="528" y1="90" x2="528" y2="180" stroke="#282C36" stroke-width="1"/>

  <!-- Mini Sparkline -->
  <text x="545" y="102" fill="#8C93A2" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11.5">近 ${recent.length} 期复盘展现量走势（最高 ${fmtNum(maxVal)}）</text>
  <line x1="${sx}" y1="${sy + sh}" x2="${sx + sw}" y2="${sy + sh}" stroke="#2A2F3A" stroke-width="1"/>
  ${areaPath ? `<path d="${areaPath}" fill="url(#amberArea)"/>` : ""}
  ${linePath ? `<path d="${linePath}" fill="none" stroke="url(#amberLine)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
  ${pts.map(([x, y], i) => (i === pts.length - 1 ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#D99B4E" stroke="#11141B" stroke-width="2"/>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="#F3EFE6" fill-opacity="0.65"/>`)).join("")}
  ${recent.length ? `<text x="${sx}" y="${sy + sh + 16}" fill="#767D8D" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="10">${escapeXml(recent[0].date.slice(5))}</text><text x="${sx + sw}" y="${sy + sh + 16}" text-anchor="end" fill="#767D8D" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="10">${escapeXml(recent[recent.length - 1].date.slice(5))}</text>` : ""}
</svg>
`;
  fs.mkdirSync(path.dirname(SVG_OUT), { recursive: true });
  fs.writeFileSync(SVG_OUT, svg, "utf8");
}

function updateReadmeBlock(data) {
  if (!fs.existsSync(README_PATH)) return;
  const raw = fs.readFileSync(README_PATH, "utf8");
  const startTag = "<!-- DYNAMIC-DASHBOARD:START -->";
  const endTag = "<!-- DYNAMIC-DASHBOARD:END -->";
  if (!raw.includes(startTag) || !raw.includes(endTag)) return;

  const latestRows = data.posts
    .filter((p) => p.platform === "今日头条")
    .slice(0, 10)
    .map((p) => {
      const m = p.metrics;
      const imp = m ? fmtNum(m.totalImpressions) : "—";
      const read = m ? fmtNum(m.totalReads) : "—";
      const cmt = m ? fmtNum(m.totalComments) : "—";
      const linkTitle = p.url ? `[${p.title.replace(/\|/g, "｜")}](${p.url})` : p.title.replace(/\|/g, "｜");
      const ver = p.editorialVersion === "v4.0" ? "`v4.0`" : "`v3.x`";
      return `| ${p.date} | ${ver} | ${linkTitle} | ${p.publishStatus} | ${imp} | ${read} | ${cmt} |`;
    })
    .join("\n");

  const block = `${startTag}
> 最近同步时间：\`${data.meta.generatedAt.slice(0, 16).replace("T", " ")} UTC\` · 统计区间：\`${data.meta.dateRange.start} ~ ${data.meta.dateRange.end}\`

![异彩空间实时数据脉冲](./assets/live-overview.svg)

| 发布日期 | 版本 | 今日头条长文标题（含配对微头条汇总） | 状态 | 展现 | 阅读 | 评论 |
| :--- | :---: | :--- | :---: | ---: | ---: | ---: |
${latestRows}

*注：展现/阅读/评论按「长文 + 同日定制微头条」最新去重快照汇总，不含历史手动回复同步短句。*
${endTag}`;

  const updated = raw.replace(new RegExp(`${startTag}[\\s\\S]*?${endTag}`), block);
  fs.writeFileSync(README_PATH, updated, "utf8");
}

main();
