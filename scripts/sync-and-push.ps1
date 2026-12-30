# 异彩空间 · 一键同步 Obsidian 数据中心并增量推送到 GitHub
# 支持并发锁保护 + 日志留痕 + 无实质数据变更自动跳过
param(
  [string]$Repo = "fulei8860-png/yicai-space-dashboard",
  [string]$Branch = "main",
  [string]$Message = "",
  [string]$Reason = "manual"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

$LogDir = Join-Path $ProjectRoot "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
$LogFile = Join-Path $LogDir "sync-history.log"
$Timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"

function Write-Log([string]$Text) {
  $line = "[$Timestamp][$Reason] $Text"
  Add-Content -Path $LogFile -Value $line -Encoding UTF8
  Write-Host $Text
}

# Prevent overlapping sync runs (e.g. publish hook + scheduled task)
$MutexName = "Global\YicaiSpaceDashboardSyncMutex"
$Mutex = New-Object System.Threading.Mutex($false, $MutexName)
$Acquired = $false
try {
  try {
    $Acquired = $Mutex.WaitOne(5000)
  } catch [System.Threading.AbandonedMutexException] {
    $Acquired = $true
  }
  if (-not $Acquired) {
    Write-Log "[SKIP] 已有另一同步进程在运行，跳过本次触发。"
    exit 0
  }

  # Ensure Google Drive Vault is accessible
  $VaultRoot = if ($env:YICAI_VAULT_ROOT) { $env:YICAI_VAULT_ROOT } else { "G:\My Drive\异彩空间-数据中心" }
  if (-not (Test-Path $VaultRoot)) {
    Write-Log "[WARN] 无法访问数据中心 $VaultRoot，跳过同步（请确认 Google Drive 桌面盘已挂载）。"
    exit 1
  }

  # Ensure node & gh shims are discoverable when invoked by Windows Task Scheduler
  $env:Path = "$env:Path;C:\Program Files\nodejs;C:\Users\forrs\.gemini\antigravity\bin"

  if (-not $Message) {
    $Message = "chore(data): auto-sync 异彩空间 dashboard ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
  }

  Write-Log "[1/4] 同步 Obsidian Vault → data/dashboard.json + live SVG + README..."
  $syncOut = & node scripts/sync-from-vault.mjs 2>&1 | Out-String
  Write-Log ($syncOut.Trim())
  if ($LASTEXITCODE -ne 0) { throw "sync-from-vault.mjs 执行失败 (exit $LASTEXITCODE)" }

  Write-Log "[2/4] 增量压缩新增封面缩略图..."
  $thumbOut = & powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-thumbs.ps1 2>&1 | Out-String
  Write-Log ($thumbOut.Trim())
  if ($LASTEXITCODE -ne 0) { throw "build-thumbs.ps1 执行失败 (exit $LASTEXITCODE)" }

  Write-Log "[3/4] 脚本语法自检..."
  & node --check scripts/sync-from-vault.mjs
  & node --check js/charts.js
  & node --check js/app.js
  if ($LASTEXITCODE -ne 0) { throw "JS 语法自检失败" }

  Write-Log "[4/4] 增量推送变更至 GitHub ($Repo @ $Branch)..."
  $pushOut = & node scripts/push-via-gh.mjs --repo $Repo --branch $Branch --message $Message 2>&1 | Out-String
  Write-Log ($pushOut.Trim())
  if ($LASTEXITCODE -ne 0) {
    if ($Reason -eq "scheduled") {
      Write-Log "[WARN] 定时任务本地已刷新完成；当前后台环境无独立 GitHub 登录态，待下次在 Antigravity 执行「异彩空间发布」或配置 GH_TOKEN 后自动推送。"
      exit 0
    }
    throw "push-via-gh.mjs 推送失败 (exit $LASTEXITCODE)"
  }

  Write-Log "[DONE] 看板自动同步完成。"
} catch {
  Write-Log "[ERROR] $($_.Exception.Message)"
  exit 1
} finally {
  if ($Acquired) { try { $Mutex.ReleaseMutex() } catch {} }
  $Mutex.Dispose()
}
