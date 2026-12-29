#!/usr/bin/env node
/**
 * 无本地 git 环境下的 GitHub Git Data API 一键提交推送脚本
 * 依赖已登录的 gh CLI（自动通过 plugin launcher 调用）
 */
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
const MESSAGE = getArg("--message", `chore(data): sync 异彩空间 dashboard (${new Date().toISOString().slice(0, 10)})`);

const GH_BIN =
  process.platform === "win32" &&
  fs.existsSync("C:\\Users\\forrs\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd")
    ? "C:\\Users\\forrs\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd"
    : "gh";

const IGNORE = new Set(["node_modules", ".git", ".DS_Store", "Thumbs.db"]);

function walk(dir, rel = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE.has(entry.name) || entry.name.endsWith(".log") || entry.name.endsWith(".tmp")) continue;
    const full = path.join(dir, entry.name);
    const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(full, nextRel));
    else out.push({ full, rel: nextRel });
  }
  return out;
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
  console.log(`[INFO] 准备上传 ${files.length} 个文件至 ${REPO} (${BRANCH})...`);

  let parentSha = null;
  let baseTreeSha = null;
  let refExists = false;
  try {
    const ref = ghApi(`repos/${REPO}/git/ref/heads/${BRANCH}`);
    parentSha = ref.object.sha;
    const commit = ghApi(`repos/${REPO}/git/commits/${parentSha}`);
    baseTreeSha = commit.tree.sha;
    refExists = true;
    console.log(`[INFO] 基于现有提交: ${parentSha.slice(0, 7)}`);
  } catch {
    console.log(`[INFO] 空仓库，先通过 Contents API 初始化 README.md...`);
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
    refExists = true;
    console.log(`[INFO] 已初始化仓库提交: ${parentSha.slice(0, 7)}`);
  }

  // Upload blobs
  const treeItems = [];
  for (let i = 0; i < files.length; i++) {
    const { full, rel } = files[i];
    const buf = fs.readFileSync(full);
    const blob = ghApi(`repos/${REPO}/git/blobs`, "POST", {
      content: buf.toString("base64"),
      encoding: "base64",
    });
    treeItems.push({ path: rel, mode: "100644", type: "blob", sha: blob.sha });
    if ((i + 1) % 10 === 0 || i === files.length - 1) {
      console.log(`  上传对象 ${i + 1}/${files.length}`);
    }
  }

  const treePayload = { tree: treeItems };
  if (baseTreeSha) treePayload.base_tree = baseTreeSha;
  const tree = ghApi(`repos/${REPO}/git/trees`, "POST", treePayload);

  const commitPayload = { message: MESSAGE, tree: tree.sha };
  if (parentSha) commitPayload.parents = [parentSha];
  const newCommit = ghApi(`repos/${REPO}/git/commits`, "POST", commitPayload);

  if (refExists) {
    ghApi(`repos/${REPO}/git/refs/heads/${BRANCH}`, "PATCH", { sha: newCommit.sha, force: false });
  } else {
    ghApi(`repos/${REPO}/git/refs`, "POST", { ref: `refs/heads/${BRANCH}`, sha: newCommit.sha });
  }

  console.log(`[OK] 推送成功! Commit: ${newCommit.sha.slice(0, 7)} → https://github.com/${REPO}/tree/${BRANCH}`);
}

main().catch((err) => {
  console.error("[ERROR]", err.stderr?.toString() || err.message);
  process.exit(1);
});
