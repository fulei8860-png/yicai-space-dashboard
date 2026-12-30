# 注册 Windows 计划任务：YicaiSpace-Dashboard-AutoSync
# 每日 21:15 / 21:45 / 23:05 静默运行，刷新本地数据中心并尝试增量推送 GitHub
param(
  [string]$TaskName = "YicaiSpace-Dashboard-AutoSync"
)

$ErrorActionPreference = "Stop"
$VbsPath = Join-Path $PSScriptRoot "run-sync-hidden.vbs"
if (-not (Test-Path $VbsPath)) { throw "未找到 $VbsPath" }

$Action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$VbsPath`"" -WorkingDirectory $PSScriptRoot
$Triggers = @(
  (New-ScheduledTaskTrigger -Daily -At "21:15"),
  (New-ScheduledTaskTrigger -Daily -At "21:45"),
  (New-ScheduledTaskTrigger -Daily -At "23:05")
)
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 5) `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Triggers `
  -Settings $Settings `
  -Description "异彩空间动态看板每日自动同步任务（21:15 / 21:45 / 23:05 静默刷新并增量推送）" `
  -Force | Out-Null

$t = Get-ScheduledTask -TaskName $TaskName
Write-Host "[OK] 已注册计划任务: $($t.TaskName) | 状态: $($t.State)"
$info = Get-ScheduledTaskInfo -TaskName $TaskName
Write-Host "     下次运行时间: $($info.NextRunTime)"
