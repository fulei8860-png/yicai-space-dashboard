#!/usr/bin/env node
/**
 * 增量 GitHub Git Data API 提交推送脚本（零本地 git 依赖）
 * - 自动计算本地文件 Git blob SHA-1，与远端树比对
 * - 仅上传新增或变更的文件（日常同步从 ~140s 降至 ~5s）
 * - 若内容无实质变化则自动跳过提交，避免无意义的 Pages 重建
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const REPO = getArg("--repo", "fulei8860-png/yicai-space-dashboard");
const BRANCH = getArg("--branch", "main");
const MESSAGE = getArg("--message", `chore(data): auto-sync 异彩空间 dashboard (${new Date().toISOString().slice(0, 10)})`);

const GH_BIN =
  process.platform === "win32" &&
  fs.existsSync("C:\\Users\\forrs\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd")
    ? "C:\\Users\\forrs\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd"
    : "gh";

const IGNORE_DIRS = new Set(["node_modules", ".git", "logs"]);
const IGNORE_FILES = new Set([".DS_Store", "Thumbs.db", ".env"]);

function walk(dir, rel = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      out.push(...walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name));
    } else {
      if (IGNORE_FILES.has(entry.name) || entry.name.endsWith(".log") || entry.name.endsWith(".tmp")) continue;
      out.push({ full: path.join(dir, entry.name), rel: rel ? `${rel}/${entry.name}` : entry.name });
    }
  }
  return out;
}

function gitBlobSha(buf) {
  const header = Buffer.from(`blob ${buf.length}\0`, "utf8");
  return crypto.createHash("sha1").update(header).update(buf).digest("hex");
}

function normalizeJsonTimestamp(text) {
  // Ignore volatile generatedAt field when checking whether dashboard.json actually has new data
  return text.replace(/"generatedAt"\s*:\s*"[^"]*"/, '"generatedAt":""');
}

function normalizeReadmeTimestamp(text) {
  return text.replace(/最近同步时间：`[^`]*`/, "最近同步时间：``");
}

function ghApi(endpoint, method = "GET", bodyObj = null) {
  const cmdArgs = ["api", endpoint];
  if (method !== "GET") cmdArgs.push("-X", method);
  if (bodyObj !== null) cmdArgs.push("--input", "-");
  const isCmd = GH_BIN.endsWith(".cmd");
  const stdout = execFileSync(isCmd ? "cmd.exe" : GH_BIN, isCmd ? ["/c", GH_BIN, ...cmdArgs] : cmdArgs, {
    input: bodyObj !== null ? JSON.stringify(bodyObj) : undefined,
    maxBuffer: 50 * 1024 * 1024,
    encoding: "utf8",
  });
  return stdout.trim() ? JSON.parse(stdout) : {};
}

async function main() {
  const files = walk(PROJECT_ROOT);
  let parentSha = null;
  let baseTreeSha = null;
  const remoteMap = new Map();

  try {
    const ref = ghApi(`repos/${REPO}/git/ref/heads/${BRANCH}`);
    parentSha = ref.object.sha;
    const commit = ghApi(`repos/${REPO}/git/commits/${parentSha}`);
    baseTreeSha = commit.tree.sha;
    const remoteTree = ghApi(`repos/${REPO}/git/trees/${baseTreeSha}?recursive=1`);
    for (const item of remoteTree.tree || []) {
      if (item.type === "blob") remoteMap.set(item.path, item.sha);
    }
  } catch (err) {
    console.log(`[INFO] 远端分支不可用，初始化 README.md... (${err.message})`);
    const initReadme = path.join(PROJECT_ROOT, "README.md");
    const initContent = fs.existsSync(initReadme) ? fs.readFileSync(initReadme) : Buffer.from(`# ${REPO}\n`);
    const initRes = ghApi(`repos/${REPO}/contents/README.md`, "PUT", {
      message: "chore: initialize repository",
      content: initContent.toString("base64"),
      branch: BRANCH,
    });
    parentSha = initRes.commit.sha;
    const commit = ghApi(`repos/${REPO}/git/commits/${parentSha}`);
    baseTreeSha = commit.tree.sha;
  }

  // Diff local files against remote SHAs
  const changed = [];
  for (const f of files) {
    const buf = fs.readFileSync(f.full);
    const localSha = gitBlobSha(buf);
    const remoteSha = remoteMap.get(f.rel);
    if (localSha !== remoteSha) {
      changed.push({ ...f, buf, localSha, isNew: !remoteSha });
    }
  }

  if (changed.length === 0) {
    console.log(`[SKIP] 全部 ${files.length} 个文件与远端一致，无需推送。`);
    return;
  }

  // Guard against timestamp-only churn in dashboard.json / README.md
  const volatileOnly = changed.every((c) => c.rel === "data/dashboard.json" || c.rel === "README.md");
  if (volatileOnly && remoteMap.has("data/dashboard.json")) {
    let realChange = false;
    for (const c of changed) {
      const remoteBlob = ghApi(`repos/${REPO}/git/blobs/${remoteMap.get(c.rel)}`);
      const remoteText = Buffer.from(remoteBlob.content || "", "base64").toString("utf8");
      const localText = c.buf.toString("utf8");
      if (c.rel === "data/dashboard.json") {
        if (normalizeJsonTimestamp(localText) !== normalizeJsonTimestamp(remoteText)) {
          realChange = true;
          break;
        }
      } else if (c.rel === "README.md") {
        if (normalizeReadmeTimestamp(localText) !== normalizeReadmeTimestamp(remoteText)) {
          realChange = true;
          break;
        }
      }
    }
    if (!realChange) {
      console.log(`[SKIP] 仅同步时间戳变化，无实质新数据，跳过提交。`);
      return;
    }
  }

  console.log(`[INFO] 增量上传 ${changed.length}/${files.length} 个变更文件 → ${REPO} (${BRANCH})`);
  const treeItems = [];
  for (const item of changed) {
    const blob = ghApi(`repos/${REPO}/git/blobs`, "POST", {
      content: item.buf.toString("base64"),
      encoding: "base64",
    });
    treeItems.push({ path: item.rel, mode: "100644", type: "blob", sha: blob.sha });
    console.log(`  ${item.isNew ? "+" : "~"} ${item.rel}`);
  }

  const tree = ghApi(`repos/${REPO}/git/trees`, "POST", {
    base_tree: baseTreeSha,
    tree: treeItems,
  });

  const newCommit = ghApi(`repos/${REPO}/git/commits`, "POST", {
    message: MESSAGE,
    tree: tree.sha,
    parents: [parentSha],
  });

  ghApi(`repos/${REPO}/git/refs/heads/${BRANCH}`, "PATCH", {
    sha: newCommit.sha,
    force: false,
  });

  console.log(`[OK] 增量推送成功! Commit: ${newCommit.sha.slice(0, 7)} → https://github.com/${REPO}/tree/${BRANCH}`);
}

main().catch((err) => {
  console.error("[ERROR]", err.stderr?.toString() || err.message);
  process.exit(1);
});
