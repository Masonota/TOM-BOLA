$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $projectRoot

foreach ($commandName in @('rustc', 'cargo', 'node')) {
    if (-not (Get-Command $commandName -ErrorAction SilentlyContinue)) {
        throw "Missing prerequisite '$commandName'. Install the Windows build prerequisites and retry."
    }
}

$hostLine = (& rustc -vV | Select-String '^host: ').Line
$hostTriple = $hostLine -replace '^host: ', ''
if ($hostTriple -ne 'x86_64-pc-windows-msvc') {
    throw "This release script requires native x64 Windows MSVC Rust (found '$hostTriple')."
}

$tauriVersion = & cargo tauri --version 2>&1
if ($LASTEXITCODE -ne 0 -or (($tauriVersion -join ' ') -notmatch 'tauri-cli\s+2\.')) {
    throw "Tauri CLI 2 is unavailable. Install it with: cargo install tauri-cli --version '^2'"
}

$configPath = Join-Path $projectRoot 'src-tauri/tauri.conf.json'
$config = Get-Content -Raw $configPath | ConvertFrom-Json
if ($config.productName -ne 'TOM-BOLA') {
    throw "Unexpected product name in tauri.conf.json: '$($config.productName)'."
}
if ($config.bundle.windows.webviewInstallMode.type -ne 'offlineInstaller') {
    throw 'Windows WebView2 is not configured for offline installation.'
}
if ($config.bundle.resources) {
    throw 'Review bundle.resources before release; the Windows package must not include the card PDFs.'
}

$buildStarted = Get-Date
$releaseConfig = '{"version":"1.0.0","bundle":{"windows":{"nsis":{"languages":["Italian"],"displayLanguageSelector":false}}}}'
Write-Host 'NSIS installer language: Italian'
& cargo tauri build --bundles nsis --config $releaseConfig
if ($LASTEXITCODE -ne 0) {
    throw "Tauri Windows build failed with exit code $LASTEXITCODE."
}

$bundleDirectory = Join-Path $projectRoot 'src-tauri/target/release/bundle/nsis'
$installers = @(Get-ChildItem -LiteralPath $bundleDirectory -File -Filter '*_x64-setup.exe' |
    Where-Object { $_.LastWriteTime -ge $buildStarted })
if ($installers.Count -ne 1) {
    throw "Expected one freshly built x64 NSIS installer in '$bundleDirectory'; found $($installers.Count)."
}

$releaseDirectory = Join-Path $projectRoot 'release'
$releasePath = Join-Path $releaseDirectory 'TOM-BOLA-1.0.0-windows-x64-setup.exe'
if (Test-Path -LiteralPath $releasePath) {
    throw "Refusing to overwrite existing release artifact '$releasePath'. Verify or move it first."
}
New-Item -ItemType Directory -Path $releaseDirectory -Force | Out-Null
Copy-Item -LiteralPath $installers[0].FullName -Destination $releasePath

$artifact = Get-Item -LiteralPath $releasePath
$hash = Get-FileHash -LiteralPath $releasePath -Algorithm SHA256
Write-Host "Installer: $($artifact.FullName)"
Write-Host "Size: $($artifact.Length) bytes"
Write-Host "SHA-256: $($hash.Hash.ToLowerInvariant())"
