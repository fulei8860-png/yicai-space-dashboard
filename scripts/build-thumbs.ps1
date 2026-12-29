# 异彩空间 · 封面缩略图批量压缩脚本（使用 Windows 原生 .NET System.Drawing，零外部依赖）
param(
  [string]$VaultRoot = "G:\My Drive\异彩空间-数据中心",
  [string]$OutDir = "$PSScriptRoot\..\assets\thumbs",
  [int]$Width = 640,
  [int]$Height = 360,
  [int]$Quality = 78
)

Add-Type -AssemblyName System.Drawing

if (-not (Test-Path $OutDir)) {
  New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}

$jsonPath = Join-Path $PSScriptRoot "..\data\dashboard.json"
if (-not (Test-Path $jsonPath)) {
  Write-Error "请先运行 npm run sync 生成 data/dashboard.json"
  exit 1
}

$data = Get-Content -Path $jsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)

$created = 0
$skipped = 0
$missing = 0

foreach ($post in $data.posts) {
  if (-not $post.coverThumb) { continue }
  $fileName = [System.IO.Path]::GetFileName($post.coverThumb)
  $outPath = Join-Path $OutDir $fileName
  if (Test-Path $outPath) {
    $skipped++
    continue
  }

  # Reverse map: 2026-12-29--cover-chess-stone-table.jpg -> assets\2026-12-29\cover-chess-stone-table.*
  $rel = $fileName -replace '--', '\'
  $baseNoExt = [System.IO.Path]::Combine($VaultRoot, "assets", [System.IO.Path]::ChangeExtension($rel, $null).TrimEnd('.'))
  $src = $null
  foreach ($ext in @('.jpg', '.jpeg', '.png', '.webp')) {
    $cand = "$baseNoExt$ext"
    if (Test-Path $cand) { $src = $cand; break }
  }
  if (-not $src) { $missing++; continue }

  try {
    $img = [System.Drawing.Image]::FromFile($src)
    # Center-crop to 16:9 aspect ratio
    $targetRatio = $Width / [double]$Height
    $srcRatio = $img.Width / [double]$img.Height
    if ($srcRatio -gt $targetRatio) {
      $cropH = $img.Height
      $cropW = [int]($cropH * $targetRatio)
      $cropX = [int](($img.Width - $cropW) / 2)
      $cropY = 0
    } else {
      $cropW = $img.Width
      $cropH = [int]($cropW / $targetRatio)
      $cropX = 0
      $cropY = [int](($img.Height - $cropH) / 2)
    }
    $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $Width, $Height)), $cropX, $cropY, $cropW, $cropH, [System.Drawing.GraphicsUnit]::Pixel)
    $bmp.Save($outPath, $jpegCodec, $encParams)
    $g.Dispose(); $bmp.Dispose(); $img.Dispose()
    $created++
  } catch {
    Write-Warning "Failed: $src -> $($_.Exception.Message)"
  }
}

Write-Host "[OK] 缩略图处理完成: 新增 $created | 跳过 $skipped | 缺失 $missing"
$totalKB = [math]::Round(((Get-ChildItem $OutDir -File | Measure-Object Length -Sum).Sum / 1KB), 1)
Write-Host "     缩略图目录总大小: $totalKB KB"
