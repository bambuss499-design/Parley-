param([string]$InstallerPath = '')
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP ("parley-installer-test-" + [guid]::NewGuid().ToString('N'))
$other = Join-Path $root 'unrelated'
$install = Join-Path $root 'installed'
$helper = Join-Path $PSScriptRoot '..\desktop\src-tauri\installer\close-existing.ps1'
$processes = @()
try {
    New-Item -ItemType Directory -Path $other, $install -Force | Out-Null
    # An executable at the exact install path must be detected. A same-named
    # executable in another directory must never be stopped by the helper.
    $cmd = Join-Path $env:SystemRoot 'System32\cmd.exe'
    $targetExe = Join-Path $install 'parley-desktop.exe'
    $otherExe = Join-Path $other 'parley-desktop.exe'
    Copy-Item $cmd $targetExe
    Copy-Item $cmd $otherExe
    $processes += Start-Process -FilePath $targetExe -ArgumentList '/c for /L %i in (1,0,2) do @ver >nul' -WindowStyle Hidden -PassThru
    $processes += Start-Process -FilePath $otherExe -ArgumentList '/c for /L %i in (1,0,2) do @ver >nul' -WindowStyle Hidden -PassThru
    Start-Sleep -Milliseconds 600
    foreach ($p in $processes) { if ($p.HasExited) { throw 'Fixture process exited unexpectedly.' } }
    $env:PARLEY_INSTALL_DIR = $install
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action Scan
    if ($LASTEXITCODE -ne 2) { throw "Expected running installation process, got $LASTEXITCODE" }
    if ($InstallerPath) {
        $hashBefore = (Get-FileHash $targetExe -Algorithm SHA256).Hash
        # A silent setup must fail closed, without killing the process or
        # copying over the existing executable when consent cannot be requested.
        $setup = Start-Process -FilePath $InstallerPath -ArgumentList @('/S', "/D=$install") -PassThru -Wait
        if ($setup.ExitCode -eq 0) { throw 'Silent installer unexpectedly succeeded with a running process.' }
        $processes[0].Refresh()
        if ($processes[0].HasExited) { throw 'Silent installer stopped a running process without consent.' }
        if ((Get-FileHash $targetExe -Algorithm SHA256).Hash -ne $hashBefore) { throw 'Installer replaced a locked executable.' }
    }
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action Stop
    if ($LASTEXITCODE -ne 0) { throw "Could not stop fixture process: $LASTEXITCODE" }
    $processes[0].Refresh(); $processes[1].Refresh()
    if (-not $processes[0].HasExited) { throw 'Installed process was not stopped.' }
    if ($processes[1].HasExited) { throw 'Unrelated process was stopped.' }
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action Scan
    if ($LASTEXITCODE -ne 0) { throw "Expected no installed process, got $LASTEXITCODE" }
    Write-Host 'Installer process detection and path scoping verified.'
} finally {
    foreach ($p in $processes) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    Remove-Item Env:PARLEY_INSTALL_DIR -ErrorAction SilentlyContinue
    Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
}
