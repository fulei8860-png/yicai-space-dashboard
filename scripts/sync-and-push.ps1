# 异彩空间 · 一键同步 Obsidian 数据中心并推送到 GitHub
# 自动兼容：有 git 时走 git push；无 git 时走 gh api Git Data API
param(
  [string]$Repo = "fulei8860-png/yicai-space-dashboard",
  [string]$Branch = "main",
  [string]$Message = "chore(data): sync latest 异彩空间 dashboard data"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "[1/4] 同步 Obsidian Vault → data/dashboard.json + live SVG + README..." -ForegroundColor Cyan
node scripts/sync-from-vault.mjs

Write-Host "[2/4] 增量生成 16:9 封面缩略图..." -ForegroundColor Cyan
powershell -ExecutionPolicy Bypass -File scripts/build-thumbs.ps1

Write-Host "[3/4] 语法自检..." -ForegroundColor Cyan
node --check scripts/sync-from-vault.mjs
node --check js/charts.js
node --check js/app.js

Write-Host "[4/4] 推送更新到 GitHub ($Repo @ $Branch)..." -ForegroundColor Cyan
if (Get-Command git -ErrorAction SilentlyContinue) {
  git add -A
  git status --short
  git diff --cached --quiet
  if ($LASTEXITCODE -eq 0) {
    Write-Host "[OK] 没有检测到新变更，无需推送。" -ForegroundColor Green
    exit 0
  }
  git commit -m $Message
  git push origin $Branch
} else {
  node scripts/push-via-gh.mjs --repo $Repo --branch $Branch --message $Message
}

Write-Host "[DONE] 看板已同步上线！" -ForegroundColor Green
