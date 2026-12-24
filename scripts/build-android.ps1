# Build an offline APK with JDK 17, Android SDK platform 36 and Build Tools 36.
param(
    [string]$Jdk = $env:JAVA_HOME,
    [string]$Sdk = $env:ANDROID_HOME
)
$ErrorActionPreference = 'Stop'
function Assert-AndroidStep([string]$Step) {
    if ($LASTEXITCODE -ne 0) { throw "$Step failed ($LASTEXITCODE)" }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    if (!$Jdk) { $Jdk = (Get-ChildItem release/android-sdk -Directory -Filter 'jdk17*' | Select-Object -First 1).FullName }
    if ($Sdk) {
        $platform = "$Sdk/platforms/android-36/android.jar"
        $tools = "$Sdk/build-tools/36.0.0"
    } else {
        $platform = 'release/android-sdk/platform-36_r02.zip-extracted/android-36/android.jar'
        $tools = 'release/android-sdk/build-tools_r36_windows.zip-extracted/android-16'
    }
    foreach ($file in "$Jdk/bin/javac.exe", $platform, "$tools/aapt2.exe", "$tools/lib/d8.jar") {
        if (!(Test-Path -LiteralPath $file)) { throw "Required tool missing: $file" }
    }
    $build = (New-Item -ItemType Directory -Path ("release/android-build/" + [guid]::NewGuid().ToString('N')) -Force).FullName
    foreach ($sub in 'classes','gen','dex','res/drawable-nodpi') {
        New-Item -ItemType Directory -Force -Path "$build/$sub" | Out-Null
    }
    npm.cmd run typecheck
    Assert-AndroidStep 'TypeScript'
    & 'node_modules/.bin/vite.cmd' build --mode android --outDir "$build/www"
    Assert-AndroidStep 'Vite'
    $html = Get-Content -LiteralPath "$build/www/index.html" -Raw
    if ($html -match 'https?://' -or $html -notmatch 'data-android') { throw 'Expected an offline Android build' }

    Get-ChildItem -LiteralPath 'android/res' | Copy-Item -Destination "$build/res" -Recurse
    Copy-Item -LiteralPath 'public/app-icon.png' -Destination "$build/res/drawable-nodpi/launcher.png"
    & "$tools/aapt2.exe" compile --dir "$build/res" -o "$build/resources.zip"
    Assert-AndroidStep 'Compile resources'
    & "$tools/aapt2.exe" link -I $platform --manifest android/AndroidManifest.xml --java "$build/gen" -o "$build/base.apk" "$build/resources.zip"
    Assert-AndroidStep 'Link resources'

    $sources = (Get-ChildItem -Path 'android/src',"$build/gen" -Recurse -File -Filter '*.java').FullName
    & "$Jdk/bin/javac.exe" --release 11 -encoding UTF-8 -classpath $platform -d "$build/classes" $sources
    Assert-AndroidStep 'Compile Android host'
    & "$Jdk/bin/jar.exe" --create --file "$build/host.jar" -C "$build/classes" .
    Assert-AndroidStep 'Jar'
    & "$Jdk/bin/java.exe" -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $platform --output "$build/dex" "$build/host.jar"
    Assert-AndroidStep 'D8'
    # aapt2 -A on Windows can embed backslashes in nested asset names.
    Copy-Item -LiteralPath "$build/www" -Destination "$build/assets" -Recurse
    & "$Jdk/bin/jar.exe" --update --file "$build/base.apk" -C "$build/dex" classes.dex -C $build assets
    Assert-AndroidStep 'Package'
    & "$tools/zipalign.exe" -p 4 "$build/base.apk" "$build/aligned.apk"
    Assert-AndroidStep 'Zipalign'

    # Keep the update key out of both Git and the distributable. DPAPI binds the password to this Windows profile.
    $keys = (New-Item -ItemType Directory -Force -Path 'android/.signing').FullName
    $store = "$keys/jingjie.p12"
    $passwordFile = "$keys/password.dpapi"
    if (!(Test-Path $store) -and !(Test-Path $passwordFile)) {
        $random = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        $rng.GetBytes($random)
        $rng.Dispose()
        $secure = ConvertTo-SecureString ([Convert]::ToBase64String($random)) -AsPlainText -Force
        $secure | ConvertFrom-SecureString | Set-Content -LiteralPath $passwordFile -Encoding ascii
    }
    $secret = Get-Content -LiteralPath $passwordFile | ConvertTo-SecureString
    $env:JINGJIE_APK_PASS = [Net.NetworkCredential]::new('', $secret).Password
    if (!(Test-Path $store)) {
        & "$Jdk/bin/keytool.exe" -genkeypair -alias jingjie -keystore $store -storetype PKCS12 -storepass:env JINGJIE_APK_PASS -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Jingjie Ambient'
        Assert-AndroidStep 'Create signing key'
    }
    & "$Jdk/bin/java.exe" -jar "$tools/lib/apksigner.jar" sign --ks $store --ks-key-alias jingjie --ks-pass env:JINGJIE_APK_PASS --out "$build/app.apk" "$build/aligned.apk"
    Assert-AndroidStep 'Sign APK'
    & "$Jdk/bin/java.exe" -jar "$tools/lib/apksigner.jar" verify --verbose --print-certs "$build/app.apk"
    Assert-AndroidStep 'Verify signature'
    & "$tools/zipalign.exe" -c 4 "$build/app.apk"
    Assert-AndroidStep 'Verify alignment'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead("$build/app.apk")
    try {
        foreach ($file in Get-ChildItem -LiteralPath "$build/www" -Recurse -File) {
            $path = 'assets/' + $file.FullName.Substring("$build/www/".Length).Replace('\','/')
            $entry = $zip.GetEntry($path)
            if (!$entry -or $entry.Length -ne $file.Length) { throw "APK asset mismatch: $path" }
        }
        foreach ($link in [regex]::Matches($html, '(?:src|href)="/([^"]+)"')) {
            if (!$zip.GetEntry('assets/' + $link.Groups[1].Value)) { throw "Invalid asset: $link" }
        }
    } finally { $zip.Dispose() }
    $manifest = [xml](Get-Content -LiteralPath 'android/AndroidManifest.xml' -Raw -Encoding UTF8)
    $version = $manifest.manifest.GetAttribute('versionName', 'http://schemas.android.com/apk/res/android')
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid Android versionName' }
    $apk = "release/jingjie-android-v$version.apk"
    Copy-Item -LiteralPath "$build/app.apk" -Destination $apk -Force
    Get-FileHash -LiteralPath $apk | Format-List
} finally {
    $env:JINGJIE_APK_PASS = $null
    Pop-Location
}
