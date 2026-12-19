<#
.SYNOPSIS
    Generates crisp, halo-free transparent app icons for 静界 (Lumina Ambient)
    from the source squircle artwork.
.DESCRIPTION
    Performs exterior corner flood-fill + color-unmatting edge decontamination
    so zero white corners or fringes remain on dark or light backgrounds, then
    outputs:
      - public\app-icon.png         (256x256 32-bit RGBA PNG)
      - public\favicon.ico          (16, 32, 48 px PNG-in-ICO)
      - desktop\Assets\app.ico      (16, 24, 32, 48, 64, 128, 256 px PNG-in-ICO)
#>
param(
    [string]$SourcePath = "C:\Users\Lenovo\.gemini\antigravity\brain\accbcd53-190c-4015-a919-16b05ddbdc9a\.user_uploaded\media_1797663454165_ab01d77b.jpg",
    [string]$WorkspaceRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $SourcePath)) {
    throw "Source icon image not found: $SourcePath"
}

$publicDir = Join-Path $WorkspaceRoot "public"
$desktopAssetsDir = Join-Path $WorkspaceRoot "desktop\Assets"
New-Item -ItemType Directory -Force -Path $publicDir | Out-Null
New-Item -ItemType Directory -Force -Path $desktopAssetsDir | Out-Null

$pngOut = Join-Path $publicDir "app-icon.png"
$faviconOut = Join-Path $publicDir "favicon.ico"
$appIcoOut = Join-Path $desktopAssetsDir "app.ico"

