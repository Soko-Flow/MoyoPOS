# Generates every web and desktop icon from one square PNG (1024 px or larger),
# plus a white (inverted) set for dark themes.
# Run from client/:
#   powershell -ExecutionPolicy Bypass -File scripts\generate-icons.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\generate-icons.ps1 -AllowUpscale
param(
  [string]$Source = "assets\brand\icon-1024.png",
  # Lets a source smaller than 1024 px through. Large icons will look soft.
  [switch]$AllowUpscale
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$SourcePath = if ([IO.Path]::IsPathRooted($Source)) { $Source } else { Join-Path $Root $Source }
if (-not (Test-Path $SourcePath)) { throw "Source icon not found: $SourcePath" }

$Name = "MarketFlow"
$Tagline = "Point of sale for restaurants, shops and hotels"
$AltText = "MarketFlow logo with the text: point of sale for restaurants, shops and hotels"

$src = [System.Drawing.Image]::FromFile($SourcePath)
$width = $src.Width
$height = $src.Height
if ($width -ne $height) {
  $src.Dispose()
  throw "The source must be square (got ${width}x${height})."
}
if ($width -lt 1024) {
  if (-not $AllowUpscale) {
    $src.Dispose()
    throw "The source is ${width}x${height}; export it at 1024x1024 or more (or run with -AllowUpscale)."
  }
  Write-Warning "Upscaling a ${width} px source: the 512 px, 256 px and social images will look soft."
}

function Get-OutPath([string]$Relative) {
  $full = Join-Path $Root $Relative
  New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
  return $full
}

function New-Canvas([int]$Width, [int]$Height, [System.Drawing.Color]$Background) {
  $bmp = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear($Background)
  return $bmp, $g
}

# Same image with RGB inverted and alpha kept: black square -> white, white "m." -> black.
function New-InvertedImage($Image) {
  $bmp = New-Object System.Drawing.Bitmap($Image.Width, $Image.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $cm = New-Object System.Drawing.Imaging.ColorMatrix  # starts as identity
  $cm.Matrix00 = -1; $cm.Matrix11 = -1; $cm.Matrix22 = -1
  $cm.Matrix40 = 1; $cm.Matrix41 = 1; $cm.Matrix42 = 1
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetColorMatrix($cm)
  $rect = New-Object System.Drawing.Rectangle(0, 0, $Image.Width, $Image.Height)
  $g.DrawImage($Image, $rect, 0, 0, $Image.Width, $Image.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  $attr.Dispose(); $g.Dispose()
  return $bmp
}

function Add-Mark($Graphics, [int]$X, [int]$Y, [int]$Size, $Image = $src) {
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)  # no halo at the edges
  $rect = New-Object System.Drawing.Rectangle($X, $Y, $Size, $Size)
  $Graphics.DrawImage($Image, $rect, 0, 0, $Image.Width, $Image.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  $attr.Dispose()
}

function Get-PngBytes($Bitmap) {
  $ms = New-Object System.IO.MemoryStream
  $Bitmap.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()
  $ms.Dispose()
  return , $bytes
}

function New-IconBytes([int]$Size, [double]$Scale = 1.0, [System.Drawing.Color]$Background = [System.Drawing.Color]::Transparent, $Image = $src) {
  $bmp, $g = New-Canvas $Size $Size $Background
  $inner = [int][Math]::Round($Size * $Scale)
  $offset = [int][Math]::Floor(($Size - $inner) / 2)
  Add-Mark $g $offset $offset $inner $Image
  $g.Dispose()
  $bytes = Get-PngBytes $bmp
  $bmp.Dispose()
  return , $bytes
}

function Save-Png([string]$Relative, [byte[]]$Bytes) {
  [System.IO.File]::WriteAllBytes((Get-OutPath $Relative), $Bytes)
  Write-Host "  $Relative"
}

# ICO with PNG-compressed entries (supported by Windows and every current browser).
function Save-Ico([string]$Relative, [int[]]$Sizes, $Image = $src) {
  $images = New-Object 'System.Collections.Generic.List[byte[]]'
  foreach ($s in $Sizes) { $images.Add((New-IconBytes $s 1.0 ([System.Drawing.Color]::Transparent) $Image)) }
  $fs = [System.IO.File]::Create((Get-OutPath $Relative))
  $w = New-Object System.IO.BinaryWriter($fs)
  try {
    $w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]$Sizes.Count)
    $offset = 6 + 16 * $Sizes.Count
    for ($i = 0; $i -lt $Sizes.Count; $i++) {
      $dim = if ($Sizes[$i] -ge 256) { 0 } else { $Sizes[$i] }  # 0 means 256
      $w.Write([byte]$dim); $w.Write([byte]$dim)
      $w.Write([byte]0); $w.Write([byte]0)
      $w.Write([UInt16]1); $w.Write([UInt16]32)
      $w.Write([UInt32]$images[$i].Length); $w.Write([UInt32]$offset)
      $offset += $images[$i].Length
    }
    foreach ($img in $images) { $w.Write($img) }
  }
  finally { $w.Dispose() }
  Write-Host "  $Relative ($($Sizes -join ', ') px)"
}

# 1200x630 social card: white background so the black mark stays visible.
function Save-SocialImage([string]$Relative) {
  $bmp, $g = New-Canvas 1200 630 ([System.Drawing.Color]::White)
  Add-Mark $g 510 110 180
  $center = New-Object System.Drawing.StringFormat
  $center.Alignment = [System.Drawing.StringAlignment]::Center
  $titleFont = New-Object System.Drawing.Font("Segoe UI", 72, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $textFont = New-Object System.Drawing.Font("Segoe UI", 34, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $grey = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 82, 82, 82))
  $g.DrawString($Name, $titleFont, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, 330, 1200, 100)), $center)
  $g.DrawString($Tagline, $textFont, $grey, (New-Object System.Drawing.RectangleF(100, 440, 1000, 100)), $center)
  $titleFont.Dispose(); $textFont.Dispose(); $grey.Dispose(); $center.Dispose(); $g.Dispose()
  Save-Png $Relative (Get-PngBytes $bmp)
  $bmp.Dispose()
  $altPath = Get-OutPath ([IO.Path]::ChangeExtension($Relative, ".alt.txt"))
  [System.IO.File]::WriteAllText($altPath, $AltText)  # UTF-8 without BOM
}

