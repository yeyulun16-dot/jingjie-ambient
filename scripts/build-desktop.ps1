<#
.SYNOPSIS
    Builds the complete portable Windows desktop package for 静界 (Lumina Ambient).
.DESCRIPTION
    1. Ensures transparent icons exist (optionally regenerates if -RegenerateIcons is passed).
    2. Builds the Vite + TypeScript web frontend into f:\myapp\dist\ (skip with -SkipWebBuild).
    3. Publishes the ultra-lightweight .NET 8 + WebView2 native shell into f:\myapp\release\静界\.
    4. Copies dist\ next to 静界.exe and generates 创建桌面快捷方式.bat.
#>
param(
    [switch]$SkipWebBuild,
    [switch]$RegenerateIcons
)

$ErrorActionPreference = "Stop"
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$desktopProj = Join-Path $workspaceRoot "desktop\JingjieDesktop.csproj"
$distDir = Join-Path $workspaceRoot "dist"
$releaseDir = Join-Path $workspaceRoot "release\静界"

function Resolve-Dotnet8Exe {
    $candidates = @()
    if ($env:DOTNET_ROOT) {
        $candidates += (Join-Path $env:DOTNET_ROOT "dotnet.exe")
    }
    $localDotnet = Join-Path $env:LOCALAPPDATA "Microsoft\dotnet\dotnet.exe"
    if ($candidates -notcontains $localDotnet) {
        $candidates += $localDotnet
    }
    $cmd = Get-Command dotnet -ErrorAction SilentlyContinue
    if ($cmd) {
        $candidates += $cmd.Source
    }
    $candidates += "C:\Program Files\dotnet\dotnet.exe"

    foreach ($exe in $candidates | Select-Object -Unique) {
        if ($exe -and (Test-Path $exe)) {
            $sdks = & $exe --list-sdks 2>$null
            if ($sdks -match '^8\.') {
                return $exe
            }
        }
    }
    throw ".NET 8 SDK was not found. Please install .NET 8 SDK first."
}

function Ensure-DotnetRootForUser {
    param([string]$DotnetExePath)
    $dotnetDir = Split-Path -Parent $DotnetExePath
    $systemDotnet = "C:\Program Files\dotnet\dotnet.exe"
    $hasSystemNet8 = $false
    if (Test-Path $systemDotnet) {
        $sysRuntimes = & $systemDotnet --list-runtimes 2>$null
        if ($sysRuntimes -match 'Microsoft\.WindowsDesktop\.App 8\.') {
            $hasSystemNet8 = $true
        }
    }

    if (-not $hasSystemNet8 -and (Test-Path $dotnetDir)) {
        $currentRoot = [Environment]::GetEnvironmentVariable("DOTNET_ROOT", "User")
        if ($currentRoot -ne $dotnetDir) {
            [Environment]::SetEnvironmentVariable("DOTNET_ROOT", $dotnetDir, "User")
            Write-Host "Configured User DOTNET_ROOT=$dotnetDir so 静界.exe launches directly."
        }
    }
}

Write-Host "=== [1/4] Checking Icons & .NET 8 SDK ==="
$appIco = Join-Path $workspaceRoot "desktop\Assets\app.ico"
$appPng = Join-Path $workspaceRoot "public\app-icon.png"
if ($RegenerateIcons -or -not (Test-Path $appIco) -or -not (Test-Path $appPng)) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "generate-icons.ps1")
}

$dotnetExe = Resolve-Dotnet8Exe
Write-Host "Using .NET 8 SDK: $dotnetExe"
Ensure-DotnetRootForUser -DotnetExePath $dotnetExe

if (-not $SkipWebBuild) {
    Write-Host "=== [2/4] Building Web Frontend (npm run build) ==="
    Push-Location $workspaceRoot
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "npm run build failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
}
else {
    Write-Host "=== [2/4] Skipping Web Frontend Build (-SkipWebBuild) ==="
}

if (-not (Test-Path (Join-Path $distDir "index.html"))) {
    throw "Frontend build output not found at $distDir\index.html"
}

Write-Host "=== [3/4] Publishing Native .NET 8 + WebView2 Host ==="
# Preserve existing user portable data folder if rebuilding in place
$existingDataBackup = $null
$releaseDataDir = Join-Path $releaseDir "data"
if (Test-Path $releaseDataDir) {
    $existingDataBackup = Join-Path $env:TEMP ("jingjie-data-backup-" + [Guid]::NewGuid().ToString("N"))
    Move-Item -Path $releaseDataDir -Destination $existingDataBackup
}

