# 生成 DeepSeek Harness Desktop 应用图标（build/icon-512.png 与 build/icon.ico）
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$outDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function New-RoundRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

function New-MasterBitmap {
    $size = 512
    $bmp = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

    $rect = [System.Drawing.Rectangle]::new(8, 8, $size - 16, $size - 16)
    $path = New-RoundRectPath 8 8 ($size - 16) ($size - 16) 96
    $bg = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        $rect,
        [System.Drawing.Color]::FromArgb(255, 24, 44, 76),
        [System.Drawing.Color]::FromArgb(255, 8, 14, 28),
        90)
    $g.FillPath($bg, $path)

    $font = [System.Drawing.Font]::new('Segoe UI', 212, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $sf = [System.Drawing.StringFormat]::new()
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $textRect = [System.Drawing.RectangleF]::new(20, 30, 472, 290)
    $g.DrawString('DSH', $font, [System.Drawing.Brushes]::White, $textRect, $sf)

    $barRect = [System.Drawing.Rectangle]::new(166, 352, 180, 22)
    $barPath = New-RoundRectPath 166 352 180 22 11
    $acc = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        $barRect,
        [System.Drawing.Color]::FromArgb(255, 77, 159, 255),
        [System.Drawing.Color]::FromArgb(255, 122, 92, 255),
        0)
    $g.FillPath($acc, $barPath)

    $g.Dispose()
    return $bmp
}

function New-Dib([System.Drawing.Bitmap]$bmp) {
    $w = $bmp.Width; $h = $bmp.Height
    $stride = (($w * 4 + 3) -band (-bnot 3))
    $rect = [System.Drawing.Rectangle]::new(0, 0, $w, $h)
    $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $pixels = [byte[]]::new($stride * $h)
    [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $pixels, 0, $pixels.Length)
    $bmp.UnlockBits($data)
    $andStride = [int]((($w + 31) -band (-bnot 31)) / 8)
    $andSize = $andStride * $h
    $ms = [System.IO.MemoryStream]::new()
    $bw = [System.IO.BinaryWriter]::new($ms)
    $bw.Write([uint32]40)
    $bw.Write([int32]$w)
    $bw.Write([int32]($h * 2))
    $bw.Write([uint16]1)
    $bw.Write([uint16]32)
    $bw.Write([uint32]0)
    $bw.Write([uint32]($pixels.Length + $andSize))
    $bw.Write([int32]0); $bw.Write([int32]0); $bw.Write([uint32]0); $bw.Write([uint32]0)
    $bw.Write($pixels)
    $bw.Write([byte[]]::new($andSize))
    $bw.Flush()
    $dib = $ms.ToArray()
    $bw.Dispose(); $ms.Dispose()
    return , $dib
}

$master = New-MasterBitmap
$png512 = Join-Path $outDir 'icon-512.png'
$master.Save($png512, [System.Drawing.Imaging.ImageFormat]::Png)

$icoPath = Join-Path $outDir 'icon.ico'
$fs = [System.IO.File]::Create($icoPath)
$bw = [System.IO.BinaryWriter]::new($fs)
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
$blobs = New-Object System.Collections.Generic.List[object]

foreach ($s in $sizes) {
    $bmp = [System.Drawing.Bitmap]::new($master, $s, $s)
    if ($s -ge 256) {
        $pms = [System.IO.MemoryStream]::new()
        $bmp.Save($pms, [System.Drawing.Imaging.ImageFormat]::Png)
        $blob = $pms.ToArray()
        $pms.Dispose()
        $bw.Write([byte]0); $bw.Write([byte]0)
        $bw.Write([byte]0); $bw.Write([byte]0)
        $bw.Write([uint16]1); $bw.Write([uint16]32)
        $bw.Write([uint32]$blob.Length)
        $bw.Write([uint32]$offset)
        $offset += $blob.Length
        $blobs.Add($blob)
    } else {
        $dib = New-Dib $bmp
        $bw.Write([byte]($s -band 0xFF)); $bw.Write([byte]($s -band 0xFF))
        $bw.Write([byte]0); $bw.Write([byte]0)
        $bw.Write([uint16]1); $bw.Write([uint16]32)
        $bw.Write([uint32]$dib.Length)
        $bw.Write([uint32]$offset)
        $offset += $dib.Length
        $blobs.Add($dib)
    }
    $bmp.Dispose()
}
foreach ($blob in $blobs) { $bw.Write($blob) }
$bw.Flush(); $bw.Dispose(); $fs.Dispose()
$master.Dispose()

Write-Host "icon.ico: $((Get-Item $icoPath).Length) bytes"
Write-Host "icon-512.png: $((Get-Item $png512).Length) bytes"
