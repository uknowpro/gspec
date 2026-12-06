param(
    [Parameter(Mandatory = $true)][string] $Setup,
    [Parameter(Mandatory = $true)][string] $Version
)

$ErrorActionPreference = 'Stop'
$testRoot = Join-Path $env:RUNNER_TEMP ('gspec-install-' + [guid]::NewGuid().ToString('N'))
$installer = (Resolve-Path -LiteralPath $Setup).Path
$installRoot = Join-Path $testRoot 'programs'
$profile = Join-Path $testRoot 'profile'
$project = Join-Path $testRoot 'project'
$fixture = Join-Path $testRoot 'fixture'
$appDir = Join-Path $installRoot "app-$Version"
$uninstaller = Join-Path $installRoot 'unins000.exe'

function Install-GSpec($Path, $Options) {
    $process = Start-Process -FilePath $Path -ArgumentList $Options -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Setup exited with code $($process.ExitCode)." }
}

try {
    New-Item -ItemType Directory -Path $installRoot, $profile, $project, $fixture -Force | Out-Null
    $compiler = $env:INNO_ISCC
    if (!$compiler) { $compiler = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6/ISCC.exe' }
    Set-Content -LiteralPath (Join-Path $fixture 'previous-build.txt') -Value 'previous GSpec build'
    & $compiler /Qp /DGSpecVersion=0.0.0 "/DBuildDir=$fixture" "/O$testRoot" /Fprevious-setup (Join-Path $PSScriptRoot 'gspec.iss')
    if ($LASTEXITCODE) { throw 'The previous desktop installer fixture failed to compile.' }
    $options = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')
    Install-GSpec (Join-Path $testRoot 'previous-setup.exe') ($options + ('/DIR="' + $installRoot + '"'))
    if (!(Test-Path -LiteralPath (Join-Path $installRoot 'app-0.0.0/previous-build.txt'))) { throw 'The prior version did not install.' }

    Set-Content -LiteralPath (Join-Path $profile 'editor-preferences.json') -Value '{"panels":{"inspector":300}}' -Encoding ascii
    @{ project = $project } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $profile 'desktop-session.json') -Encoding utf8NoBOM
    $source = "gspec 1`neffect update_fixture {`n  timeline length=200ms`n  cue at=0ms visual=ring`n}"
    Set-Content -LiteralPath (Join-Path $project 'update-fixture.gspec') -Value $source -Encoding ascii
    Install-GSpec $installer $options

    $executable = Join-Path $appDir 'GSpec.exe'
    $backend = Join-Path $appDir 'resources/gspec.exe'
    if (!(Test-Path -LiteralPath $executable) -or !(Test-Path -LiteralPath $backend)) {
        throw 'The installer did not produce both the Electron app and its Go host.'
    }
    if ((& $backend --version) -ne "GSpec $Version" -or $LASTEXITCODE -ne 0) { throw 'The installed host reports the wrong version.' }
    $current = Get-ItemProperty -LiteralPath 'HKCU:\Software\GSpec'
    if ($current.InstallRoot -ne $installRoot -or $current.InstalledVersion -ne $Version) { throw 'Windows did not register the upgraded version.' }
    $link = Join-Path ([Environment]::GetFolderPath('Programs')) 'GSpec.lnk'
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    if ($shortcut.TargetPath -ne $executable) { throw 'The Start menu still points to the previous version.' }

    $env:GSPEC_DESKTOP_SMOKE = '1'
    $env:GSPEC_DESKTOP_SESSION_SMOKE = $profile
    $app = Start-Process -FilePath $executable -WindowStyle Hidden -PassThru
    if (!$app.WaitForExit(30000)) { $app.Kill(); throw 'The updated desktop timed out during session restore.' }
    if ($app.ExitCode -ne 0) { throw 'The updated desktop could not reopen the prior session.' }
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
        if (!(Test-Path -LiteralPath (Join-Path $project 'update-fixture.gspec')) -or
            !(Test-Path -LiteralPath (Join-Path $profile 'editor-preferences.json'))) {
            throw 'Removing the application affected project files or preferences.'
        }
    }
}
