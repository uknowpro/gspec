param(
    [Parameter(Mandatory = $true)][string] $Setup,
    [Parameter(Mandatory = $true)][string] $Version
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$testRoot = Join-Path $env:RUNNER_TEMP ('gspec install-' + [guid]::NewGuid().ToString('N'))
$installer = (Resolve-Path -LiteralPath $Setup).Path
$installRoot = Join-Path $testRoot 'programs'
$profile = Join-Path $testRoot 'profile'
$project = Join-Path $testRoot 'project'
$fixture = Join-Path $testRoot 'fixture'
$priorVersion = '0.5.5'
$legacyDir = Join-Path $installRoot 'app-0.5.2'
$priorExe = Join-Path $installRoot "app-$priorVersion/GSpec.exe"
$appDir = Join-Path $installRoot "app-$Version"
$uninstaller = Join-Path $installRoot 'unins000.exe'

function Install-GSpec($Path, $Options) {
    $process = Start-Process -FilePath $Path -ArgumentList $Options -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Setup exited with code $($process.ExitCode)." }
}

function Test-GSpecStartup($Executable) {
    $app = Start-Process -FilePath $Executable -WindowStyle Hidden -PassThru
    if (!$app.WaitForExit(30000)) { $app.Kill(); throw 'The updated desktop timed out during session restore.' }
    if ($app.ExitCode -ne 0) { throw 'The updated desktop could not reopen the prior session.' }
    $installedVersions = @(Get-ChildItem -LiteralPath $installRoot -Directory -Filter 'app-*')
    if ($installedVersions.Count -ne 1 -or $installedVersions[0].FullName -ne $appDir) {
        throw "Startup left unexpected version folders: $($installedVersions.Name -join ', ')"
    }
}

try {
    New-Item -ItemType Directory -Path $installRoot, $profile, $project, $fixture -Force | Out-Null
    $compiler = $env:INNO_ISCC
    if (!$compiler) { $compiler = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6/ISCC.exe' }
    $brokenManifest = Join-Path $testRoot 'broken-manifest.json'
    Set-Content -LiteralPath (Join-Path $fixture 'broken-build.txt') -Value 'invalid desktop build'
    Set-Content -LiteralPath $brokenManifest -Value '{"version":"99.0.0","files":["broken-build.txt"]}' -Encoding ascii
    & $compiler /Qp /DGSpecVersion=99.0.0 "/DBuildDir=$fixture" "/DManifestFile=$brokenManifest" "/O$testRoot" /Fbroken-setup (Join-Path $PSScriptRoot 'gspec.iss')
    if ($LASTEXITCODE) { throw 'The broken desktop fixture failed to compile.' }

    $options = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')
    $published = [ordered]@{
        '0.5.2' = '825c75f101f180bc93f66cb05b491e912fb2b60c2ee1f45da37c7c300c6e190c'
        '0.5.5' = '8ed2ec0fe40180243575ac8011a4e9d56b430535d562c483828e996f229bfaa4'
    }
    foreach ($oldVersion in $published.Keys) {
        $oldSetup = Join-Path $testRoot "gspec-$oldVersion-setup.exe"
        Invoke-WebRequest -Uri "https://github.com/uknowpro/gspec/releases/download/v$oldVersion/gspec-desktop-v$oldVersion-windows-x64-setup.exe" -OutFile $oldSetup
        if ((Get-FileHash -LiteralPath $oldSetup -Algorithm SHA256).Hash -ne $published[$oldVersion]) {
            throw "The released GSpec $oldVersion installer did not match the pinned SHA-256."
        }
        Install-GSpec $oldSetup ($options + ('/DIR="' + $installRoot + '"'))
    }
    if (!(Test-Path -LiteralPath $priorExe)) { throw 'The prior version did not install.' }
    if (!(Test-Path -LiteralPath (Join-Path $legacyDir 'GSpec.exe')) -or
        (Test-Path -LiteralPath (Join-Path $legacyDir 'gspec-install-files.json'))) {
        throw 'The legacy fixture should be installed without a cleanup inventory.'
    }

    Set-Content -LiteralPath (Join-Path $profile 'editor-preferences.json') -Value '{"panels":{"inspector":300,"appearance":"contrast"}}' -Encoding ascii
    @{ project = $project } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $profile 'desktop-session.json') -Encoding utf8NoBOM
    $source = "gspec 1`neffect update_fixture {`n  timeline length=200ms`n  cue at=0ms visual=ring`n}"
    Set-Content -LiteralPath (Join-Path $project 'update-fixture.gspec') -Value $source -Encoding ascii

    $link = Join-Path ([Environment]::GetFolderPath('Programs')) 'GSpec.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $upgrade = Join-Path $PSScriptRoot 'verify-upgrade.mjs'
    node $upgrade $installRoot (Join-Path $testRoot 'broken-setup.exe') $priorVersion '99.0.0' expect-failure
    if ($LASTEXITCODE) { throw 'The broken update was not rejected.' }
    if ((Get-ItemProperty -LiteralPath 'HKCU:\Software\GSpec').InstalledVersion -ne $priorVersion -or
        $shell.CreateShortcut($link).TargetPath -ne $priorExe -or !(Test-Path -LiteralPath $priorExe)) {
        throw 'The failed update did not keep the prior installation active.'
    }
    if (Test-Path -LiteralPath (Join-Path $installRoot 'app-99.0.0/broken-build.txt')) {
        throw 'The failed update left install files behind.'
    }

    $lockedPriorFile = Join-Path (Split-Path -Parent $priorExe) 'resources/app.asar'
    $fileLock = [IO.File]::Open($lockedPriorFile, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
    try {
        node $upgrade $installRoot $installer $priorVersion $Version
        if ($LASTEXITCODE) { throw 'The desktop could not install the candidate while the prior archive was locked.' }
        if (!(Test-Path -LiteralPath $lockedPriorFile)) { throw 'The locked archive was unexpectedly removed during setup.' }
    }
    finally {
        $fileLock.Dispose()
    }

    $executable = Join-Path $appDir 'GSpec.exe'
    $backend = Join-Path $appDir 'resources/gspec.exe'
    if (!(Test-Path -LiteralPath $executable) -or !(Test-Path -LiteralPath $backend)) {
        throw 'The installer did not produce both the Electron app and its Go host.'
    }
    if ((Get-Content -LiteralPath (Join-Path $appDir 'gspec-install-verified') -Raw).Trim() -ne $Version) {
        throw 'Setup did not record the current editor as a verified version.'
    }
    if ((& $backend --version) -ne "GSpec $Version" -or $LASTEXITCODE -ne 0) { throw 'The installed host reports the wrong version.' }
    $current = Get-ItemProperty -LiteralPath 'HKCU:\Software\GSpec'
    if ($current.InstallRoot -ne $installRoot -or $current.InstalledVersion -ne $Version) { throw 'Windows did not register the upgraded version.' }
    $shortcut = $shell.CreateShortcut($link)
    if ($shortcut.TargetPath -ne $executable) { throw 'The Start menu still points to the previous version.' }
    if (!(Test-Path -LiteralPath $priorExe)) { throw 'The previous executable disappeared before the new app was opened.' }

    $legacyArchive = Join-Path $legacyDir 'resources/app.asar'
    $archiveCopy = Join-Path $testRoot 'legacy-app.asar'
    Copy-Item -LiteralPath $legacyArchive -Destination $archiveCopy
    $env:GSPEC_DESKTOP_SMOKE = '1'
    $env:GSPEC_DESKTOP_SESSION_SMOKE = $profile
    Test-GSpecStartup $executable
    Write-Host "Startup removed v0.5.2 and v$priorVersion and kept only v$Version."
    New-Item -ItemType Directory -Path (Split-Path -Parent $legacyArchive) -Force | Out-Null
    Copy-Item -LiteralPath $archiveCopy -Destination $legacyArchive
    Test-GSpecStartup $executable
    Write-Host 'Startup also removed an older app.asar left without an install inventory.'
    Remove-Item Env:GSPEC_DESKTOP_SMOKE,Env:GSPEC_DESKTOP_SESSION_SMOKE

    $env:GSPEC_DESKTOP_EXECUTABLE = $executable
    npm --prefix desktop run smoke
    if ($LASTEXITCODE -ne 0) { throw 'The installed application failed its smoke tests.' }
}
finally {
    Remove-Item Env:GSPEC_DESKTOP_EXECUTABLE,Env:GSPEC_DESKTOP_SMOKE,Env:GSPEC_DESKTOP_SESSION_SMOKE -ErrorAction SilentlyContinue
    if ((Test-Path -LiteralPath $uninstaller) -and
        (Resolve-Path -LiteralPath $uninstaller).Path.StartsWith($testRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        $removed = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -WindowStyle Hidden -PassThru -Wait
        if ($removed.ExitCode -ne 0) { throw "The installer cleanup exited with code $($removed.ExitCode)." }
        if ($source -and (!(Test-Path -LiteralPath (Join-Path $project 'update-fixture.gspec')) -or
            !(Test-Path -LiteralPath (Join-Path $profile 'editor-preferences.json')))) {
            throw 'Removing the application affected project files or preferences.'
        }
    }
}
