# Only processes whose executable path matches this installation are touched.
# Run by the installer after explicit user consent; never delete application data.
param([Parameter(Mandatory=$true)][ValidateSet('Scan','Stop')][string]$Action)
$ErrorActionPreference = 'Stop'
try {
    $root = $env:PARLEY_INSTALL_DIR
    if ([string]::IsNullOrWhiteSpace($root) -or -not [System.IO.Path]::IsPathRooted($root)) { exit 3 }
    $root = [System.IO.Path]::GetFullPath($root)
    $targets = @(
        [System.IO.Path]::GetFullPath((Join-Path $root 'parley-desktop.exe')),
        [System.IO.Path]::GetFullPath((Join-Path $root 'resources\engine\llama-server.exe')),
        [System.IO.Path]::GetFullPath((Join-Path $root 'engine\llama-server.exe'))
    )
    $matches = @(Get-CimInstance Win32_Process | Where-Object {
        $_.ExecutablePath -and ($targets -contains $_.ExecutablePath)
    })
    if ($Action -eq 'Scan') { if ($matches.Count -gt 0) { exit 2 }; exit 0 }
    foreach ($item in $matches) {
        # Re-check path immediately before closing to avoid killing an unrelated
        # process if a PID exited and was reused between enumeration and action.
        $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($item.ProcessId)"
        if (-not $current -or -not $current.ExecutablePath -or ($targets -notcontains $current.ExecutablePath)) { continue }
        $process = Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
        if (-not $process) { continue }
        if ($process.CloseMainWindow()) { $null = $process.WaitForExit(3000) }
        if (-not $process.HasExited) { Stop-Process -Id $item.ProcessId -Force -ErrorAction Stop; $null = $process.WaitForExit(5000) }
        if (-not $process.HasExited) { exit 1 }
    }
    exit 0
} catch { exit 3 }