$white = New-InvertedImage $src
$transparent = [System.Drawing.Color]::Transparent
$windowSizes = @(16, 24, 32, 48, 64, 128, 256)

try {
  Write-Host "Web (Next.js metadata files):"
  Save-Ico "app\favicon.ico" @(16, 32, 48)
  Save-Png "app\icon.png" (New-IconBytes 512)
  Save-Png "app\apple-icon.png" (New-IconBytes 180 1.0 ([System.Drawing.Color]::Black))
  Save-SocialImage "app\opengraph-image.png"
  Save-SocialImage "app\twitter-image.png"

  Write-Host "Web manifest:"
  Save-Png "public\icons\icon-192.png" (New-IconBytes 192)
  Save-Png "public\icons\icon-512.png" (New-IconBytes 512)
  Save-Png "public\icons\maskable-512.png" (New-IconBytes 512 0.8 ([System.Drawing.Color]::Black))

  Write-Host "In-app logo, white version (dark theme):"
  Save-Png "public\icons\icon-white-192.png" (New-IconBytes 192 1.0 $transparent $white)
  Save-Png "public\icons\icon-white-512.png" (New-IconBytes 512 1.0 $transparent $white)

  Write-Host "Window icons (switched at runtime by the Windows theme):"
  Save-Ico "public\icons\window-black.ico" $windowSizes $src
  Save-Ico "public\icons\window-white.ico" $windowSizes $white

  Write-Host "Desktop .exe / installer (fixed, electron-builder):"
  Save-Ico "build\icon.ico" $windowSizes
  Save-Png "build\icon.png" (New-IconBytes 512)
}
finally {
  $white.Dispose()
  $src.Dispose()
}