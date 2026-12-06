param(
    [Parameter(Mandatory = $true)][string] $Setup,
    [Parameter(Mandatory = $true)][string] $Version
)

$ErrorActionPreference = 'Stop'
$testRoot = Join-Path $env:RUNNER_TEMP ('gspec-install-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
$installer = (Resolve-Path -LiteralPath $Setup).Path
$appDir = Join-Path $testRoot "app-$Version"
$uninstaller = Join-Path $testRoot 'unins000.exe'
try {
    $args = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', ('/DIR="' + $testRoot + '"'))
    $process = Start-Process -FilePath $installer -ArgumentList $args -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Setup exited with code $($process.ExitCode)." }

    $executable = Join-Path $appDir 'GSpec.exe'
    $backend = Join-Path $appDir 'resources/gspec.exe'
    if (!(Test-Path -LiteralPath $executable) -or !(Test-Path -LiteralPath $backend)) {
        throw 'The installer did not produce both the Electron app and its Go host.'
    }
    if ((& $backend --version) -ne "GSpec $Version" -or $LASTEXITCODE -ne 0) { throw 'The installed host reports the wrong version.' }
    $env:GSPEC_DESKTOP_EXECUTABLE = $executable
    npm --prefix desktop run smoke
    if ($LASTEXITCODE -ne 0) { throw 'The installed application failed its smoke tests.' }
}
finally {
    Remove-Item Env:GSPEC_DESKTOP_EXECUTABLE -ErrorAction SilentlyContinue
    if ((Test-Path -LiteralPath $uninstaller) -and
        (Resolve-Path -LiteralPath $uninstaller).Path.StartsWith($testRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        $removed = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -WindowStyle Hidden -PassThru -Wait
        if ($removed.ExitCode -ne 0) { throw "The installer cleanup exited with code $($removed.ExitCode)." }
    }
}