Add-Type -ReferencedAssemblies @("System.Drawing") -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class JingjieIconBuilder
{
    public static void BuildAll(string sourcePath, string pngOut, string faviconOut, string appIcoOut)
    {
        using (var srcRaw = new Bitmap(sourcePath))
        using (var cleanMaster = ExtractSquircleWithCleanAlpha(srcRaw))
        {
            // 256x256 transparent PNG for header brand mark & web icon
            using (var png256 = ResizeClean(cleanMaster, 256))
            {
                png256.Save(pngOut, ImageFormat.Png);
            }

            // Multi-size PNG-in-ICO for web favicon (16, 32, 48)
            WritePngIco(cleanMaster, new[] { 16, 32, 48 }, faviconOut);

            // Multi-size PNG-in-ICO for Windows desktop EXE & System Tray (16..256)
            WritePngIco(cleanMaster, new[] { 16, 24, 32, 48, 64, 128, 256 }, appIcoOut);
        }
    }

    private static Bitmap ExtractSquircleWithCleanAlpha(Bitmap srcRaw)
    {
        int w = srcRaw.Width;
        int h = srcRaw.Height;

        var work = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(work))
        {
            g.DrawImage(srcRaw, 0, 0, w, h);
        }

        var rect = new Rectangle(0, 0, w, h);
        var data = work.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int stride = data.Stride;
        byte[] buf = new byte[stride * h];
        Marshal.Copy(data.Scan0, buf, 0, buf.Length);

        // Compute luminance array
        double[] lum = new double[w * h];
        for (int y = 0; y < h; y++)
        {
            int rowOff = y * stride;
            int idxRow = y * w;
            for (int x = 0; x < w; x++)
            {
                int o = rowOff + x * 4;
                byte b = buf[o];
                byte g = buf[o + 1];
                byte r = buf[o + 2];
                lum[idxRow + x] = 0.299 * r + 0.587 * g + 0.114 * b;
            }
        }

        // BFS from all four image border edges through exterior & outer anti-aliased edge pixels.
        // Interior spirals are isolated by a thick ~100px dark midnight-navy band (lum ~15),
        // so flooding pixels with lum > 38 stops right at the solid dark squircle rim.
        byte[] visited = new byte[w * h];
        var queue = new Queue<int>(w * 4);

        Action<int, int> tryEnqueue = (x, y) =>
        {
            int idx = y * w + x;
            if (visited[idx] == 0 && lum[idx] > 38.0)
            {
                visited[idx] = 1;
                queue.Enqueue(idx);
            }
        };

        for (int x = 0; x < w; x++)
        {
            tryEnqueue(x, 0);
            tryEnqueue(x, h - 1);
        }
        for (int y = 0; y < h; y++)
        {
            tryEnqueue(0, y);
            tryEnqueue(w - 1, y);
        }

        int[] dx = { -1, 1, 0, 0 };
        int[] dy = { 0, 0, -1, 1 };

        while (queue.Count > 0)
        {
            int idx = queue.Dequeue();
            int cx = idx % w;
            int cy = idx / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d];
                int ny = cy + dy[d];
                if (nx >= 0 && nx < w && ny >= 0 && ny < h)
                {
                    int nIdx = ny * w + nx;
                    if (visited[nIdx] == 0 && lum[nIdx] > 38.0)
                    {
                        visited[nIdx] = 1;
                        queue.Enqueue(nIdx);
                    }
                }
            }
        }

        // Mark a 1px inward fringe adjacent to visited pixels so any slightly darker
        // JPEG ringing edge pixel is also cleanly decontaminated.
        byte[] edgeRim = new byte[w * h];
        long fgRSum = 0, fgGSum = 0, fgBSum = 0, fgCount = 0;
        for (int y = 1; y < h - 1; y++)
        {
            int rowOff = y * stride;
            int idxRow = y * w;
            for (int x = 1; x < w - 1; x++)
            {
                int idx = idxRow + x;
                if (visited[idx] == 0)
                {
                    bool touchesOutside =
                        visited[idx - 1] == 1 || visited[idx + 1] == 1 ||
                        visited[idx - w] == 1 || visited[idx + w] == 1;
                    if (touchesOutside)
                    {
                        edgeRim[idx] = 1;
                    }
                    else
                    {
                        // Check if 4..8px inside dark border to sample true squircle rim RGB
                        bool nearOutside =
                            (x > 6 && visited[idx - 6] == 1) ||
                            (x < w - 7 && visited[idx + 6] == 1) ||
                            (y > 6 && visited[idx - 6 * w] == 1) ||
                            (y < h - 7 && visited[idx + 6 * w] == 1);
                        if (nearOutside && lum[idx] < 32.0)
                        {
                            int o = rowOff + x * 4;
                            fgBSum += buf[o];
                            fgGSum += buf[o + 1];
                            fgRSum += buf[o + 2];
                            fgCount++;
                        }
                    }
                }
            }
        }

        byte fgR = fgCount > 0 ? (byte)Math.Round((double)fgRSum / fgCount) : (byte)13;
        byte fgG = fgCount > 0 ? (byte)Math.Round((double)fgGSum / fgCount) : (byte)15;
        byte fgB = fgCount > 0 ? (byte)Math.Round((double)fgBSum / fgCount) : (byte)30;
        double fgLum = 0.299 * fgR + 0.587 * fgG + 0.114 * fgB;

        // Un-matte visited exterior & 1px edge rim pixels:
        // True foreground color is solid dark squircle rim (fgR, fgG, fgB);
        // exterior background is white (~252). Computing alpha from luminance and
        // replacing RGB with (fgR, fgG, fgB) eliminates white fringes completely.
        double bgLum = 246.0;
        int minX = w, maxX = 0, minY = h, maxY = 0;

        for (int y = 0; y < h; y++)
        {
            int rowOff = y * stride;
            int idxRow = y * w;
            for (int x = 0; x < w; x++)
            {
                int idx = idxRow + x;
                int o = rowOff + x * 4;
                byte alpha = 255;

                if (visited[idx] == 1)
                {
                    double l = lum[idx];
                    if (l >= bgLum)
                    {
                        alpha = 0;
                    }
                    else
                    {
                        double t = (bgLum - l) / (bgLum - fgLum);
                        if (t < 0.0) t = 0.0;
                        if (t > 1.0) t = 1.0;
                        // Gentle gamma trim kills subtle JPEG white ringing
                        t = Math.Pow(t, 1.25);
                        alpha = (byte)Math.Round(t * 255.0);
                    }
                    // Always store dark fg RGB even on transparent pixels to prevent white bleed on downsample
                    buf[o] = fgB;
                    buf[o + 1] = fgG;
                    buf[o + 2] = fgR;
                    buf[o + 3] = alpha;
                }
                else if (edgeRim[idx] == 1)
                {
                    // Decontaminate subtle JPEG overshoot/ringing on immediate solid rim pixel
                    buf[o] = fgB;
                    buf[o + 1] = fgG;
                    buf[o + 2] = fgR;
                    buf[o + 3] = 255;
                }
                else
                {
                    buf[o + 3] = 255;
                }

                if (alpha > 16)
                {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        Marshal.Copy(buf, 0, data.Scan0, buf.Length);
        work.UnlockBits(data);

        // Crop tightly to squircle bounding box and center into a clean square with ~2.5% breathing margin
        int cropW = Math.Max(1, maxX - minX + 1);
        int cropH = Math.Max(1, maxY - minY + 1);
        int side = Math.Max(cropW, cropH);
        int pad = (int)Math.Round(side * 0.025);
        int canvasSize = side + pad * 2;

        // Use Premultiplied ARGB for mathematically clean bicubic filtering with zero fringe
        var master = new Bitmap(canvasSize, canvasSize, PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(master))
        {
            g.Clear(Color.Transparent);
            g.CompositingMode = CompositingMode.SourceCopy;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;

            int destX = (canvasSize - cropW) / 2;
            int destY = (canvasSize - cropH) / 2;
            g.DrawImage(work, new Rectangle(destX, destY, cropW, cropH), new Rectangle(minX, minY, cropW, cropH), GraphicsUnit.Pixel);
        }

        work.Dispose();
        return master;
    }

    private static Bitmap ResizeClean(Bitmap masterPArgb, int size)
    {
        var resizedPArgb = new Bitmap(size, size, PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(resizedPArgb))
        {
            g.Clear(Color.Transparent);
            g.CompositingMode = CompositingMode.SourceOver;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;

            using (var attrs = new ImageAttributes())
            {
                attrs.SetWrapMode(WrapMode.TileFlipXY);
                g.DrawImage(
                    masterPArgb,
                    new Rectangle(0, 0, size, size),
                    0, 0, masterPArgb.Width, masterPArgb.Height,
                    GraphicsUnit.Pixel,
                    attrs
                );
            }
        }

        // Convert to standard straight-alpha Format32bppArgb for maximum PNG/ICO compatibility
        var straight = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(straight))
        {
            g.CompositingMode = CompositingMode.SourceCopy;
            g.DrawImage(resizedPArgb, 0, 0, size, size);
        }
        resizedPArgb.Dispose();
        return straight;
    }

    private static void WritePngIco(Bitmap masterPArgb, int[] sizes, string outputPath)
    {
        var pngBlobs = new List<byte[]>(sizes.Length);
        foreach (int sz in sizes)
        {
            using (var bmp = ResizeClean(masterPArgb, sz))
            using (var ms = new MemoryStream())
            {
                bmp.Save(ms, ImageFormat.Png);
                pngBlobs.Add(ms.ToArray());
            }
        }

        using (var fs = new FileStream(outputPath, FileMode.Create, FileAccess.Write))
        using (var bw = new BinaryWriter(fs))
        {
            // ICONDIR header (6 bytes)
            bw.Write((ushort)0);              // Reserved
            bw.Write((ushort)1);              // Type = 1 (ICO)
            bw.Write((ushort)sizes.Length);   // Image count

            int offset = 6 + (16 * sizes.Length);
            for (int i = 0; i < sizes.Length; i++)
            {
                int sz = sizes[i];
                byte dim = (sz >= 256) ? (byte)0 : (byte)sz;
                bw.Write(dim);                      // Width (0 means 256)
                bw.Write(dim);                      // Height (0 means 256)
                bw.Write((byte)0);                  // Color palette count
                bw.Write((byte)0);                  // Reserved
                bw.Write((ushort)1);                // Color planes
                bw.Write((ushort)32);               // Bits per pixel
                bw.Write((uint)pngBlobs[i].Length); // Image data size
                bw.Write((uint)offset);             // Offset in file
                offset += pngBlobs[i].Length;
            }

            foreach (var blob in pngBlobs)
            {
                bw.Write(blob);
            }
        }
    }
}
"@

[JingjieIconBuilder]::BuildAll($SourcePath, $pngOut, $faviconOut, $appIcoOut)

Write-Host "Generated icons successfully:"
Get-Item $pngOut, $faviconOut, $appIcoOut | Select-Object FullName, Length | Format-Table -AutoSize