try {
    if (Test-Path $releaseDir) {
        Remove-Item -Path $releaseDir -Recurse -Force
    }
    New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

    $dotnetDir = Split-Path -Parent $dotnetExe
    $prevDotnetRoot = $env:DOTNET_ROOT
    $env:DOTNET_ROOT = $dotnetDir
    try {
        & $dotnetExe publish $desktopProj `
            -c Release `
            -r win-x64 `
            --no-self-contained `
            -p:PublishSingleFile=true `
            -p:IncludeNativeLibrariesForSelfExtract=false `
            -p:DebugType=none `
            -p:DebugSymbols=false `
            -o $releaseDir

        if ($LASTEXITCODE -ne 0) {
            throw "dotnet publish failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        $env:DOTNET_ROOT = $prevDotnetRoot
    }

    # Remove unneeded non-x64 WebView2 native loader subdirectories if any were copied
    $runtimesDir = Join-Path $releaseDir "runtimes"
    if (Test-Path $runtimesDir) {
        $x64Loader = Join-Path $runtimesDir "win-x64\native\WebView2Loader.dll"
        $rootLoader = Join-Path $releaseDir "WebView2Loader.dll"
        if ((Test-Path $x64Loader) -and -not (Test-Path $rootLoader)) {
            Copy-Item -Path $x64Loader -Destination $rootLoader -Force
        }
        Remove-Item -Path $runtimesDir -Recurse -Force
    }

    # Clean any stray pdb/xml files to keep portable folder ultra-lean
    Get-ChildItem -Path $releaseDir -Include "*.pdb","*.xml" -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force

    Write-Host "=== [4/4] Copying Frontend Assets & Shortcut Helper ==="
    $releaseDistDir = Join-Path $releaseDir "dist"
    Copy-Item -Path $distDir -Destination $releaseDistDir -Recurse -Force

    # Generate UTF-8 (without BOM) desktop shortcut helper script
    $shortcutBatPath = Join-Path $releaseDir "创建桌面快捷方式.bat"
    $batContent = @'
@echo off
chcp 65001 >nul
setlocal
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
set "EXE_PATH=%APP_DIR%\静界.exe"

if not exist "%EXE_PATH%" (
    echo [错误] 未找到 静界.exe，请确保此脚本位于便携版根目录。
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desktop = [Environment]::GetFolderPath('Desktop'); $lnk = Join-Path $desktop '静界.lnk'; $sc = $ws.CreateShortcut($lnk); $sc.TargetPath = $env:EXE_PATH; $sc.WorkingDirectory = $env:APP_DIR; $sc.IconLocation = ($env:EXE_PATH + ',0'); $sc.Description = '静界 — 沉浸式白噪音与环境音调音台'; $sc.Save(); Write-Host ('已成功创建桌面快捷方式: ' + $lnk)"
echo.
pause
'@
    # Write UTF-8 without BOM with CRLF line endings so cmd.exe parses every line cleanly
    $batContentCrlf = ($batContent -replace "`r?`n", "`r`n") + "`r`n"
    [System.IO.File]::WriteAllText($shortcutBatPath, $batContentCrlf, (New-Object System.Text.UTF8Encoding($false)))

    # Package spotless portable archive (before restoring any local user data/ directory)
    $zipPath = Join-Path (Split-Path -Parent $releaseDir) "jingjie-win-x64-portable.zip"
    if (Test-Path $zipPath) {
        Remove-Item -Path $zipPath -Force
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $releaseDir,
        $zipPath,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $true,
        [System.Text.Encoding]::UTF8
    )

    $cleanFiles = Get-ChildItem -Path $releaseDir -Recurse -File
    $cleanBytes = ($cleanFiles | Measure-Object -Property Length -Sum).Sum
    $cleanMB = [Math]::Round($cleanBytes / 1MB, 2)
    $zipMB = [Math]::Round((Get-Item $zipPath).Length / 1MB, 2)
}
finally {
    if ($existingDataBackup -and (Test-Path $existingDataBackup)) {
        Move-Item -Path $existingDataBackup -Destination $releaseDataDir
    }
}

Write-Host ""
Write-Host "=========================================="
Write-Host " Portable build ready: $releaseDir"
Write-Host " Clean app files: $($cleanFiles.Count)  |  Clean app size: $cleanMB MB"
Write-Host " Portable archive: $zipPath ($zipMB MB)"
Write-Host "=========================================="
Get-ChildItem -Path $releaseDir | Select-Object Name, @{N='SizeKB';E={if($_.PSIsContainer){'<DIR>'}else{[Math]::Round($_.Length/1KB,1)}}} | Format-Table -AutoSize
